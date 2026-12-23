/* Home's words (HomeView.tsx), and when Go offers to end the scene, apart
 * from the pages so `node --test` covers them (scripts/tests/home.test.mjs). */

import type { PracticeDirection, PracticeMode, PracticeStats } from "../shared/practice.ts";

const MODES: readonly PracticeMode[] = ["flashcards", "listening", "speak", "cloze", "mixed"];
const DIRECTIONS: readonly PracticeDirection[] = ["mixed", "recognize", "produce"];

/** The drill the Practice tab will open on, from this language's kept
 *  `practice` choice (PracticeView's own reading of it): Home counts the
 *  same cards the tab will then show. Null when that is the picture game,
 *  which has no card counts. */
export function practiceAsk(kept: string | null): { mode: PracticeMode; direction: PracticeDirection } | null {
  let raw: { mode?: unknown; direction?: unknown } | null = null;
  try {
    raw = JSON.parse(kept ?? "null");
  } catch {
    /* an unreadable choice is the default's */
  }
  if (raw?.mode === "pictures") return null;
  return {
    mode: MODES.find((m) => m === raw?.mode) ?? "flashcards",
    direction: DIRECTIONS.find((d) => d === raw?.direction) ?? "mixed",
  };
}

/** What is waiting in Practice, as one sentence from its counts. It says
 *  what a session started now would ask (the day's limits taken off, as the
 *  tab's own "N cards ready" does), never the bank's raw totals: Home must
 *  not promise cards the tab then says are done for today. */
export function practiceLine(s: Pick<PracticeStats, "due" | "new" | "left">, clozeWaiting = 0): string {
  const reviews = Math.min(s.due, s.left.reviews);
  const fresh = Math.min(s.new, s.left.new);
  const cards = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "card" : "cards"}`;
  if (reviews > 0 && fresh > 0) return `${cards(reviews + fresh)} ready: ${reviews.toLocaleString("en")} to review, ${fresh.toLocaleString("en")} new.`;
  if (reviews > 0) return `${cards(reviews)} ready to review.`;
  if (fresh > 0) return `${fresh.toLocaleString("en")} new ${fresh === 1 ? "card" : "cards"} ready to learn.`;
  if (clozeWaiting > 0) return "No sentence is ready yet.";
  if (s.due + s.new === 0) return "Nothing to practice yet. Phrases come from the scenes you play.";
  if (s.due > 0) return "Today's limit is reached. More after 4 a.m.";
  if (s.left.new === 0) return "Nothing is due right now, and today's new cards are done.";
  return "Nothing is due right now.";
}

/** The session is in its closing part (a debrief, a kids ending; the
 *  CLOSING_KINDS of scripts/plan.mjs), with no part after it: where the Go
 *  tab offers to end the scene. A plan that closes on something else (a last
 *  beat) never says so, as nothing marks when that is over. */
export function inClosingPart(plan: { id: string; kind: string }[], stage: string | null): boolean {
  const last = plan[plan.length - 1];
  return !!last && last.id === stage && (last.kind === "debrief" || last.kind === "ending");
}
