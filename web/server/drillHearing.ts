import { hearingBlock, heardAsked, matchesAsked, worthChecking } from "../../scripts/drill-hearing.mjs";
import { wordCheckLocale } from "../shared/word-check.ts";
import type { Coaching, Mode } from "../shared/wire.ts";
import type { LearnerCtx } from "./auth.ts";
import { stopLive } from "./livePronunciation.ts";
import { scoreLiveWords } from "./pronunciation.ts";

// Hearing a drill's words (ld-b0cv; docs/VOICE.md §Hearing a drill's words;
// the rules are scripts/drill-hearing.mjs). A drill turn's ASK line says
// which word the learner was asked for. When the recording comes back as
// something else, it is scored against that word before the words go back to
// the page: a match and the transcript is the word, so the screen, the
// narrator, the history and the recap all have what was said. No match, or
// no check, and the turn's prompt carries how sure anyone can be.
//
// Held in this process's memory only, one word per open drill: nothing is
// stored and nothing about it reaches the browser (it would answer a recall
// question). A restart loses it, and the next answer is only not checked.

/** How long the words wait for the check: the learner is waiting too. */
export const HEARING = { waitMs: 1800, ttlMs: 2 * 60 * 60_000 };

interface Asked { word: string; at: number; miss: string | null }
const asked = new Map<string, Asked>();
const keyOf = (ctx: LearnerCtx, conversationId: string) => `${ctx.learner.id}:${ctx.language.id}:${conversationId}`;

/** For the tests. */
export function clearAsked(): void {
  asked.clear();
}

/** After a drill's turn: the word it asked for, or none. */
export function noteAsked(ctx: LearnerCtx, conversationId: string, word: string | null): void {
  const now = Date.now();
  for (const [k, a] of asked) if (now - a.at > HEARING.ttlMs) asked.delete(k);
  if (word) asked.set(keyOf(ctx, conversationId), { word, at: now, miss: null });
  else asked.delete(keyOf(ctx, conversationId));
}

/**
 * The words of a drill's recording: `text`, or the word asked for when the
 * recording matches it. `checked`: Azure has judged this recording, so the
 * live word check has nothing to add. With the coaching dial off nothing is
 * scored, as everywhere. Never throws: without a check the text stands.
 */
export async function settleHeard(ctx: LearnerCtx, { conversationId, text, wav, locale, taught, coaching }: { conversationId: string; text: string; wav: Uint8Array; locale: string; taught: string[]; coaching: Coaching | "kids" }): Promise<{ text: string; checked: boolean }> {
  const a = asked.get(keyOf(ctx, conversationId));
  const azureLocale = wordCheckLocale(locale);
  if (a) a.miss = null;
  if (!a || !azureLocale || coaching === "off" || !worthChecking({ transcript: text, asked: a.word, taught, locale })) return { text, checked: false };
  // The previous recording's score, if one still runs, holds the one slot.
  stopLive(ctx);
  const out = await scoreLiveWords(ctx, { wav, text: a.word, locale: azureLocale, signal: AbortSignal.timeout(HEARING.waitMs) }).catch(() => ({ skip: "failed" as const }));
  if ("skip" in out) return { text, checked: false };
  const matched = matchesAsked(out.azure);
  // Never the words themselves in a log.
  console.log(`[lingo-dojo] drill: the recording ${matched ? "matches" : "doesn't match"} the word asked for`);
  if (matched) return { text: a.word, checked: true };
  a.miss = text;
  return { text, checked: true };
}

/** The turn's hearing block, or "" (nothing was asked for, the word was
 *  heard, or the message is a button or a request, not an answer). */
export function hearingNote(ctx: LearnerCtx, { conversationId, message, locale, mode }: { conversationId: string; message: string; locale: string; mode: Mode }): string {
  const a = asked.get(keyOf(ctx, conversationId));
  if (!a || !message || message.startsWith("[") || heardAsked(message, a.word, locale)) return "";
  return hearingBlock({ asked: a.word, locale, measured: a.miss === message ? "miss" : "unknown", mode });
}
