/* Practice's kept choices (the `practice` pref: drill, how many cards, which
 * way), read and written by both the Practice tab and Home's Practice card
 * (ld-o5a), so the two always agree. Pure: no page state. */

import type { PracticeDirection, PracticeMode } from "../shared/practice.ts";

/** A drill the picker offers: those of /api/practice, and the picture game
 *  (its own routes, /api/game), which Mixed leaves out. */
export type UiMode = PracticeMode | "pictures";

export const PRACTICE_MODES: { value: UiMode; label: string; hint: string }[] = [
  { value: "flashcards", label: "Flashcards", hint: "Read and type, either way; the answer shows it in a sentence" },
  { value: "listening", label: "Listening", hint: "Hear it, pick or type what it means" },
  { value: "speak", label: "Speak it", hint: "See the meaning, say it aloud" },
  { value: "cloze", label: "Fill the gap", hint: "A sentence with the phrase missing: type or say it" },
  { value: "pictures", label: "Pictures", hint: "Hear a word, pick its picture" },
  { value: "mixed", label: "Mixed", hint: "A bit of everything" },
];

export const PRACTICE_LENGTHS = [5, 10, 20] as const;

export interface PracticePrefs {
  length: number;
  mode: UiMode;
  direction: PracticeDirection;
}

export const DEFAULT_PRACTICE: PracticePrefs = { length: 10, mode: "flashcards", direction: "mixed" };

/** The kept text as choices: anything unreadable or unknown is the default's. */
export function readPracticePrefs(kept: string | null): PracticePrefs {
  try {
    const raw = JSON.parse(kept ?? "null");
    return {
      length: (PRACTICE_LENGTHS as readonly number[]).includes(raw?.length) ? raw.length : DEFAULT_PRACTICE.length,
      mode: PRACTICE_MODES.some((m) => m.value === raw?.mode) ? raw.mode : DEFAULT_PRACTICE.mode,
      direction: ["mixed", "recognize", "produce"].includes(raw?.direction) ? raw.direction : DEFAULT_PRACTICE.direction,
    };
  } catch {
    return { ...DEFAULT_PRACTICE };
  }
}
