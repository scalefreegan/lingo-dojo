/* Home's words (HomeView.tsx), apart from the page so `node --test` covers
 * them (scripts/tests/home.test.mjs). */

import type { PracticeStats } from "../shared/practice.ts";

/** What is waiting in Practice, as one sentence from its counts: what is
 *  due first, else what is new, else where phrases come from. */
export function practiceLine(s: Pick<PracticeStats, "due" | "new">): string {
  const n = (count: number, one: string, many: string) => `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
  if (s.due > 0) return s.new > 0 ? `${n(s.due, "phrase", "phrases")} due for review, and new ones to learn.` : `${n(s.due, "phrase", "phrases")} due for review.`;
  if (s.new > 0) return `${n(s.new, "new phrase", "new phrases")} to learn.`;
  return "Nothing is due right now. Phrases come from the scenes you play.";
}
