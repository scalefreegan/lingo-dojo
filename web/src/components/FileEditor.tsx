import { useEffect, useRef, useState } from "react";
import { ApiError, getContentFile, saveContentFile } from "../api";
import { keepPage } from "../keepPage";
import type { ChatCommit, ContentFileKind, ContentFileReply, Mode, Problem } from "../types";
import { Button } from "./ui";

/* The library editor (ld-6ai): one unit or scenario file's whole text,
 * frontmatter and body, in a plain monospace textarea, as a modal <dialog>.
 * Save sends it with the version it was read at; the server checks it with
 * the loader, writes it and commits it like the content agent's turns
 * (web/server/editor.ts), and App reloads the library so the change shows.
 * Admins only: App opens it through the EditFile context, which is null
 * for anyone else. */

type Outcome =
  | { kind: "saved"; commit: ChatCommit; path: string }
  | { kind: "invalid"; problems: Problem[] }
  | { kind: "stale" }
  | { kind: "busy"; message: string }
  | { kind: "error"; message: string };

export default function FileEditor({
  mode,
  kind,
  id,
  onClose,
  onSaved,
}: {
  mode: Mode;
  kind: ContentFileKind;
  id: string;
  onClose: () => void;
  /** After a save that wrote the file: reload the library. */
  onSaved: () => Promise<void> | void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // The file as last read or saved: `text` is the baseline, `version` what a save sends.
  const [file, setFile] = useState<ContentFileReply | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const dirty = file != null && text !== file.text;

  // Unsaved edits survive what the page can hold back: Vite's own reload
  // waits (keepPage), and closing or reloading the tab asks first.
  useEffect(() => {
    keepPage("editor", dirty);
    if (!dirty) return () => keepPage("editor", false);
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => {
      window.removeEventListener("beforeunload", ask);
      keepPage("editor", false);
    };
  }, [dirty]);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  async function load() {
    setLoadError(null);
    try {
      const f = await getContentFile(mode, kind, id);
      setFile(f);
      setText(f.text);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }

  useEffect(() => {
    void load();
    // The dialog is keyed by the file (App), so this runs once per file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function close() {
    if (dirty && !window.confirm("Discard your edits to this file?")) return;
    onClose();
  }

  async function save() {
    if (!file || saving) return;
    setSaving(true);
    setOutcome(null);
    try {
      const r = await saveContentFile(mode, kind, id, { text, version: file.version });
      setFile({ ...file, text, version: r.version });
      setOutcome({ kind: "saved", commit: r.commit, path: r.path });
      await onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.code === "invalid_content") setOutcome({ kind: "invalid", problems: e.problems ?? [] });
      else if (e instanceof ApiError && e.code === "stale_version") setOutcome({ kind: "stale" });
      else if (e instanceof ApiError && e.code === "content_busy") setOutcome({ kind: "busy", message: e.message });
      else setOutcome({ kind: "error", message: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function reloadFile() {
    if (dirty && !window.confirm("Reload the file from disk? Your edits here will be lost.")) return;
    setOutcome(null);
    await load();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="file-editor-title"
      className="m-auto w-[min(100vw-2rem,56rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-line bg-panel p-0 text-fg shadow-xl backdrop:bg-black/40"
      onCancel={(e) => {
        // Escape: the same as Cancel, so unsaved edits are asked about.
        e.preventDefault();
        close();
      }}
      data-testid="file-editor"
    >
      <form
        className="flex flex-col gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "s") {
            e.preventDefault();
            void save();
          }
        }}
      >
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 id="file-editor-title" className="font-medium text-fg">
            Edit {kind} <span className="font-mono">{id}</span>
          </h2>
          <span className="text-sm text-fg-3 sm:text-xs">
            {file ? <code className="font-mono">{file.path}</code> : mode === "kids" ? "kids library" : "adult library"} · a save is a git commit
          </span>
        </div>

        {loadError ? (
          <p className="text-sm text-err" role="alert">
            Couldn't open it: {loadError}
          </p>
        ) : !file ? (
          <p className="text-sm text-fg-3">Loading…</p>
        ) : (
          <textarea
            aria-label={`Text of ${file.path}`}
            className="min-h-[50dvh] w-full resize-y rounded-xl border border-line-strong/70 bg-panel px-3 py-2 font-mono text-sm leading-relaxed text-fg focus:border-accent focus:ring-3 focus:ring-accent-soft focus:outline-none sm:text-xs"
            value={text}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(e) => setText(e.target.value)}
            data-testid="file-editor-text"
          />
        )}

        <div role="status" className="text-sm empty:hidden" data-testid="file-editor-status">
          {outcome && <OutcomeLine outcome={outcome} onReload={() => void reloadFile()} />}
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            {dirty ? "Cancel" : "Close"}
          </Button>
          <Button variant="primary" type="submit" disabled={!file || !dirty || saving} data-testid="file-editor-save">
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

function OutcomeLine({ outcome, onReload }: { outcome: Outcome; onReload: () => void }) {
  switch (outcome.kind) {
    case "saved": {
      const c = outcome.commit;
      if ("hash" in c) {
        return (
          <p className="text-fg-2">
            Saved and committed <code className="font-mono">{c.hash}</code> (editor: {outcome.path}). The library has reloaded.
          </p>
        );
      }
      if ("skipped" in c) return <p className="text-fg-2">Saved. Nothing had changed, so there was nothing to commit.</p>;
      return <p className="text-err">Saved, but the commit failed: {c.error}</p>;
    }
    case "invalid":
      return (
        <div className="text-err">
          <p>The loader refused this text, so nothing was saved:</p>
          <ul className="mt-1 flex flex-col gap-0.5 pl-4">
            {outcome.problems.map((p, i) => (
              <li key={i} className="list-disc">
                <span className="font-medium">{p.level}</span>
                {/* A save can cause a problem in another file: say which. */}
                {p.file ? <span className="text-fg-3"> ({p.file})</span> : null}: {p.message}
              </li>
            ))}
          </ul>
        </div>
      );
    case "stale":
      return (
        <p className="text-err">
          This file changed since you opened it (the content agent or someone else saved it), so nothing was saved. Copy your edits, then{" "}
          <button type="button" className="underline" onClick={onReload}>
            reload the file
          </button>{" "}
          and make them again.
        </p>
      );
    case "busy":
      // The server says who holds the library (the agent, or another save).
      return <p className="text-warn">Nothing was saved, because {outcome.message}. Your edits are still here.</p>;
    case "error":
      return <p className="text-err">Couldn't save: {outcome.message}</p>;
  }
}
