// Kids stickers, the pure half (docs/DATA.md §Stickers and the grown-up
// PIN): what a lesson earns, the day's cap and the day it counts in, which
// words the stickers show, a pile's count from the ledger, and the bodies
// of the sticker routes. No database, no clock of its own: the server
// (web/server/stickers.ts) passes `now`, the rows and the bank.
//
// A sticker is the picture of a word the child just practised, with the
// word under it; the sticker book is a picture dictionary of what they
// know. Earned only by a kids learner, only by a lesson really done (a
// voice session where they spoke, a word game played through), and only
// the first DAILY_EARNING_LESSONS of those a day: after that the child may
// play on, and the page says kindly that today's stickers are collected.

import { createHash } from "node:crypto";
import { dayStart, readUtcOffset } from "./practice.mjs";

/** Stickers a finished voice session earns. */
export const SESSION_STICKERS = 3;
/** Stickers a finished word game earns. */
export const GAME_STICKERS = 2;
/** Lessons a day that earn; the rest earn nothing (and say so kindly). */
export const DAILY_EARNING_LESSONS = 3;
/** A voice session earns only when the child said at least this many lines. */
export const MIN_SESSION_TURNS = 3;
/** A game is at most this many rounds (pictures.mjs GAME_ROUNDS). */
export const GAME_ROUNDS_MAX = 8;
/** ...and a finish needs at least this many answers, whatever the game had. */
export const GAME_ROUNDS_MIN = 4;
/** A finish credits only picture answers from this long before it: a game
 *  is a few minutes, and yesterday's leftover taps aren't today's game. */
export const GAME_FINISH_WINDOW_MS = 60 * 60_000;

/** The piles a sticker can be in; the child chooses between the two. */
export const PILES = ["waiting", "build", "jar", "removed", "spent"];
/** Where the child (and a grown-up's move) may put a sticker. */
export const PLACES = ["build", "jar"];
/** A grown-up's note, at most (characters). */
export const NOTE_MAX = 120;
/** Stickers a grown-up may add at once. */
export const ADD_MAX = 10;
/** Four digits, nothing else. */
export const PIN_RE = /^[0-9]{4}$/;
/** A finish's submit id (stickers.submit_id's check). */
export const SUBMIT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

const ms = (d) => new Date(d).getTime();

/* ---------------------------------- the day --------------------------------- */

/**
 * The learner's day `now` falls in, as YYYY-MM-DD: Practice's day (dayStart,
 * the 4 a.m. rollover) in the zone `utcOffsetMinutes` names (local minus
 * UTC, the browser's -getTimezoneOffset()). A finished game carries the
 * page's offset; a session's end has no page (it may be the two-hour idle
 * end), so the server's own zone stands in for it there.
 */
export function learnerDay(now, utcOffsetMinutes = 0) {
  const off = readUtcOffset(utcOffsetMinutes);
  const start = dayStart(now, off);
  // dayStart is a UTC instant; shifted by the offset it reads as the local
  // date (the rollover hour is past midnight, so the date is the day's).
  return new Date(start.getTime() + off * 60_000).toISOString().slice(0, 10);
}

/** The server's own UTC offset at `now`, for a lesson with no page. */
export const serverOffset = (now) => -new Date(now).getTimezoneOffset();

/* ---------------------------------- earning --------------------------------- */

/** What a lesson earns given how many lessons already earned today:
 *  `{ earn, capped }`. Past the cap it earns nothing, and says so. */
export function lessonEarns(kind, earnedToday) {
  const earn = kind === "game" ? GAME_STICKERS : SESSION_STICKERS;
  if (earnedToday >= DAILY_EARNING_LESSONS) return { earn: 0, capped: true };
  return { earn, capped: false };
}

/** Whether a session was really done: the child spoke at least
 *  MIN_SESSION_TURNS lines (a line with words in it). */
export function sessionCounts(learnerLines) {
  return learnerLines.filter((t) => typeof t === "string" && t.trim() !== "").length >= MIN_SESSION_TURNS;
}

/** The answers a finish needs: the rounds the game had (as the page says),
 *  held to GAME_ROUNDS_MIN..GAME_ROUNDS_MAX. The page can only ever ask for
 *  more than four, never fewer: four real answers are the floor. */
export function roundsNeeded(claimed) {
  const n = Number.isInteger(claimed) ? claimed : GAME_ROUNDS_MAX;
  return Math.min(GAME_ROUNDS_MAX, Math.max(GAME_ROUNDS_MIN, n));
}

/**
 * Which of the learner's picture answers a finish credits: those above the
 * watermark (the highest id an earlier finish passed) and inside the window
 * before `now`. `reviews`: `{ id, reviewedAt, rating, phraseId }`, any
 * order. Returns them oldest first, at most GAME_ROUNDS_MAX (the latest
 * ones: a game is the last answers made), with the new watermark: the
 * highest id above the old one, credited or not (`maxAbove`, when the
 * caller read only the window), so answers too old to count are passed over
 * once and never come back.
 */
export function creditable(reviews, { watermark = 0, maxAbove = 0, now }) {
  const since = ms(now) - GAME_FINISH_WINDOW_MS;
  const above = reviews.filter((r) => r.id > watermark).sort((a, b) => a.id - b.id);
  const fresh = above.filter((r) => ms(r.reviewedAt) >= since && ms(r.reviewedAt) <= ms(now) + 60_000);
  const credited = fresh.slice(-GAME_ROUNDS_MAX);
  const through = Math.max(watermark, maxAbove, above.length ? above[above.length - 1].id : 0);
  return { credited, through };
}

/** A game's words in the order its stickers prefer them: right answers
 *  first (latest first), then the rest it played. */
export function gameWords(credited) {
  const latest = [...credited].reverse();
  return [...new Set([...latest.filter((r) => r.rating >= 3), ...latest].map((r) => r.phraseId))];
}

/* --------------------------------- the words -------------------------------- */

/** A stable order from a seed: the same lesson always picks the same words. */
function seeded(list, seed, key) {
  const h = (x) => createHash("sha256").update(`${seed}\u0000${key(x)}`).digest("hex");
  return [...list].map((x) => [h(x), x]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, x]) => x);
}

/**
 * The words a lesson's `count` stickers show, from `bank` (the pictures a
 * kids learner may see in this language, `{ phraseId, ... }`):
 *   1. the lesson's own words (`lessonWords`, in their order: a session's
 *      glossed words, a game's right answers first) not yet in the book;
 *   2. any other word of the bank not yet in the book (in a seeded order);
 *   3. then repeats: the lesson's own words first, then the rest, the ones
 *      the book holds fewest of first.
 * Never one word twice in a lesson. `inBook`: phrase id → how many of its
 * stickers the book holds. Fewer than `count` come back only when the bank
 * is smaller; the server makes the rest plain stars.
 */
export function chooseStickerWords({ bank, lessonWords = [], inBook = new Map(), count, seed = "" }) {
  const byId = new Map(bank.map((b) => [b.phraseId, b]));
  const own = [...new Set(lessonWords)].filter((id) => byId.has(id));
  const ownSet = new Set(own);
  const others = seeded(bank.filter((b) => !ownSet.has(b.phraseId)).map((b) => b.phraseId), seed, (x) => x);
  const held = (id) => inBook.get(id) ?? 0;
  const fewest = (ids) => ids.map((id, i) => [id, i]).sort((a, b) => held(a[0]) - held(b[0]) || a[1] - b[1]).map(([id]) => id);
  const order = [
    ...own.filter((id) => !held(id)),
    ...others.filter((id) => !held(id)),
    ...fewest(own.filter((id) => held(id))),
    ...fewest(others.filter((id) => held(id))),
  ];
  return order.slice(0, Math.max(0, count)).map((id) => byId.get(id));
}

/* --------------------------------- the piles -------------------------------- */

/** A pile's count is a sum over the ledger: the moves into it less the
 *  moves out of it (`moves`: `{ fromPile, toPile }`). */
export function pileCounts(moves) {
  const out = Object.fromEntries(PILES.map((p) => [p, 0]));
  for (const m of moves) {
    if (m.toPile in out) out[m.toPile] += 1;
    if (m.fromPile && m.fromPile in out) out[m.fromPile] -= 1;
  }
  return out;
}

/* ---------------------------------- bodies ---------------------------------- */

const isObject = (b) => !!b && typeof b === "object" && !Array.isArray(b);

/** A grown-up's note: one line, trimmed, at most NOTE_MAX characters. */
export function readNote(v) {
  if (v === undefined || v === null) return { value: null };
  if (typeof v !== "string") return { error: "a note is text" };
  const note = v.replace(/\s+/g, " ").trim();
  if ([...note].length > NOTE_MAX) return { error: `Keep the note to ${NOTE_MAX} characters.` };
  return { value: note || null };
}

/** POST /api/stickers/:id/place and a grown-up's move: `{ where }`. */
export function readPlace(body) {
  if (!isObject(body)) return { error: "the body must be a JSON object" };
  if (!PLACES.includes(body.where)) return { error: "where is build or jar" };
  return { value: body.where };
}

/** POST /api/game/finish: `{ submitId, rounds, tz? }`. */
export function readFinish(body) {
  if (!isObject(body)) return { error: "the body must be a JSON object" };
  if (typeof body.submitId !== "string" || !SUBMIT_ID_RE.test(body.submitId)) return { error: "submitId must be 8 to 64 letters, digits, - or _" };
  if (!Number.isInteger(body.rounds) || body.rounds < 1 || body.rounds > 50) return { error: "rounds must be a whole number of rounds" };
  return { value: { submitId: body.submitId, rounds: body.rounds, utcOffsetMinutes: readUtcOffset(body.tz) } };
}

/** A grown-up's add: `{ count, where?, note? }` (where: waiting, build or jar). */
export function readAdd(body) {
  if (!isObject(body)) return { error: "the body must be a JSON object" };
  if (!Number.isInteger(body.count) || body.count < 1 || body.count > ADD_MAX) return { error: `Add 1 to ${ADD_MAX} stickers.` };
  const where = body.where ?? "waiting";
  if (!["waiting", ...PLACES].includes(where)) return { error: "where is waiting, build or jar" };
  const note = readNote(body.note);
  if (note.error) return { error: note.error };
  return { value: { count: body.count, where, note: note.value } };
}

/** A grown-up's removal: `{ note? }`. */
export function readRemove(body) {
  if (!isObject(body)) return { error: "the body must be a JSON object" };
  const note = readNote(body.note);
  if (note.error) return { error: note.error };
  return { value: { note: note.value } };
}
