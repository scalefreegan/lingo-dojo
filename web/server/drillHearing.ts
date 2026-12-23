import { hearingBlock, heardAsked, inDigits, matchesAsked, worthChecking } from "../../scripts/drill-hearing.mjs";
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

/** `heard`: the last recording's words as they went back to the page, so a
 *  typed answer is never taken for a mishearing; `missed`: Azure compared
 *  that recording with the word and it didn't match. */
interface Asked { word: string; at: number; heard: string | null; missed: boolean }
const asked = new Map<string, Asked>();
const keyOf = (ctx: LearnerCtx, conversationId: string) => `${ctx.learner.id}:${ctx.language.id}:${conversationId}`;

/** For the tests. */
export function clearAsked(): void {
  asked.clear();
}

/** Whether this drill is waiting for a word. */
export function isAsking(ctx: LearnerCtx, conversationId: string): boolean {
  return asked.has(keyOf(ctx, conversationId));
}

/** After a drill's turn: the word it asked for, or none. */
export function noteAsked(ctx: LearnerCtx, conversationId: string, word: string | null): void {
  const now = Date.now();
  for (const [k, a] of asked) if (now - a.at > HEARING.ttlMs) asked.delete(k);
  if (word) asked.set(keyOf(ctx, conversationId), { word, at: now, heard: null, missed: false });
  else asked.delete(keyOf(ctx, conversationId));
}

/**
 * The words of a drill's recording: `text`, or the word asked for when the
 * recording matches it. `live`: whether the live tone or word check should
 * go on to score the words: only the word asked for is, since a coaching
 * note on a misheard one ("say tíos") would be about a word nobody said.
 * With the coaching dial off nothing is scored, as everywhere. Never throws:
 * without a check the text stands.
 */
export async function settleHeard(ctx: LearnerCtx, { conversationId, text, wav, locale, nativeLocale, taught, coaching, signal }: { conversationId: string; text: string; wav: Uint8Array; locale: string; nativeLocale: string; taught: string[] | null; coaching: Coaching | "kids"; signal: AbortSignal }): Promise<{ text: string; live: boolean }> {
  const a = asked.get(keyOf(ctx, conversationId));
  if (!a) return { text, live: true };
  a.heard = text.trim();
  a.missed = false;
  const azureLocale = wordCheckLocale(locale);
  if (!azureLocale || coaching === "off" || !worthChecking({ transcript: text, asked: a.word, taught, locale, nativeLocale })) return { text, live: heardAsked(text, a.word, locale) };
  // The previous recording's score, if one still runs, holds the one slot.
  stopLive(ctx);
  const out = await scoreLiveWords(ctx, { wav, text: a.word, locale: azureLocale, signal: AbortSignal.any([signal, AbortSignal.timeout(HEARING.waitMs)]) }).catch(() => ({ skip: "failed" as const }));
  if ("skip" in out) return { text, live: false };
  const matched = matchesAsked(out.azure);
  // Never the words themselves in a log.
  console.log(`[lingo-dojo] drill: the recording ${matched ? "matches" : "doesn't match"} the word asked for`);
  if (matched) a.heard = a.word;
  else a.missed = true;
  return { text: matched ? a.word : text, live: false };
}

/** The turn's hearing block, or "": nothing was asked for, the word was
 *  heard, the message isn't the last recording's words (typed, edited, a
 *  button), or it is a number in digits, which the narrator can judge. */
export function hearingNote(ctx: LearnerCtx, { conversationId, message, locale, mode }: { conversationId: string; message: string; locale: string; mode: Mode }): string {
  const a = asked.get(keyOf(ctx, conversationId));
  if (!a || !message || message.trim() !== a.heard || heardAsked(message, a.word, locale)) return "";
  if (inDigits(message) && !a.missed) return "";
  return hearingBlock({ asked: a.word, locale, measured: a.missed ? "miss" : "unknown", mode });
}
