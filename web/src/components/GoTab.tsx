import { useCallback, useEffect, useId, useRef, useState } from "react";
import { exportPack, type VoiceLanguages } from "../api";
import { splitPackId, unitCount } from "../draft";
import type { AssembleResult, ContentReply, ConversationSummary, ExportResult, PackInput, RecallReview } from "../types";
import { useCopyPrompt } from "../useCopyPrompt";
import { RubyText } from "./Ruby";
import { Button, Card, FolderSelect, inputClass } from "./ui";
import { RANDOM_COPY_HINT, inBankLanguage, type PackStatus, type SaveOutcome, type SceneStatus } from "./shared";
import { scenesWord } from "../../shared/scenes.ts";
import VoicePanel from "./VoicePanel";

/* Go tab: the calm, final screen. Playing the scene here in the dojo is the main
 * action; copying the prompt to paste into another voice app is the
 * alternative, a small copy icon on the scene card. Then the ways to keep it
 * (save, export), and the literal markdown behind a toggle. */
export default function GoTab({
  content,
  pack,
  title,
  sourceId,
  sceneTitle,
  poolSize = null,
  blocked = null,
  learnerLine,
  notes,
  minutes,
  minutesReady = true,
  minuteChoices,
  onMinutes,
  onNotes,
  exportId,
  result,
  pending,
  error,
  folders,
  packStatus,
  saveRequest,
  onSave,
  langs,
  startSeq = 0,
  settingsSeq = 0,
  endSeq = 0,
  onPickScene,
  active = true,
  onSceneStatus,
  revisit = null,
  onRevisitUsed,
}: {
  content: ContentReply;
  pack: PackInput;
  title: string;
  sourceId: string | null;
  sceneTitle: string;
  /** A random scene's pool size; null when the scene isn't random. */
  poolSize?: number | null;
  /** Why the session can't start (an empty random pool), or null. */
  blocked?: string | null;
  learnerLine: string;
  notes: string;
  /** The session length the pack carries (null = No limit), the picker's lengths, and a pick. */
  minutes: number | null;
  /** False until the remembered length is in (voice settings still loading). */
  minutesReady?: boolean;
  minuteChoices: number[];
  onMinutes: (minutes: number | null) => void;
  onNotes: (notes: string) => void;
  /** The id Export writes to: the saved pack's stem, else date + slug. */
  exportId: string;
  result: AssembleResult | null;
  pending: boolean;
  error: string | null;
  folders: string[];
  packStatus: PackStatus | null;
  /** Bumped by the parent to open the save form with a suggested title and folder (Clone). */
  saveRequest: { title: string; folder: string; seq: number } | null;
  onSave: (title: string, folder: string, overwrite: boolean) => Promise<SaveOutcome>;
  /** The session languages, for the voice panel's locale. */
  langs: VoiceLanguages;
  /** Bumped by each press of the page's Start the scene: the session opens
   *  and starts, with no button of its own to press (VoicePanel). */
  startSeq?: number;
  /** Bumped by the account menu's Voice settings (VoicePanel). */
  settingsSeq?: number;
  /** Bumped by Home's End it and pick another (VoicePanel). */
  endSeq?: number;
  /** Pick another scene, once one has ended: Home's picker. */
  onPickScene?: () => void;
  /** False while another tab is showing (Go stays mounted, hidden). */
  active?: boolean;
  /** Whether the session is going, over or not begun. A state setter: stable. */
  onSceneStatus?: (status: SceneStatus) => void;
  /** Play again from History: the session this draft came from (sent
   *  when the next conversation is made). null otherwise. */
  revisit?: { id: string; startedAt: string } | null;
  /** A conversation was made (or the session restarted): Play again's
   *  request has been used. Stable. */
  onRevisitUsed?: () => void;
}) {
  const random = poolSize != null;
  // Counts picks in "How long do you have?", the same length again included:
  // a running session restarts its pacing clock on every pick, which a
  // change of value alone can't signal.
  const [minutesPick, setMinutesPick] = useState(0);
  const [showPrompt, setShowPrompt] = useState(false);
  const [exported, setExported] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const markdown = result?.markdown ?? "";
  const { status: copyStatus, copy, note: copyNote, busy } = useCopyPrompt(content.mode, pack, markdown, random);
  // The bank phrases this session revisits: the preview's (as of now), or
  // the running session's (each turn says, as of its start) until the
  // preview is assembled again (a new pack, a new length).
  const [live, setLive] = useState<{ review: RecallReview; result: AssembleResult | null } | null>(null);
  const review = live && live.result === result ? live.review : result?.review;
  // Stable, and tagged with the preview shown when the turn answered (a
  // session's turn callback outlives renders).
  const resultRef = useRef(result);
  useEffect(() => {
    resultRef.current = result;
  }, [result]);
  const onReview = useCallback((r: RecallReview) => setLive({ review: r, result: resultRef.current }), []);
  // A random scene's draw, as the server made it when the session started
  // (null before Start, and again after Restart until the next one).
  const [drawnId, setDrawnId] = useState<string | null>(null);
  const drawn = random && drawnId ? content.scenarios.find((s) => s.id === drawnId) : undefined;
  // A drill (First steps) is voiced by the narrator alone. A random scene is
  // known only once drawn (after its first cast, which is then the usual one).
  const drill = (random ? drawn : content.scenarios.find((s) => s.id === pack.scenario))?.format === "drill";
  // The earlier attempt the running session builds on (docs/DATA.md
  // §Revisit), as the server linked it when the conversation was made.
  const [buildsOn, setBuildsOn] = useState<ConversationSummary["buildsOn"]>(null);
  const onBuildsOn = useCallback(
    (b: ConversationSummary["buildsOn"], made = false) => {
      setBuildsOn(b);
      // Used by the first conversation made, whatever the server linked it
      // to (nothing, when that session's recap isn't done): the line then
      // says what the session really builds on, never a promise left over.
      if (made) onRevisitUsed?.();
    },
    [onRevisitUsed],
  );
  const kids = content.mode === "kids";

  async function doExport() {
    setExporting(true);
    setExportError(null);
    try {
      setExported(await exportPack(content.mode, exportId, pack));
    } catch (e) {
      setExported(null);
      setExportError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  // The voice session takes the tab's full width (wide screens give the
  // transcript and its timeline room); everything else keeps a reading width.
  const narrow = "mx-auto flex w-full max-w-3xl flex-col gap-6";
  return (
    <div className="flex flex-col gap-6">
      <div className={narrow}>
      <Card className="flex flex-col gap-1">
        <div className="flex items-start gap-2">
          <h2 className="flex-1 text-base font-medium text-fg">{sceneTitle || "No scene"}</h2>
          <button
            type="button"
            className="-mt-1 -mr-1 shrink-0 rounded-md px-2 py-1 text-base text-fg-3 hover:bg-raised hover:text-fg-2 disabled:opacity-40"
            onClick={copy}
            disabled={!markdown || busy || (random && !!blocked)}
            aria-label={copyStatus === "copied" ? "Prompt copied" : copyStatus === "failed" ? "Copy failed" : "Copy prompt"}
            title={random ? RANDOM_COPY_HINT : "Copy the prompt, to paste into ChatGPT or Claude voice instead"}
            data-testid="copy-prompt"
          >
            {copyStatus === "copied" ? "✓" : copyStatus === "failed" ? "!" : "⧉"}
          </button>
        </div>
        {copyNote && (
          <p className="text-sm text-fg-2" role="status" data-testid="copy-note">
            {copyNote}
          </p>
        )}
        {random &&
          (blocked ? (
            <p role="alert" className="text-sm text-err" data-testid="random-blocked">
              {blocked}
            </p>
          ) : drawn ? (
            // After Start: the scene the server drew, so the learner knows
            // what they are walking into. Restart draws another.
            <div className="mt-1 flex flex-col gap-0.5 rounded-md border border-accent/40 bg-accent-soft px-3 py-2" data-testid="drawn-scene" aria-live="polite">
              <span className="text-xs tracking-wide text-accent uppercase">Drawn for this session</span>
              <span className="text-sm font-medium text-fg">{drawn.title}</span>
              {drawn.summary && <span className="text-sm text-fg-2">{drawn.summary}</span>}
              <span className="text-xs text-fg-3">Restart or Close ends this session; the next Start draws another.</span>
            </div>
          ) : (
            <p className="text-sm text-fg-2" data-testid="random-before-start">
              A scene is drawn from the {scenesWord(poolSize ?? 0)} in the pool when you start, steering clear of your last few.
            </p>
          ))}
        {(buildsOn || revisit) && (
          // Play again, or a scene played before: what this session
          // takes from last time, so the learner knows why it comes up.
          <p className="text-sm text-accent" data-testid="builds-on" aria-live="polite">
            {buildsOn
              ? kids
                ? `Bringing back words from your last time here (${day(buildsOn.startedAt)}).`
                : `Building on your session of ${day(buildsOn.startedAt)}: its corrections and phrases are in the dojo master's notes.`
              : `Playing again: builds on your session of ${day(revisit!.startedAt)} when you start.`}
          </p>
        )}
        <p className="text-sm text-fg-2">{learnerLine || "Learner not set"}</p>
        <p className="text-sm text-fg-3 tabular-nums">
          {unitCount(pack.units)} unit{unitCount(pack.units) === 1 ? "" : "s"}
          {result && ` · ${result.stats.words.toLocaleString()} words · ~${result.stats.tokens.toLocaleString()} tokens`}
          {pending && " · updating"}
        </p>
        <MinutesPicker
          value={minutes}
          choices={minuteChoices}
          onChange={(m) => {
            setMinutesPick((n) => n + 1);
            onMinutes(m);
          }}
        />
        <RevisitLine review={review} kids={content.mode === "kids"} />
      </Card>

      {error && <p className="rounded-md bg-err-soft p-3 text-sm text-err">Could not assemble: {error}</p>}
      {result && result.warnings.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-md bg-warn-soft p-3 text-sm text-warn" aria-label="Warnings">
          {result.warnings.map((w) => (
            <li key={w}>⚠ {w}</li>
          ))}
        </ul>
      )}

      <NotesDisclosure notes={notes} onChange={onNotes} />
      </div>

      {/* The main event: the session here, with native voices. */}
      {/* A random scene's conversation is named after the scene drawn
          (the server's), not "Random scene". */}
      <VoicePanel mode={content.mode} pack={pack} langs={langs} active={active} startSeq={startSeq} settingsSeq={settingsSeq} endSeq={endSeq} onPickScene={onPickScene} onStatus={onSceneStatus} minutesPick={minutesPick} title={title || (random ? "" : sceneTitle)} canStar={inBankLanguage(content.profile?.target_language, langs.target)} onReview={onReview} blocked={blocked} onDrawn={setDrawnId} previous={revisit?.id ?? null} onBuildsOn={onBuildsOn} drill={drill} minutesReady={minutesReady} />

      <div className={narrow}>

      <div className="flex flex-wrap items-center gap-2">
        <SaveButton
          key={saveRequest?.seq ?? 0}
          initialOpen={saveRequest != null}
          suggested={saveRequest?.title ?? (title || defaultTitle(content, pack))}
          // A loaded pack saves back into its own folder unless told otherwise.
          suggestedFolder={saveRequest?.folder ?? (sourceId ? splitPackId(sourceId).folder : "")}
          folders={folders}
          onSave={onSave}
        />
        <Button onClick={() => void doExport()} disabled={!markdown || exporting || !!blocked} title={blocked ?? undefined}>
          {exporting ? "Exporting…" : "Export file"}
        </Button>
      </div>
      {exported && (
        <p className="text-sm text-fg-2 sm:text-xs" data-testid="export-path">
          Exported to <code className="font-mono break-all">{exported.path}</code>
          {exported.drawn && (
            <span data-testid="export-drawn">
              {" "}
              with the scene “{exported.drawn.title}”, drawn from {scenesWord(exported.drawn.pool)}
            </span>
          )}
        </p>
      )}
      {exportError && <p className="text-sm text-err sm:text-xs">Export failed: {exportError}</p>}

      {packStatus && (
        <p className={`text-sm sm:text-xs ${packStatus.tone === "ok" ? "text-accent" : "text-err"}`} data-testid="packs-status">
          {packStatus.text}
        </p>
      )}

      <div>
        <button type="button" className="text-sm text-fg-3 hover:text-fg-2 hover:underline" aria-expanded={showPrompt} onClick={() => setShowPrompt((o) => !o)}>
          {showPrompt ? "Hide prompt" : "Show prompt"}
        </button>
        {showPrompt && (
          // Wraps, and breaks an unbroken token (a URL, a long slug) rather
          // than widening the page; only ever scrolls vertically.
          <pre
            data-testid="preview"
            className="mt-2 max-h-96 overflow-x-hidden overflow-y-auto rounded-lg border border-line bg-panel p-4 font-mono text-sm leading-relaxed wrap-break-word whitespace-pre-wrap text-fg sm:text-[12.5px]"
          >
            {markdown || (pending ? "Assembling…" : "")}
          </pre>
        )}
      </div>
      </div>
    </div>
  );
}

/** "How long do you have?": before the session, so the prompt (here, in
 *  Copy and in an export) is paced for it. A length the pack carries that
 *  isn't one of the choices (written by hand) is shown too, picked. The
 *  lengths come from the server; until they arrive only No limit shows.
 *  Shown on Home too (before Start) as well as here, so `useId` keeps the
 *  two instances from sharing a DOM id, and `testId` from sharing one
 *  `data-testid`, when both are mounted at once (Go stays mounted hidden). */
export function MinutesPicker({
  value,
  choices,
  onChange,
  testId = "minutes-picker",
}: {
  value: number | null;
  choices: number[];
  onChange: (minutes: number | null) => void;
  testId?: string;
}) {
  const lengths = value != null && !choices.includes(value) ? [...choices, value].sort((a, b) => a - b) : choices;
  const options: (number | null)[] = [...lengths, null];
  const labelId = useId();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <span id={labelId} className="text-sm text-fg-2">
        How long do you have?
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-1.5" data-testid={testId}>
        {options.map((m) => {
          const on = m === value;
          return (
            <button
              key={m ?? "none"}
              type="button"
              role="radio"
              aria-checked={on}
              // Re-picking the length already shown still counts: it makes an
              // inherited (remembered) length the pack's own, saved with it.
              onClick={() => onChange(m)}
              className={`rounded-full border px-3 py-1 text-sm tabular-nums transition-colors sm:px-2.5 sm:text-xs ${
                on ? "border-accent bg-accent-soft text-accent" : "border-line bg-panel text-fg-2 hover:border-line-strong"
              }`}
            >
              {m == null ? "No limit" : `${m} min`}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The bank phrases the session revisits (docs/DATA.md §Recall), closed
 *  by default under one quiet line: the learner can peek, but it is no
 *  quiz sheet. Nothing when there are none. Target text with the reading
 *  aid (the Readings setting) where the language has one. */
function RevisitLine({ review, kids }: { review: RecallReview | undefined; kids: boolean }) {
  const items = review?.items ?? [];
  if (!items.length) return null;
  const n = items.length;
  const label = kids ? (n === 1 ? "1 word from before comes back today" : `${n} words from before come back today`) : `Revisiting ${n} phrase${n === 1 ? "" : "s"} from your bank`;
  return (
    <details className="mt-1 text-sm text-fg-3 sm:text-xs" data-testid="recall-review">
      <summary className="cursor-pointer select-none hover:text-fg-2">{label}</summary>
      <ul className="mt-1.5 flex flex-col gap-0.5 pl-4">
        {items.map((p) => (
          <li key={p.id}>
            <span className="text-fg-2" lang={review?.locale ?? undefined}>
              <RubyText text={p.text} locale={review?.locale} />
            </span>
            {p.meaning ? <span> — {p.meaning}</span> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** A title to start the save form with: the scenario's, else a generic one. */
function defaultTitle(content: ContentReply, pack: PackInput): string {
  if (pack.quick_scenario.trim()) return pack.quick_scenario.trim().split("\n")[0].slice(0, 60);
  return content.scenarios.find((s) => s.id === pack.scenario)?.title ?? "";
}

/** "Save pack" asks for a title and a folder inline (no window.prompt: a
 *  modal dialog blocks the page and browser automation). A clash with
 *  another saved pack asks once more before overwriting. */
function SaveButton({
  initialOpen,
  suggested,
  suggestedFolder,
  folders,
  onSave,
}: {
  initialOpen: boolean;
  suggested: string;
  suggestedFolder: string;
  folders: string[];
  onSave: (title: string, folder: string, overwrite: boolean) => Promise<SaveOutcome>;
}) {
  const [open, setOpen] = useState(initialOpen);
  const [value, setValue] = useState(suggested);
  const [folder, setFolder] = useState(suggestedFolder);
  const [conflict, setConflict] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(overwrite: boolean) {
    if (!value.trim()) return;
    setBusy(true);
    setMessage(null);
    const r = await onSave(value.trim(), folder, overwrite);
    setBusy(false);
    if (r.ok) {
      setOpen(false);
      setConflict(null);
    } else if ("conflict" in r) {
      setConflict(r.conflict);
    } else {
      setMessage(r.error);
    }
  }

  if (!open) {
    return (
      <>
        <Button
          onClick={() => {
            setValue(suggested);
            setFolder(suggestedFolder);
            setOpen(true);
            setMessage(null);
          }}
        >
          Save pack
        </Button>
        {message && (
          <span className="text-sm text-err sm:text-xs" data-testid="save-message">
            {message}
          </span>
        )}
      </>
    );
  }
  return (
    <form
      className="flex w-full flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(false);
      }}
    >
      <input
        autoFocus
        aria-label="Pack title"
        className={`${inputClass} min-w-48 flex-1`}
        placeholder="Pack title"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setConflict(null);
        }}
      />
      <FolderSelect
        label="Folder"
        value={folder}
        folders={folders}
        onChange={(f) => {
          setFolder(f);
          setConflict(null);
        }}
      />
      {conflict ? (
        <>
          <span className="text-sm text-warn sm:text-xs">{conflict} already exists.</span>
          <Button variant="primary" disabled={busy} onClick={() => void submit(true)}>
            Overwrite
          </Button>
        </>
      ) : (
        <Button type="submit" variant="primary" disabled={busy || !value.trim()}>
          {busy ? "Saving…" : "Save"}
        </Button>
      )}
      <Button variant="ghost" onClick={() => setOpen(false)}>
        Cancel
      </Button>
      {message && <span className="w-full text-sm text-err sm:text-xs">{message}</span>}
    </form>
  );
}

/** Collapsed behind a button until there's something to say (or it's loaded
 *  with a note already) — a textarea nobody's going to use is pure clutter.
 *  Lives above Copy so the note is the last thing you touch before pasting. */
function NotesDisclosure({ notes, onChange }: { notes: string; onChange: (notes: string) => void }) {
  const [open, setOpen] = useState(notes.trim().length > 0);
  if (!open) {
    return (
      <button type="button" className="self-start text-sm text-fg-3 hover:text-fg-2 hover:underline" onClick={() => setOpen(true)}>
        Add a note for the dojo master
      </button>
    );
  }
  return (
    <label className="flex flex-col gap-1 text-sm text-fg-2">
      Note for the dojo master
      <textarea
        autoFocus
        className={`${inputClass} min-h-20`}
        placeholder="Today I'd like extra practice with prices and numbers."
        value={notes}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/** "Nov 15", in the browser's own locale. */
function day(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
