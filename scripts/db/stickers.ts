// Stickers: the only code that reads or writes the sticker tables
// (docs/DATA.md §Stickers and the grown-up PIN). A kids learner's own rows,
// across their languages, through forLearner (owned.ts); the one read of a
// language's rows (a finish's picture answers) goes through that language's
// scope. The ledger, sticker_moves, is only ever added to: a pile's count is
// a sum of its rows (stickers.mjs pileCounts), and stickers.pile is the last
// row's `to_pile`, written in the same transaction.
//
// Every write that can earn takes the learner's row lock first
// (accounts.ts lockLearner, the one lock order for learners), so two ends
// or two finishes at once can't both slip under the day's cap, and a
// finish's watermark is read and moved in one queue.
//
// Erasable TypeScript only, like schema.ts: `node --test` imports it as is.

import { and, asc, desc, eq, gt, gte, inArray, max, ne, sql, type SQL } from "drizzle-orm";
import { GAME_FINISH_WINDOW_MS, creditable, lessonEarns, roundsNeeded } from "../stickers.mjs";
import { lockLearner } from "./accounts.ts";
import { forLanguageProfile, forLearner, type Db, type LanguageProfileRef } from "./owned.ts";
import { cards, phrasePictures, phrases, reviews, stickerLessons, stickerMoves, stickers, type StickerPile } from "./schema.ts";

export type StickerRow = typeof stickers.$inferSelect;
export type LessonRow = typeof stickerLessons.$inferSelect;
export type MoveReason = "earned" | "added" | "placed" | "moved" | "removed" | "spent" | "built";

/** What a new sticker shows: a word and its picture as phrase_pictures has
 *  them, or nothing at all (a plain star). */
export interface StickerDraft {
  phraseId: string | null;
  word: string | null;
  lang: string;
  pictureFile: string | null;
  pictureType: string | null;
  pictureStockId: string | null;
  pictureTheme: string | null;
}

export const STAR: StickerDraft = { phraseId: null, word: null, lang: "", pictureFile: null, pictureType: null, pictureStockId: null, pictureTheme: null };

/** Why a sticker write was refused; the route turns it into a status. */
export class StickerRefused extends Error {
  why: "gone" | "placed" | "same" | "not_finished";
  constructor(why: StickerRefused["why"], message: string) {
    super(message);
    this.why = why;
  }
}

/** The result of an earning lesson: its row, its stickers, and whether this
 *  was a replay of one already recorded (the same conversation or submit). */
export interface Earned {
  lesson: LessonRow;
  stickers: StickerRow[];
  replayed: boolean;
}

/** Stickers made for a lesson or a grown-up: `drafts` first, plain stars
 *  for the rest of `count`. Each with its ledger row, into `pile`. */
async function make(tx: Db, learnerId: string, count: number, drafts: StickerDraft[], v: { lessonId: string | null; source: StickerRow["source"]; pile: StickerPile; reason: MoveReason; note: string | null; now: Date }): Promise<StickerRow[]> {
  if (count <= 0) return [];
  const mine = forLearner(tx, learnerId);
  const shown = Array.from({ length: count }, (_, i) => drafts[i] ?? STAR);
  const rows = await mine.insert(
    stickers,
    shown.map((d) => ({ ...d, lessonId: v.lessonId, source: v.source, pile: v.pile, placedAt: v.pile === "waiting" ? null : v.now, note: v.note, earnedAt: v.now })),
  );
  await mine.insert(stickerMoves, rows.map((r) => ({ stickerId: r.id, fromPile: null, toPile: v.pile, reason: v.reason, note: v.note, createdAt: v.now })));
  return rows;
}

/** The order stickers were made in: their first ledger row's (one insert
 *  gives a lesson's stickers the same earned_at, and ids are random). Spelled
 *  out with an alias and the outer table's name, as conversations.ts's
 *  LAST_TURN is. */
const MADE = sql.raw(`(select min(m.id) from sticker_moves m where m.sticker_id = "stickers"."id")`);

async function stickersOf(db: Db, learnerId: string, lessonId: string): Promise<StickerRow[]> {
  return forLearner(db, learnerId).list(stickers, eq(stickers.lessonId, lessonId), { orderBy: [asc(stickers.earnedAt), asc(MADE)] });
}

/** Lessons of this learner that earned on `day` (the cap's count). */
async function earningLessons(db: Db, learnerId: string, day: string): Promise<number> {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(stickerLessons)
    .where(forLearner(db, learnerId).where(stickerLessons, and(eq(stickerLessons.day, day), gt(stickerLessons.earned, 0)) as SQL));
  return n;
}

/** How many earning lessons the learner has had on `day`. */
export async function lessonsEarnedOn(db: Db, learnerId: string, day: string): Promise<number> {
  return earningLessons(db, learnerId, day);
}

/**
 * A kids voice session's stickers, once per conversation: the lesson row
 * (earning nothing past the day's cap, or when the child said too little:
 * `spoke` false) and up to `earn` stickers from `drafts`, in one
 * transaction under the learner's lock. A second call for the same
 * conversation answers what the first one stored.
 */
export async function earnForSession(
  db: Db,
  learnerId: string,
  v: { conversationId: string; turns: number; spoke: boolean; day: string; drafts: StickerDraft[]; now?: Date },
): Promise<Earned> {
  const now = v.now ?? new Date();
  return db.transaction(async (tx) => {
    await lockLearner(tx, learnerId);
    const mine = forLearner(tx, learnerId);
    const had = await mine.get(stickerLessons, eq(stickerLessons.conversationId, v.conversationId));
    if (had) return { lesson: had, stickers: await stickersOf(tx, learnerId, had.id), replayed: true };
    const earn = v.spoke ? lessonEarns("session", await earningLessons(tx, learnerId, v.day)).earn : 0;
    const [lesson] = await mine.insert(stickerLessons, { kind: "session", conversationId: v.conversationId, rounds: v.turns, day: v.day, earned: earn, createdAt: now });
    const made = await make(tx, learnerId, earn, v.drafts, { lessonId: lesson.id, source: "session", pile: "waiting", reason: "earned", note: null, now });
    return { lesson, stickers: made, replayed: false };
  });
}

/** A finish's earlier reply, if this submit id was seen. */
export async function finishBySubmit(db: Db, learnerId: string, submitId: string): Promise<Earned | null> {
  const had = await forLearner(db, learnerId).get(stickerLessons, eq(stickerLessons.submitId, submitId));
  return had ? { lesson: had, stickers: await stickersOf(db, learnerId, had.id), replayed: true } : null;
}

/** The highest review id an earlier finish of this learner passed (0: none). */
async function watermarkOf(db: Db, learnerId: string): Promise<number> {
  const [{ w }] = await db
    .select({ w: max(stickerLessons.reviewsThrough) })
    .from(stickerLessons)
    .where(forLearner(db, learnerId).where(stickerLessons, eq(stickerLessons.kind, "game")));
  return Number(w ?? 0);
}

/** A picture answer a finish may credit. */
export interface PictureAnswer {
  id: number;
  reviewedAt: Date;
  rating: number;
  phraseId: string;
}

/**
 * The picture answers of this language above the learner's watermark that a
 * finish would credit now (stickers.mjs creditable), with the watermark it
 * would leave. Read-only: the server asks it first to choose the stickers'
 * words, and finishGame asks it again under the lock.
 */
export async function creditableAnswers(db: Db, profile: LanguageProfileRef, now: Date): Promise<{ credited: PictureAnswer[]; through: number; watermark: number }> {
  const watermark = await watermarkOf(db, profile.learnerId);
  const mine = forLanguageProfile(db, profile);
  const since = new Date(now.getTime() - GAME_FINISH_WINDOW_MS);
  const above = and(eq(reviews.mode, "picture"), gt(reviews.id, watermark)) as SQL;
  const [{ top }] = await db.select({ top: max(reviews.id) }).from(reviews).where(mine.where(reviews, above));
  const rows = await db
    .select({ id: reviews.id, reviewedAt: reviews.reviewedAt, rating: reviews.rating, phraseId: cards.phraseId })
    .from(reviews)
    .innerJoin(cards, and(eq(cards.id, reviews.cardId), eq(cards.languageProfileId, reviews.languageProfileId)))
    .where(mine.where(reviews, and(above, gte(reviews.reviewedAt, since)) as SQL))
    .orderBy(desc(reviews.id))
    .limit(50);
  const out = creditable(rows, { watermark, maxAbove: Number(top ?? 0), now });
  return { ...out, watermark };
}

/**
 * A word game's finish: credited only with the picture answers no earlier
 * finish passed (the watermark), at least roundsNeeded(rounds) of them
 * from the last hour, else StickerRefused("not_finished") and nothing
 * stored. Once per submit id (a resend replays the first reply, even after
 * the cap or a later finish). Under the learner's lock: two finishes at
 * once queue, and the second finds the first's watermark.
 */
export async function finishGame(
  db: Db,
  profile: LanguageProfileRef,
  v: { submitId: string; rounds: number; day: string; drafts: StickerDraft[]; now?: Date },
): Promise<Earned> {
  const now = v.now ?? new Date();
  const learnerId = profile.learnerId;
  return db.transaction(async (tx) => {
    await lockLearner(tx, learnerId);
    const had = await finishBySubmit(tx, learnerId, v.submitId);
    if (had) return had;
    const { credited, through } = await creditableAnswers(tx, profile, now);
    if (credited.length < roundsNeeded(v.rounds)) throw new StickerRefused("not_finished", "That game isn't finished yet.");
    const { earn } = lessonEarns("game", await earningLessons(tx, learnerId, v.day));
    const [lesson] = await forLearner(tx, learnerId).insert(stickerLessons, {
      kind: "game", submitId: v.submitId, reviewsThrough: through, rounds: credited.length, day: v.day, earned: earn, createdAt: now,
    });
    const made = await make(tx, learnerId, earn, v.drafts, { lessonId: lesson.id, source: "game", pile: "waiting", reason: "earned", note: null, now });
    return { lesson, stickers: made, replayed: false };
  });
}

/** A conversation's lesson and its stickers, or null while it has none. */
export async function sessionLesson(db: Db, learnerId: string, conversationId: string): Promise<Earned | null> {
  const had = await forLearner(db, learnerId).get(stickerLessons, eq(stickerLessons.conversationId, conversationId));
  return had ? { lesson: had, stickers: await stickersOf(db, learnerId, had.id), replayed: true } : null;
}

/** A sticker in the book, with what its word's picture is now (the phrase's
 *  language and picture row, while the phrase exists). */
export interface BookRow extends StickerRow {
  phraseLanguageId: string | null;
  reading: string | null;
  live: { status: string; file: string | null; contentType: string | null; stockId: string | null; theme: string | null; phraseKey: string; text: string | null; meaning: string | null } | null;
}

/** Every sticker not taken away, newest first, with its word's picture as
 *  it is now. The phrase and its picture are joined on the learner too, so
 *  the join can only ever reach the learner's own rows. */
export async function stickerBook(db: Db, learnerId: string, opts: { removed?: boolean; ids?: string[] } = {}): Promise<BookRow[]> {
  // Only these stickers (a picture request, a lesson's reply): one row read
  // each, not the whole book, which grows by some nine stickers a day.
  if (opts.ids && !opts.ids.length) return [];
  const only = opts.ids ? (inArray(stickers.id, opts.ids) as SQL) : undefined;
  const kept = opts.removed ? undefined : (ne(stickers.pile, "removed") as SQL);
  const mine = forLearner(db, learnerId);
  const rows = await db
    .select({
      s: stickers,
      phraseLanguageId: phrases.languageProfileId,
      text: phrases.text,
      meaning: phrases.meaning,
      reading: phrases.reading,
      status: phrasePictures.status,
      file: phrasePictures.file,
      contentType: phrasePictures.contentType,
      stockId: phrasePictures.stockId,
      theme: phrasePictures.theme,
      phraseKey: phrasePictures.phraseKey,
    })
    .from(stickers)
    .leftJoin(phrases, and(eq(phrases.id, stickers.phraseId), eq(phrases.learnerId, stickers.learnerId)))
    .leftJoin(phrasePictures, and(eq(phrasePictures.phraseId, phrases.id), eq(phrasePictures.languageProfileId, phrases.languageProfileId), eq(phrasePictures.learnerId, stickers.learnerId)))
    .where(mine.where(stickers, only && kept ? and(only, kept) : (only ?? kept)))
    .orderBy(desc(stickers.earnedAt), asc(MADE));
  return rows.map((r) => ({
    ...r.s,
    phraseLanguageId: r.phraseLanguageId,
    reading: r.reading ?? null,
    live: r.status ? { status: r.status, file: r.file, contentType: r.contentType, stockId: r.stockId, theme: r.theme, phraseKey: r.phraseKey!, text: r.text, meaning: r.meaning } : null,
  }));
}

/** One sticker of this learner's, with its word's picture as it is now. */
export async function stickerById(db: Db, learnerId: string, id: string): Promise<BookRow | undefined> {
  return (await stickerBook(db, learnerId, { removed: true, ids: [id] }))[0];
}

/** Phrase id → how many of its stickers the book holds (not taken away). */
export async function inBook(db: Db, learnerId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ phraseId: stickers.phraseId, n: sql<number>`count(*)::int` })
    .from(stickers)
    .where(forLearner(db, learnerId).where(stickers, and(ne(stickers.pile, "removed"), sql`${stickers.phraseId} is not null`) as SQL))
    .groupBy(stickers.phraseId);
  return new Map(rows.map((r) => [r.phraseId!, r.n]));
}

/** The ledger's rows (oldest first), for the piles' sums. */
export async function movesOf(db: Db, learnerId: string): Promise<{ fromPile: StickerPile | null; toPile: StickerPile }[]> {
  return db
    .select({ fromPile: stickerMoves.fromPile, toPile: stickerMoves.toPile })
    .from(stickerMoves)
    .where(forLearner(db, learnerId).where(stickerMoves))
    .orderBy(asc(stickerMoves.id));
}

/** The latest ledger rows with their stickers' words, newest first: what
 *  the grown-up's corner lists. */
export async function recentMoves(db: Db, learnerId: string, limit = 30) {
  return db
    .select({ id: stickerMoves.id, stickerId: stickerMoves.stickerId, fromPile: stickerMoves.fromPile, toPile: stickerMoves.toPile, reason: stickerMoves.reason, note: stickerMoves.note, at: stickerMoves.createdAt, word: stickers.word })
    .from(stickerMoves)
    .innerJoin(stickers, and(eq(stickers.id, stickerMoves.stickerId), eq(stickers.learnerId, stickerMoves.learnerId)))
    .where(forLearner(db, learnerId).where(stickerMoves))
    .orderBy(desc(stickerMoves.id))
    .limit(limit);
}

/**
 * Move one sticker to `to`, with its ledger row, under a lock on it:
 *  - `placed` (the child): only from `waiting`; placing again is a
 *    grown-up's move (StickerRefused "placed");
 *  - `moved` (a grown-up): from any pile but removed or spent, to another;
 *  - `removed` (a grown-up): from any pile but removed or spent.
 * Gone (another learner's, or none) is StickerRefused "gone".
 * The learner's lock comes first, as in a hand-over (rewards.ts), which
 * holds it while it locks the pile's stickers: the ledger row's key on the
 * learner would otherwise wait on that lock while holding the sticker's,
 * and the two would deadlock.
 */
export async function moveSticker(db: Db, learnerId: string, id: string, to: StickerPile, reason: "placed" | "moved" | "removed", note: string | null = null, now = new Date()): Promise<StickerRow> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, learnerId);
    const mine = forLearner(tx, learnerId);
    const [row] = await tx.select().from(stickers).where(mine.where(stickers, eq(stickers.id, id))).for("update");
    if (!row || row.pile === "removed" || row.pile === "spent") throw new StickerRefused("gone", "There is no such sticker.");
    if (reason === "placed" && row.pile !== "waiting") throw new StickerRefused("placed", "That sticker has its place already.");
    if (row.pile === to) throw new StickerRefused("same", "That sticker is there already.");
    await mine.insert(stickerMoves, { stickerId: id, fromPile: row.pile, toPile: to, reason, note, createdAt: now });
    const [out] = await mine.update(stickers, { pile: to, placedAt: to === "waiting" || to === "removed" ? row.placedAt : now }, eq(stickers.id, id));
    return out;
  });
}

/** A grown-up's added stickers (`adjust`, with the note), into `pile`. */
export async function addStickers(db: Db, learnerId: string, drafts: StickerDraft[], count: number, pile: StickerPile, note: string | null, now = new Date()): Promise<StickerRow[]> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, learnerId);
    return make(tx, learnerId, count, drafts, { lessonId: null, source: "adjust", pile, reason: "added", note, now });
  });
}
