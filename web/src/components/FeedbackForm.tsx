import { useMemo, useState } from "react";
import { ApiError, sendFeedback } from "../api";
import { snapshot, type Snapshot } from "../diagnostics";
import { sessionGoingOn } from "../liveSession";
import type { LanguageInfo, Mode } from "../types";
import { Button, inputClass } from "./ui";

const DRAFT_KEY = "ld-feedback-draft";

/* Send feedback (ld-4zj): a note to whoever runs this copy of Lingo Dojo,
 * with what the app was doing attached unless the sender unticks it. The
 * snapshot is built when the form opens and shown in full before it goes. */
export default function FeedbackForm({
  page,
  mode,
  language,
  newAccount,
  onDone,
}: {
  page: string;
  mode: Mode;
  language: LanguageInfo | null;
  newAccount?: boolean;
  onDone: () => void;
}) {
  // The draft survives the menu closing (Escape, a click beside it): kept
  // for this tab until it is sent.
  const [text, setTextState] = useState(() => {
    try {
      return sessionStorage.getItem(DRAFT_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const setText = (t: string) => {
    setTextState(t);
    try {
      if (t) sessionStorage.setItem(DRAFT_KEY, t);
      else sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* storage blocked: the draft lives as long as the form */
    }
  };
  const [attach, setAttach] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state: Snapshot = useMemo(
    () =>
      snapshot({
        page,
        mode,
        ...(language ? { language: { target: language.target_language, locale: language.locale, level: language.level }, sceneGoing: sessionGoingOn(language.id) } : {}),
        ...(newAccount ? { newAccount: true } : {}),
      }),
    [page, mode, language, newAccount],
  );

  if (sent) {
    return (
      <div className="flex flex-col gap-2 text-sm text-fg-2 sm:text-xs" role="status" data-testid="feedback-sent">
        <p>Thank you! Your note was sent.</p>
        <Button className="self-start sm:text-xs" onClick={onDone}>
          Close
        </Button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-2 text-sm text-fg-2 sm:text-xs"
      data-testid="feedback-form"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        sendFeedback({ text, page, ...(attach ? { context: state as unknown as Record<string, unknown> } : {}) }).then(
          () => {
            setText("");
            setSent(true);
          },
          (err: unknown) => {
            setError(err instanceof ApiError ? err.message : String(err));
            setBusy(false);
          },
        );
      }}
    >
      <label className="flex flex-col gap-1">
        What's working, what's confusing, what broke?
        <textarea className={`${inputClass} min-h-24`} maxLength={2000} required value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5" checked={attach} onChange={(e) => setAttach(e.target.checked)} data-testid="feedback-attach" />
        <span>Attach what the app was doing (the page, your browser, recent errors), to help fix things. No scene text or recordings.</span>
      </label>
      {attach && (
        <details className="text-fg-3">
          <summary className="cursor-pointer">See exactly what's attached</summary>
          <pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-ground p-2 font-mono text-[11px] whitespace-pre-wrap">{JSON.stringify(state, null, 2)}</pre>
        </details>
      )}
      {error && (
        <p className="text-err" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-1.5">
        <Button type="submit" variant="primary" className="sm:text-xs" disabled={busy || !text.trim()}>
          {busy ? "Sending…" : "Send"}
        </Button>
        <Button type="button" className="sm:text-xs" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
