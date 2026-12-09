/* Phrase hints (ld-uvj, docs/VOICE.md §Phrase hints): the session's taught
 * phrases, kept in view beside the conversation so a learner who has met
 * them but not yet learned them can still use them. Built from the turns'
 * own GLOSS entries: nothing is asked of the model, and nothing is stored.
 * Pure, no React (scripts/tests/hints.test.mjs). */
import type { VoiceGloss, VoicePlanItem } from "../shared/wire";
import { wordCount } from "./gloss.ts";

/** The parts that teach phrases to use later: a warm-up, its practice part,
 *  a kids game. There a whole short sentence is a phrase to keep ("To this
 *  address, please"); in the scene itself a sentence's gloss is only that
 *  line's translation. */
const TEACHING_KINDS = new Set(["warmup", "practice", "games"]);
/** A taught phrase is at most this many words; a longer gloss is a
 *  translation to read once, not something to glance at mid-sentence. */
export const HINT_PHRASE_WORDS = 8;
/** Outside a teaching part only a word or set phrase is a hint (gloss.ts
 *  isSentence's line: more than three words is a sentence). */
export const HINT_WORD_WORDS = 3;
/** The list stays one to glance at. Past this the scene's oldest words go
 *  first (what a warm-up taught is what the list is for), and only when
 *  the taught phrases alone are more than this, the oldest of those. */
export const MAX_HINTS = 40;

// transcript.ts JUMP (that file imports React, which the tests don't load).
const JUMP = "[jump] ";

export interface Hint extends VoiceGloss {
  /** The part it was taught in (a plan id), null before the first STAGE. */
  part: string | null;
  /** From a teaching part (a warm-up, its practice, a kids game). */
  taught: boolean;
}

type Entry = { role: string; text?: string; stage?: string; glosses?: VoiceGloss[] };

/** The hints of a session so far, in the order taught, the first wording of
 *  a term winning (as sessionGlosses). Each turn belongs to the part its
 *  STAGE line names, else the part a jump sent it to, else the part before. */
export function sessionHints(entries: Entry[], plan: VoicePlanItem[], locale?: string | null): Hint[] {
  const kind = new Map(plan.map((p) => [p.id, p.kind]));
  const loc = locale ?? undefined;
  const seen = new Set<string>();
  const out: Hint[] = [];
  let part: string | null = null;
  entries.forEach((e, i) => {
    if (e.role !== "master") return;
    const before = entries[i - 1];
    const jumped = before?.role !== "master" && before?.text?.startsWith(JUMP) ? before.text.slice(JUMP.length).trim() : null;
    part = e.stage ?? jumped ?? part;
    const taught = TEACHING_KINDS.has(kind.get(part ?? "") ?? "");
    const most = taught ? HINT_PHRASE_WORDS : HINT_WORD_WORDS;
    for (const g of e.glosses ?? []) {
      const k = g.term.toLocaleLowerCase(loc);
      if (seen.has(k)) continue;
      // Seen either way: a sentence passed over in the scene isn't taken up
      // later with another wording of its meaning.
      seen.add(k);
      if (wordCount(g.term, loc) <= most) out.push({ ...g, part, taught });
    }
  });
  let over = out.length - MAX_HINTS;
  if (over <= 0) return out;
  const kept = out.filter((h) => h.taught || over-- <= 0);
  return kept.slice(-MAX_HINTS);
}

/** The kept choice (`phrase-hints`, per language): on for an adult
 *  until turned off; off for a kids learner, who mostly can't read them
 *  yet, until someone turns them on (the same button, no grown-up gate:
 *  it shows nothing the transcript doesn't). */
export const hintsOn = (kept: string | null, mode: "adult" | "kids"): boolean => (kept === "on" || kept === "off" ? kept === "on" : mode === "adult");
