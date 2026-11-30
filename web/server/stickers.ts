import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { and, asc, eq } from "drizzle-orm";
import { languageProfileOwner } from "../../scripts/db/accounts.ts";
import { forLanguageProfile, type LanguageProfileRef } from "../../scripts/db/owned.ts";
import {
  StickerRefused, addStickers, creditableAnswers, earnForSession, finishBySubmit, finishGame, inBook, lessonsEarnedOn, moveSticker, movesOf, recentMoves, sessionLesson,
  stickerBook, stickerById, type BookRow, type Earned, type StickerDraft,
} from "../../scripts/db/stickers.ts";
import { isUuid } from "../../scripts/phrases.mjs";
import { hasPicture, readPicture, readStockPicture, stockPicture, stockVersion } from "../../scripts/picture-store.mjs";
import { pictureKey } from "../../scripts/pictures.mjs";
import { readUtcOffset } from "../../scripts/practice.mjs";
import {
  DAILY_EARNING_LESSONS, GAME_STICKERS, MIN_SESSION_TURNS, SESSION_STICKERS, chooseStickerWords, gameWords, learnerDay, pileCounts, readAdd, readFinish, readPlace, readRemove,
  roundsNeeded, serverOffset, sessionCounts,
} from "../../scripts/stickers.mjs";
import { localeFor } from "../../scripts/voice.mjs";
import type { LessonStickersReply, Sticker, StickerBookReply, StickerLedgerReply, StickerPiles, StickerReply, StickerToday } from "../shared/stickers.ts";
import { learnerMode, type LearnerCtx } from "./auth.ts";
import { rawDb, schema } from "./db.ts";
import { readPinState, requirePin, setPin } from "./pin.ts";
import { childGoalOf, childRewards, handleRewards } from "./rewards.ts";
import { kidsStickerBank, stockWithheld } from "./pictures.ts";
import { HttpError, methodNotAllowed, readJsonBody, sendJson, subPath } from "./sse.ts";

// Kids stickers (docs/DATA.md §Stickers and the grown-up PIN; ld-j09.2). A
// sticker is the picture of a word the child just practised, with the word
// under it; the sticker book is a picture dictionary of what they know.
// After a lesson the child places each new sticker toward the big build or
// into the treat jar; the build fills toward a goal a grown-up set up and
// the jar pays for the family's prize shelf (rewards.ts, ld-j09.3). No new art and no call of any kind: only pictures already
// ready that a kids learner may see.
//
//   GET  /api/stickers                          the book: stickers, the piles' counts, the PIN's state
//   GET  /api/stickers/session/:conversationId  ?tz=: that session's stickers ({pending} while being counted)
//   POST /api/stickers/:id/place                {where: build|jar}: the child, once (from waiting)
//   GET  /api/stickers/:id/picture/:ref         its picture (immutable; :ref changes with the picture)
//   GET  /api/stickers/pin                      {set, lockedFor}
//   POST /api/stickers/pin                      {password, pin}: choose or change it (the account's password)
//   GET  /api/stickers/grownup                  PIN: the recent ledger
//   POST /api/stickers/grownup/check            PIN: {ok} (opens the grown-up's corner; each later call sends it again)
//   POST /api/stickers/grownup/add              PIN: {count, where?, note?}
//   POST /api/stickers/grownup/:id/move         PIN: {where: build|jar}
//   POST /api/stickers/grownup/:id/remove       PIN: {note?}
//   …/api/stickers/grownup/{rewards,goal,prizes} PIN: the build goal and the prize shelf (rewards.ts)
//   POST /api/game/finish                       {submitId, rounds, tz?}: a word game played through
//
// All mounted with wrap's `learner: true`. Kids only, by the session's
// learner (learnerMode), never by the request: an adult learner's book is
// empty and every other route a 403. The grown-up routes need the PIN on
// each request (pin.ts); a kids learner plays under the grown-up's login.
//
// Earning is the server's alone, and idempotent:
//  - a voice session, in onConversationEnded (stickersAfterEnd: once per
//    conversation by the lesson's unique key, in the background, never
//    holding up or failing End), when the child said at least
//    MIN_SESSION_TURNS lines;
//  - a word game, by POST /api/game/finish: only the picture answers no
//    earlier finish passed (the watermark), at least four, never trusting
//    the page's say-so; a resend replays the first reply;
//  - the first DAILY_EARNING_LESSONS earning lessons of the learner's day
//    (stickers.mjs learnerDay: Practice's 4 a.m. rollover, in the page's
//    zone for a finish and the server's for a session's end) earn; the rest
//    are kept with nothing earned, and the reply says `capped`.

const { conversations, turns, phraseSightings } = schema;

const KIDS_ONLY = "Stickers are for kids learners.";
const kidsOnly = (req: IncomingMessage, ctx: LearnerCtx) => {
  if (learnerMode(req, ctx) !== "kids") throw new HttpError(403, KIDS_ONLY);
};
const profileOf = (ctx: LearnerCtx): LanguageProfileRef => ({ id: ctx.language.id, learnerId: ctx.language.learnerId });

/* -------------------------------- the pictures ------------------------------- */

type Shown = { ref: string; stock: { stockId: string; theme: string } | null; file: string; type: string };

/**
 * The picture a sticker shows now, or null (a plain star). While its word
 * is in the bank with a ready picture for the word as it is, that picture
 * (a redraw shows the new one); a word whose picture a grown-up removed or
 * the provider refused shows none; otherwise (the phrase deleted, being
 * drawn again, or edited since) the picture it was earned with, while the
 * file is there. A shared stock picture a kids learner is kept from (Adults
 * only, an open report, a concept gone) is never shown, whichever it is.
 */
function shownPicture(row: BookRow, withheld: (r: { stockId: string | null }) => boolean): Shown | null {
  const live = row.live;
  if (row.phraseId && live) {
    if (live.status === "removed" || live.status === "failed") return null;
    const current = live.phraseKey === pictureKey({ text: live.text, meaning: live.meaning });
    if (live.status === "ready" && live.file && live.contentType && current) {
      return fromFile(live.file, live.contentType, live.stockId && live.theme ? { stockId: live.stockId, theme: live.theme } : null, withheld);
    }
  }
  if (!row.pictureFile || !row.pictureType) return null;
  const stock = row.pictureStockId && row.pictureTheme ? { stockId: row.pictureStockId, theme: row.pictureTheme } : null;
  // A word's own file goes with its phrase or its redraw: gone, a star.
  if (!stock && !hasPicture(row.pictureFile, row.pictureType)) return null;
  return fromFile(row.pictureFile, row.pictureType, stock, withheld);
}

function fromFile(file: string, type: string, stock: { stockId: string; theme: string } | null, withheld: (r: { stockId: string | null }) => boolean): Shown | null {
  if (!stock) return { ref: file, stock: null, file, type };
  if (withheld({ stockId: stock.stockId }) || !stockPicture(stock.theme, stock.stockId)) return null;
  // As pictures.ts pictureRef: the stock file's version in the URL, so a
  // stock picture drawn again isn't hidden by the year-long cache.
  const v = stockVersion(stock.theme, stock.stockId);
  return { ref: v ? `${file}.${v}` : file, stock, file, type };
}

function toSticker(row: BookRow, ctx: LearnerCtx, withheld: (r: { stockId: string | null }) => boolean): Sticker {
  const shown = row.word ? shownPicture(row, withheld) : null;
  return {
    id: row.id,
    word: row.word,
    lang: row.lang,
    ...(row.reading && row.phraseLanguageId === ctx.language.id ? { reading: row.reading } : {}),
    picture: shown?.ref ?? null,
    phraseId: row.phraseId,
    // Its word said by the game's audio route, which plays the page's
    // language only.
    hear: !!row.word && !!row.phraseId && row.phraseLanguageId === ctx.language.id,
    pile: row.pile,
    source: row.source,
    earnedAt: row.earnedAt.toISOString(),
  };
}

async function servePicture(res: ServerResponse, ctx: LearnerCtx, id: string, ref: string): Promise<void> {
  const row = isUuid(id) ? await stickerById(rawDb(), ctx.learner.id, id.toLowerCase()) : undefined;
  const shown = row && row.pile !== "removed" && row.word ? shownPicture(row, await stockWithheld("kids")) : null;
  if (!shown || shown.ref !== ref) throw new HttpError(404, "no such picture");
  const pic = shown.stock ? readStockPicture(shown.stock.theme, shown.stock.stockId) : (() => {
    const bytes = readPicture(shown.file, shown.type);
    return bytes ? { bytes, type: shown.type } : null;
  })();
  if (!pic) throw new HttpError(404, "no such picture");
  res.writeHead(200, {
    "Content-Type": pic.type,
    "Content-Length": pic.bytes.length,
    "Cache-Control": "private, max-age=31536000, immutable",
    Vary: "Cookie, X-Learner-Id, X-Language-Profile-Id",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(pic.bytes);
}

/* ---------------------------------- earning --------------------------------- */

/**
 * What `count` new stickers of this language show (stickers.mjs
 * chooseStickerWords): the lesson's own words first, then words not yet in
 * the book, then repeats; plain stars where the bank runs out (the db
 * layer fills them in). Reads rows and files only.
 */
async function drafts(profile: LanguageProfileRef, language: { targetLanguage: string; targetVariant: string }, lessonWords: string[], count: number, seed: string): Promise<StickerDraft[]> {
  const [bank, book] = await Promise.all([kidsStickerBank(profile, language), inBook(rawDb(), profile.learnerId)]);
  const lang = localeFor(language.targetLanguage, language.targetVariant) ?? "";
  return chooseStickerWords({ bank, lessonWords, inBook: book, count, seed }).map((w) => ({
    phraseId: w.phraseId,
    word: w.text,
    lang,
    pictureFile: w.picture.file,
    pictureType: w.picture.contentType,
    pictureStockId: w.picture.stockId ? w.picture.stockId : null,
    pictureTheme: w.picture.stockId ? w.picture.theme : null,
  }));
}

const running = new Set<Promise<unknown>>();

/** How long after End the background count is given before a request for
 *  the session's stickers counts them itself. */
const RECOUNT_AFTER_MS = 3_000;
/** ...and how long after End it still will. */
const RECOUNT_WITHIN_MS = 24 * 60 * 60 * 1000;

/** Wait for every session's stickers being counted (the tests). */
export async function settleStickers(): Promise<void> {
  while (running.size) await Promise.allSettled([...running]);
}

/**
 * A kids session's stickers, from onConversationEnded (conversations.ts),
 * in the background: never awaited by End, never throwing into it. A
 * failure is logged by its kind only (no word, no transcript).
 */
export function stickersAfterEnd(c: typeof conversations.$inferSelect): void {
  if (c.mode !== "kids") return;
  const p = sessionStickers(c)
    .catch((e) => console.error(`[lingo-dojo] stickers: conversation ${c.id} wasn't counted (${(e as { code?: string })?.code ?? (e as Error)?.name ?? "error"})`))
    .finally(() => running.delete(p));
  running.add(p);
}

async function sessionStickers(c: typeof conversations.$inferSelect, now = new Date()): Promise<Earned | null> {
  const profile = { id: c.languageProfileId, learnerId: c.learnerId };
  const owner = await languageProfileOwner(rawDb(), profile);
  // The learner's own mode decides, as for every route (a kids learner's
  // conversation is always kids; this guards a stored row from any other).
  if (!owner || owner.mode !== "kids") return null;
  const mine = forLanguageProfile(rawDb(), profile);
  const said = await mine.list(turns, and(eq(turns.conversationId, c.id), eq(turns.role, "learner"))!, { orderBy: asc(turns.idx) });
  const spoke = sessionCounts(said.map((t) => t.text));
  // The session's own words, in the order they came up: its glosses, and
  // the recap's kept words when a re-run gets here first (it never does
  // today: the recap runs after this).
  const seen = spoke ? await mine.list(phraseSightings, eq(phraseSightings.conversationId, c.id), { orderBy: asc(phraseSightings.seenAt) }) : [];
  const made = spoke ? await drafts(profile, owner, seen.map((s) => s.phraseId), SESSION_STICKERS, c.id) : [];
  return earnForSession(rawDb(), c.learnerId, { conversationId: c.id, turns: said.length, spoke, day: learnerDay(now, serverOffset(now)), drafts: made, now });
}

async function today(learnerId: string, utcOffsetMinutes: number, now = new Date()): Promise<StickerToday> {
  const lessons = await lessonsEarnedOn(rawDb(), learnerId, learnerDay(now, utcOffsetMinutes));
  return { lessons, cap: DAILY_EARNING_LESSONS, full: lessons >= DAILY_EARNING_LESSONS };
}

async function lessonReply(ctx: LearnerCtx, earned: Earned, utcOffsetMinutes: number): Promise<LessonStickersReply> {
  const withheld = await stockWithheld("kids");
  // In the order they were made (the lesson's own words first).
  const byId = new Map((await stickerBook(rawDb(), ctx.learner.id, { removed: true, ids: earned.stickers.map((s) => s.id) })).map((r) => [r.id, r]));
  const rows = earned.stickers.map((s) => byId.get(s.id)).filter((r): r is BookRow => !!r);
  const { lesson } = earned;
  return {
    stickers: rows.map((r) => toSticker(r, ctx, withheld)),
    capped: lesson.earned === 0 && (lesson.kind === "game" || lesson.rounds >= MIN_SESSION_TURNS),
    ...(lesson.kind === "session" && lesson.earned === 0 && lesson.rounds < MIN_SESSION_TURNS ? { none: true } : {}),
    ...(earned.replayed ? { replayed: true } : {}),
    today: await today(ctx.learner.id, utcOffsetMinutes),
    // The targets show their counts from the start, not only after a placing,
    // and the build its goal's picture.
    ...(await pilesAndGoal(ctx)),
  };
}

/** GET /api/stickers/session/:id: that session's stickers once counted. */
async function sessionReply(req: IncomingMessage, ctx: LearnerCtx, conversationId: string): Promise<LessonStickersReply> {
  // The page's zone when it names one, else the server's (the one the end counted in).
  const tz = new URL(req.url ?? "/", "http://localhost").searchParams.get("tz");
  const off = tz === null ? serverOffset(new Date()) : readUtcOffset(tz);
  const id = isUuid(conversationId) ? conversationId.toLowerCase() : null;
  const conv = id ? await forLanguageProfile(rawDb(), profileOf(ctx)).get(conversations, eq(conversations.id, id)) : undefined;
  if (!id || !conv) throw new HttpError(404, "no such conversation");
  const earned = await sessionLesson(rawDb(), ctx.learner.id, id);
  if (earned) return lessonReply(ctx, earned, off);
  if (conv.mode !== "kids") return { stickers: [], capped: false, none: true, today: await today(ctx.learner.id, off) };
  // Ended but never counted: the background count failed, or the server
  // went down between End and it. Counted here instead, on the day it
  // ended, while that is under a day ago (once per conversation, under the learner's lock, so a count
  // still running and this one make one lesson). A failure stays pending:
  // the page asks again.
  const ended = conv.endedAt ? Date.now() - conv.endedAt.getTime() : 0;
  // Only a session of the last day: an older one (every session from
  // before stickers existed, too) is never counted by being asked about,
  // or History would be a way to fill the book past days' caps.
  if (ended > RECOUNT_WITHIN_MS) return { stickers: [], capped: false, none: true, today: await today(ctx.learner.id, off) };
  if (conv.endedAt && ended > RECOUNT_AFTER_MS) {
    const late = await sessionStickers(conv, conv.endedAt).catch((e) => {
      console.error(`[lingo-dojo] stickers: conversation ${conv.id} wasn't counted (${(e as { code?: string })?.code ?? (e as Error)?.name ?? "error"})`);
      return null;
    });
    const now = late && (await sessionLesson(rawDb(), ctx.learner.id, id));
    if (now) return lessonReply(ctx, now, off);
  }
  // Not counted yet: still open (End on its way), or ended a moment ago.
  return { stickers: [], capped: false, pending: true, today: await today(ctx.learner.id, off) };
}

/** POST /api/game/finish. */
export async function handleGameFinish(req: IncomingMessage, res: ServerResponse, ctx: LearnerCtx): Promise<void> {
  if (subPath(req)) return sendJson(res, 404, { error: "no such route" });
  if (req.method !== "POST") return methodNotAllowed(res, "POST");
  kidsOnly(req, ctx);
  const r = readFinish(await readJsonBody(req));
  if (r.error !== undefined) throw new HttpError(400, r.error);
  const { submitId, rounds, utcOffsetMinutes } = r.value;
  const profile = profileOf(ctx);
  const had = await finishBySubmit(rawDb(), ctx.learner.id, submitId);
  if (had) return sendJson(res, 200, await lessonReply(ctx, had, utcOffsetMinutes));
  const now = new Date();
  // Asked once here to choose the words (a game's right answers first),
  // and again by finishGame under the learner's lock, which decides.
  const pre = await creditableAnswers(rawDb(), profile, now);
  if (pre.credited.length < roundsNeeded(rounds)) throw new HttpError(409, "That game isn't finished yet.");
  const made = await drafts(profile, ctx.language, gameWords(pre.credited), GAME_STICKERS, submitId);
  try {
    const earned = await finishGame(rawDb(), profile, { submitId, rounds, day: learnerDay(now, utcOffsetMinutes), drafts: made, now });
    sendJson(res, 200, await lessonReply(ctx, earned, utcOffsetMinutes));
  } catch (e) {
    if (e instanceof StickerRefused) throw new HttpError(409, e.message);
    throw e;
  }
}

/* ---------------------------------- the book --------------------------------- */

async function piles(learnerId: string): Promise<StickerPiles> {
  const c = pileCounts(await movesOf(rawDb(), learnerId));
  return { waiting: c.waiting, build: c.build, jar: c.jar };
}

/** The piles, and the live build goal with how far they take it. */
async function pilesAndGoal(ctx: LearnerCtx): Promise<{ piles: StickerPiles; goal: StickerReply["goal"] }> {
  const p = await piles(ctx.learner.id);
  return { piles: p, goal: await childGoalOf(ctx, p) };
}

async function book(req: IncomingMessage, ctx: LearnerCtx): Promise<StickerBookReply> {
  if (learnerMode(req, ctx) !== "kids") return { kids: false, stickers: [], piles: { waiting: 0, build: 0, jar: 0 }, pin: { set: false, lockedFor: 0 }, goal: null, shelf: [] };
  const withheld = await stockWithheld("kids");
  const rows = await stickerBook(rawDb(), ctx.learner.id);
  const p = await piles(ctx.learner.id);
  return { kids: true, stickers: rows.map((r) => toSticker(r, ctx, withheld)), piles: p, pin: await readPinState(ctx), ...(await childRewards(ctx, p)) };
}

async function one(ctx: LearnerCtx, id: string): Promise<StickerReply> {
  const row = await stickerById(rawDb(), ctx.learner.id, id);
  if (!row) throw new HttpError(404, "There is no such sticker.");
  return { sticker: toSticker(row, ctx, await stockWithheld("kids")), ...(await pilesAndGoal(ctx)) };
}

const refusal = (e: unknown): never => {
  if (e instanceof StickerRefused) throw new HttpError(e.why === "gone" ? 404 : 409, e.message);
  throw e;
};

/** A sticker id from the path: this learner's only (another's is the same 404 as none). */
const stickerId = (raw: string | undefined): string => {
  if (!isUuid(raw)) throw new HttpError(404, "There is no such sticker.");
  return raw.toLowerCase();
};

async function grownup(req: IncomingMessage, res: ServerResponse, ctx: LearnerCtx, rest: string[]): Promise<void> {
  // Every grown-up request carries the PIN and is checked, each time.
  await requirePin(req, res, ctx);
  if (await handleRewards(req, res, ctx, rest)) return;
  const [what, action] = rest;
  if (what === undefined) {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    const moves = await recentMoves(rawDb(), ctx.learner.id);
    return sendJson(res, 200, {
      moves: moves.map((m) => ({ id: m.id, word: m.word, from: m.fromPile, to: m.toPile, reason: m.reason, note: m.note, at: m.at.toISOString() })),
      piles: await piles(ctx.learner.id),
    } satisfies StickerLedgerReply);
  }
  if (req.method !== "POST") return methodNotAllowed(res, "POST");
  if (what === "check" && action === undefined) return sendJson(res, 200, { ok: true });
  if (what === "add" && action === undefined) {
    const r = readAdd(await readJsonBody(req));
    if (r.error !== undefined) throw new HttpError(400, r.error);
    const made = await drafts(profileOf(ctx), ctx.language, [], r.value.count, randomUUID());
    const rows = await addStickers(rawDb(), ctx.learner.id, made, r.value.count, r.value.where, r.value.note);
    const withheld = await stockWithheld("kids");
    const ids = new Set(rows.map((s) => s.id));
    const all = await stickerBook(rawDb(), ctx.learner.id, { ids: [...ids] });
    return sendJson(res, 201, { stickers: all.map((s) => toSticker(s, ctx, withheld)), piles: await piles(ctx.learner.id) });
  }
  const id = stickerId(what);
  if (action === "move") {
    const r = readPlace(await readJsonBody(req));
    if (r.error !== undefined) throw new HttpError(400, r.error);
    await moveSticker(rawDb(), ctx.learner.id, id, r.value, "moved").catch(refusal);
    return sendJson(res, 200, await one(ctx, id));
  }
  if (action === "remove") {
    const r = readRemove(await readJsonBody(req));
    if (r.error !== undefined) throw new HttpError(400, r.error);
    await moveSticker(rawDb(), ctx.learner.id, id, "removed", "removed", r.value.note).catch(refusal);
    return sendJson(res, 200, { piles: await piles(ctx.learner.id) });
  }
  sendJson(res, 404, { error: "no such route" });
}

/** /api/stickers, mounted with wrap's `learner: true`. */
export async function handleStickers(req: IncomingMessage, res: ServerResponse, ctx: LearnerCtx): Promise<void> {
  const parts = subPath(req).split("/").filter(Boolean);
  if (parts.length === 0) {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    return sendJson(res, 200, await book(req, ctx));
  }
  kidsOnly(req, ctx);
  const [head, ...rest] = parts;
  if (head === "session" && rest.length === 1) {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    return sendJson(res, 200, await sessionReply(req, ctx, rest[0]));
  }
  if (head === "pin" && rest.length === 0) {
    if (req.method === "GET") return sendJson(res, 200, await readPinState(ctx));
    if (req.method !== "POST") return methodNotAllowed(res, "GET, POST");
    return setPin(req, res, ctx);
  }
  if (head === "grownup") return grownup(req, res, ctx, rest);
  if (rest[0] === "place" && rest.length === 1) {
    if (req.method !== "POST") return methodNotAllowed(res, "POST");
    const id = stickerId(head);
    const r = readPlace(await readJsonBody(req));
    if (r.error !== undefined) throw new HttpError(400, r.error);
    await moveSticker(rawDb(), ctx.learner.id, id, r.value, "placed").catch(refusal);
    return sendJson(res, 200, await one(ctx, id));
  }
  if (rest[0] === "picture" && rest.length === 2) {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    return servePicture(res, ctx, head, rest[1]);
  }
  sendJson(res, 404, { error: "no such route" });
}
