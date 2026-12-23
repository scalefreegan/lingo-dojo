import { useEffect, useRef, useState } from "react";
import type { Hint } from "../hints.ts";
import { romanFor } from "../../shared/roman.ts";
import { RomanLine } from "./Roman";
import { CharTerm, HintsSizeControl } from "./Ruby";
import { SayButtons } from "./SayButtons";
import { useScript } from "../script/ruby.tsx";
import { keepPref, readPref } from "../prefs";

/* Phrase hints (ld-uvj, docs/VOICE.md §Phrase hints): the session's taught
 * phrases kept in view while the scene goes on, for a learner who has met
 * them but can't yet call them up. A column beside the session card on a
 * wide screen (`side`), a row in the talk dock that opens on a phone
 * (`dock`): VoicePanel renders both and CSS shows one. Its own controls
 * are how it shows (fold, its size, ld-00y) and ▶ to hear a phrase again
 * (ld-o7tv): the transcript's words
 * stay the place to tap for a definition or a star. (A Chinese character still opens its card, as it does anywhere.) */

/** As the transcript's veil (Transcript.tsx VEIL): in a practice part the
 *  learner is answering from memory, and the answers must not sit beside
 *  the question. */
const VEIL = "select-none opacity-60 blur-[7px]";

function HintList({ hints, locale, veiled, className }: { hints: Hint[]; locale: string | null; veiled: boolean; className: string }) {
  // The newest phrase is the one just taught: keep it in view, in the
  // list's own scroll (never the page's).
  const ref = useRef<HTMLUListElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [hints.length]);
  return (
    <ul ref={ref} className={`relative flex min-h-0 flex-col gap-1 overflow-y-auto ${veiled ? VEIL : ""} ${className}`} inert={veiled} data-veiled={veiled || undefined}>
      {hints.map((h) => (
        <li key={h.term} className="flex items-start gap-2 rounded-lg px-1.5 py-1 text-sm leading-snug">
          <span className="min-w-0 flex-1 break-words">
            <CharTerm text={h.term} locale={locale} reading={h.reading} className="ld-hint font-medium text-fg" />
            {romanFor(locale) && <RomanLine reading={h.reading} locale={locale} className="ld-hint" />}
            <span className="block text-fg-3">{h.meaning}</span>
          </span>
          <SayButtons text={h.term} locale={locale} />
        </li>
      ))}
    </ul>
  );
}

export function PhraseHints({
  hints,
  locale,
  veiled,
  onShow,
  dock = false,
}: {
  hints: Hint[];
  locale: string | null;
  /** In a practice part with Hide while recalling on: blurred, like the
   *  lines before the question. */
  veiled: boolean;
  /** Show for this part (the transcript's Show: one veil, lifted together). */
  onShow: () => void;
  dock?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // The wide screen's column folds to a slim rail on the right (ld-00y,
  // ld-j5q), remembered per
  // language (`hints-folded`): the hints stay on, out of the way, one press
  // from back. The phone's dock row folds already (`open`).
  const { languageId } = useScript();
  const [folded, setFolded] = useState(() => (languageId ? readPref(languageId, "hints-folded") === "1" : false));
  // Folding swaps the toggle for the other state's (the rail's button, the
  // heading's), so focus follows the press to the new one rather than
  // falling to <body> (PR #114 review); never on mount.
  const foldRef = useRef<HTMLButtonElement | null>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    foldRef.current?.focus();
  }, [folded]);
  const fold = () => {
    const next = !folded;
    pressed.current = true;
    setFolded(next);
    if (languageId) keepPref(languageId, "hints-folded", next ? "1" : "0");
  };
  const show = veiled && (
    <button type="button" className="rounded-full border border-line bg-panel px-2 py-0.5 text-xs text-fg-2 hover:bg-raised hover:text-fg" onClick={onShow} data-testid={dock ? "hints-dock-show" : "hints-show"}>
      Show
    </button>
  );

  if (dock) {
    // Nothing to open before the first phrase: the dock stays as small as
    // it can be on a phone.
    if (!hints.length) return null;
    return (
      <div className="flex flex-col gap-1 xl:hidden" data-testid="hints-dock">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-line bg-panel px-3 text-sm text-fg-2 hover:bg-raised hover:text-fg"
            aria-expanded={open}
            aria-controls="hints-dock-list"
            onClick={() => setOpen((o) => !o)}
            data-testid="hints-dock-toggle"
          >
            <span aria-hidden="true">💡</span>
            Phrases ({hints.length})
            <span aria-hidden="true">{open ? "▾" : "▸"}</span>
          </button>
          {open && show}
          {open && <HintsSizeControl className="ml-auto" />}
        </div>
        {open && (
          <div id="hints-dock-list">
            <HintList hints={hints} locale={locale} veiled={veiled} className="max-h-36 rounded-xl border border-line bg-panel/80 p-1" />
          </div>
        )}
      </div>
    );
  }

  // Folded, the column is a slim rail on the right edge (the timeline's
  // twin on the left): the light bulb and the count, one press to open it.
  if (folded) {
    return (
      <section aria-label="Phrase hints" className="flex flex-col items-center gap-1 pt-1" data-testid="hints-side" data-folded>
        <button
          type="button"
          ref={foldRef}
          className="flex flex-col items-center gap-0.5 rounded-md px-1 py-1 text-fg-3 hover:bg-raised hover:text-fg"
          aria-expanded={false}
          aria-label={`Show the phrases${hints.length ? ` (${hints.length})` : ""}`}
          title="Show the phrases"
          onClick={fold}
          data-testid="hints-fold"
        >
          <span aria-hidden="true">💡</span>
          {hints.length > 0 && <span className="text-xs tabular-nums">{hints.length}</span>}
          <span aria-hidden="true" className="text-xs">◂</span>
        </button>
      </section>
    );
  }
  return (
    <section aria-label="Phrase hints" className="flex min-h-0 flex-col gap-1 rounded-2xl border border-line bg-panel/80 p-2" data-testid="hints-side">
      <div className="flex items-center justify-between gap-2 px-1">
        <h3 className="font-[family-name:var(--font-display)] text-sm text-fg-2">
          <button ref={foldRef} type="button" className="inline-flex min-h-7 items-center gap-1 rounded hover:text-fg" aria-expanded aria-controls="hints-side-list" title="Tuck the phrases away to the right" onClick={fold} data-testid="hints-fold">
            <span aria-hidden="true">💡</span>
            Phrases{hints.length > 0 ? ` (${hints.length})` : ""}
            <span aria-hidden="true">▸</span>
          </button>
        </h3>
        <span className="flex items-center gap-1">
          {show}
          {hints.length > 0 && <HintsSizeControl />}
        </span>
      </div>
      {hints.length ? (
        <div id="hints-side-list" className="flex min-h-0 flex-col xl:flex-1">
          <HintList hints={hints} locale={locale} veiled={veiled} className="xl:flex-1" />
        </div>
      ) : (
        <p className="px-1.5 py-1 text-sm text-fg-3">The phrases you learn in this scene collect here, to glance at while you talk.</p>
      )}
    </section>
  );
}
