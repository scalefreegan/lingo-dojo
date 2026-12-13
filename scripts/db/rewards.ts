// The big build and the prize shelf: the only code that reads or writes
// build_goals, prizes and redemptions (docs/DATA.md §The big build and the
// prize shelf). The goal and the hand-overs are a kids learner's own
// (forLearner); the shelf is the family's (forFamily, ld-f85).
//
// A hand-over spends stickers through the sticker ledger in the same
// transaction: each sticker it takes gets a sticker_moves row (`built` from
// the build, `spent` from the jar) naming the redemption, and its pile
// becomes `spent`, so the piles stay sums of the ledger (stickers.mjs
// pileCounts). Both hand-overs take the learner's row lock first
// (accounts.ts lockLearner) and lock the pile's rows they read, so two at
// once queue and can't spend one sticker twice, and a grown-up's move that
// slips in between is seen.
//
// Erasable TypeScript only, like schema.ts: `node --test` imports it as is.

import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { PRIZE_SHELF_MAX } from "../../web/shared/rewards.ts";
import { oldestFirst } from "../rewards.mjs";
import { lockLearner, lockFamily } from "./accounts.ts";
import { forLearner, forFamily, type Db } from "./owned.ts";
import { buildGoals, prizes, redemptions, stickerMoves, stickers, type BuildKind } from "./schema.ts";

export type GoalRow = typeof buildGoals.$inferSelect;
export type PrizeRow = typeof prizes.$inferSelect;
export type RedemptionRow = typeof redemptions.$inferSelect;

/** Why a reward write was refused; the route turns it into a status. */
export class RewardRefused extends Error {
  why: "gone" | "short" | "full" | "stale";
  constructor(why: RewardRefused["why"], message: string) {
    super(message);
    this.why = why;
  }
}

/* --------------------------------- the goal --------------------------------- */

const live = isNull(buildGoals.handedOverAt);

/** The learner's goal not yet handed over, if a grown-up set one up. */
export async function liveGoal(db: Db, learnerId: string): Promise<GoalRow | undefined> {
  return forLearner(db, learnerId).get(buildGoals, live);
}

/**
 * Set up the learner's goal, or change the live one (its name, kind,
 * pieces and note: a grown-up replacing a Lego set with a car garage is
 * the same edit). The stickers already on the build count toward it either
 * way. Under the learner's lock, so two at once make one goal.
 */
export async function setGoal(db: Db, learnerId: string, v: { name: string; kind: BuildKind; pieces: number; note: string | null }, now = new Date()): Promise<GoalRow> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, learnerId);
    const mine = forLearner(tx, learnerId);
    const had = await mine.get(buildGoals, live);
    if (had) return (await mine.update(buildGoals, { ...v, updatedAt: now }, and(eq(buildGoals.id, had.id), live) as SQL))[0];
    return (await mine.insert(buildGoals, { ...v, createdAt: now, updatedAt: now }))[0];
  });
}

/** Take the live goal away (no hand-over): the build's stickers stay on
 *  the build, toward whatever goal comes next. False when it isn't live. */
export async function removeGoal(db: Db, learnerId: string, goalId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, learnerId);
    return (await forLearner(tx, learnerId).remove(buildGoals, and(eq(buildGoals.id, goalId), live) as SQL)).length > 0;
  });
}

/* --------------------------------- spending --------------------------------- */

/** The order stickers were made in (stickers.ts MADE), the tie-break after
 *  when they were placed. */
const MADE = sql<number>`(select min(m.id) from sticker_moves m where m.sticker_id = "stickers"."id")`;

/**
 * Take `count` stickers from `pile` for redemption `redemptionId`: the ones
 * there longest (rewards.mjs oldestFirst), each with its ledger row into
 * `spent`. The pile's rows are read FOR UPDATE: a concurrent move commits
 * first and its sticker is seen where it went. Null (nothing written) when
 * the pile is short.
 */
async function spend(tx: Db, learnerId: string, pile: "build" | "jar", count: number, redemptionId: string, note: string, now: Date): Promise<string[] | null> {
  const mine = forLearner(tx, learnerId);
  const rows = await tx.select({ id: stickers.id, placedAt: stickers.placedAt, made: MADE }).from(stickers).where(mine.where(stickers, eq(stickers.pile, pile))).for("update");
  const taken: { id: string }[] | null = oldestFirst(rows.map((r) => ({ ...r, made: Number(r.made) })), count);
  if (!taken) return null;
  const ids = taken.map((r) => r.id);
  await mine.insert(stickerMoves, ids.map((stickerId: string) => ({ stickerId, fromPile: pile, toPile: "spent" as const, reason: pile === "build" ? ("built" as const) : ("spent" as const), note, redemptionId, createdAt: now })));
  await mine.update(stickers, { pile: "spent", placedAt: now }, inArray(stickers.id, ids) as SQL);
  return ids;
}

/**
 * Hand the finished build over: the live goal (it must be `goalId`, the
 * one the grown-up saw), its redemption, and its `pieces` oldest build
 * stickers spent (`built`); stickers beyond it stay on the build for the
 * next goal. `pieces` is what the grown-up's screen showed: a goal changed
 * since (a grown-up elsewhere) is RewardRefused "stale", checked here under
 * the lock, so the hand-over takes what was agreed to or nothing.
 * A goal is handed over once, so its id is the hand-over's own: a resend
 * for a goal already handed over (a retried POST whose first reply was
 * lost) replays its redemption, `replayed`, and spends nothing, as a
 * prize's submit id does. RewardRefused "gone" (no such goal, or one taken
 * away) or "short" (not finished). All or nothing, under the learner's
 * lock, so a resend racing the first waits for it and then finds it.
 */
export async function handOverGoal(db: Db, learnerId: string, goalId: string, seen: { pieces: number }, now = new Date()): Promise<{ redemption: RedemptionRow; spent: string[]; replayed: boolean }> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, learnerId);
    const mine = forLearner(tx, learnerId);
    const had = await mine.get(redemptions, and(eq(redemptions.kind, "build"), eq(redemptions.goalId, goalId)) as SQL);
    if (had) {
      if (had.cost !== seen.pieces) throw new RewardRefused("stale", "That build was changed. Have a look at it again.");
      return { redemption: had, spent: [], replayed: true };
    }
    const goal = await mine.get(buildGoals, and(eq(buildGoals.id, goalId), live) as SQL);
    if (!goal) throw new RewardRefused("gone", "That build isn't the one being built now.");
    if (goal.pieces !== seen.pieces) throw new RewardRefused("stale", "That build was changed. Have a look at it again.");
    const [redemption] = await mine.insert(redemptions, { kind: "build", goalId: goal.id, name: goal.name, icon: goal.kind, cost: goal.pieces, createdAt: now });
    const spent = await spend(tx, learnerId, "build", goal.pieces, redemption.id, goal.name, now);
    if (!spent) throw new RewardRefused("short", "That build isn't finished yet.");
    await mine.update(buildGoals, { handedOverAt: now, updatedAt: now }, eq(buildGoals.id, goal.id));
    return { redemption, spent, replayed: false };
  });
}

/**
 * Hand a prize over: one of the family's live prizes this learner may
 * have (for everyone, or only for them), paid with its cost in the treat
 * jar's oldest stickers (`spent`), and its redemption: a snapshot of the
 * name, icon and cost. `seen.cost` is the price the screen showed: a
 * prize repriced since is RewardRefused "stale" (checked under the lock).
 * `seen.submitId` is the hand-over's own id: a resend with it (a retried
 * POST, a double tap) replays the first redemption, `replayed`, and spends
 * nothing; another prize under the same id is "stale". Two different ids
 * are two real hand-overs. RewardRefused "gone" (no such prize for them)
 * or "short" (the jar holds fewer). All or nothing, under the learner's
 * lock, so a resend racing the first waits for it and then finds it.
 */
export async function handOverPrize(
  db: Db,
  owner: { familyId: string; learnerId: string },
  prizeId: string,
  seen: { cost: number; submitId: string },
  now = new Date(),
): Promise<{ redemption: RedemptionRow; spent: string[]; replayed: boolean }> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, owner.learnerId);
    const had = await forLearner(tx, owner.learnerId).get(redemptions, eq(redemptions.submitId, seen.submitId));
    if (had) {
      if (had.prizeId !== prizeId) throw new RewardRefused("stale", "That hand-over was for another prize.");
      return { redemption: had, spent: [], replayed: true };
    }
    const prize = await forFamily(tx, owner.familyId).get(prizes, and(eq(prizes.id, prizeId), shelfFor(owner.learnerId)) as SQL);
    if (!prize) throw new RewardRefused("gone", "That prize isn't on the shelf.");
    if (prize.cost !== seen.cost) throw new RewardRefused("stale", "That prize was changed. Have a look at the shelf again.");
    const [redemption] = await forLearner(tx, owner.learnerId).insert(redemptions, {
      kind: "prize", prizeId: prize.id, name: prize.name, icon: prize.icon, cost: prize.cost, submitId: seen.submitId, createdAt: now,
    });
    const spent = await spend(tx, owner.learnerId, "jar", prize.cost, redemption.id, prize.name, now);
    if (!spent) throw new RewardRefused("short", "The treat jar doesn't hold enough stickers for that yet.");
    return { redemption, spent, replayed: false };
  });
}

/** The learner's hand-overs, newest first. */
export async function handOversOf(db: Db, learnerId: string, limit = 20): Promise<RedemptionRow[]> {
  return forLearner(db, learnerId).list(redemptions, undefined, { orderBy: [desc(redemptions.createdAt), desc(redemptions.id)], limit });
}

/* --------------------------------- the shelf -------------------------------- */

const onShelf = isNull(prizes.removedAt);
/** On the shelf, and for this learner: for everyone, or only for them. */
const shelfFor = (learnerId: string): SQL => and(onShelf, or(isNull(prizes.onlyForLearnerId), eq(prizes.onlyForLearnerId, learnerId))) as SQL;
const shelfOrder = [asc(prizes.cost), asc(prizes.createdAt), asc(prizes.id)];

/** The family's live prizes, cheapest first; with `learnerId`, only the
 *  ones that learner sees (never another's "only for"). */
export async function listPrizes(db: Db, familyId: string, learnerId?: string): Promise<PrizeRow[]> {
  return forFamily(db, familyId).list(prizes, learnerId ? shelfFor(learnerId) : onShelf, { orderBy: shelfOrder });
}

type PrizeFields = { name: string; icon: string; cost: number; onlyForLearnerId: string | null };

/** Put a prize on the shelf. RewardRefused "full" at PRIZE_SHELF_MAX live
 *  ones, counted under the family's row lock (two adds can't both pass). */
export async function addPrize(db: Db, familyId: string, v: PrizeFields, now = new Date()): Promise<PrizeRow> {
  return db.transaction(async (tx) => {
    await lockFamily(tx, familyId);
    const mine = forFamily(tx, familyId);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(prizes).where(mine.where(prizes, onShelf));
    if (n >= PRIZE_SHELF_MAX) throw new RewardRefused("full", `The shelf holds ${PRIZE_SHELF_MAX} prizes. Take one off first.`);
    return (await mine.insert(prizes, { ...v, createdAt: now, updatedAt: now }))[0];
  });
}

/** Change a prize on the shelf; undefined when the family has no such live prize. */
export async function editPrize(db: Db, familyId: string, id: string, v: PrizeFields, now = new Date()): Promise<PrizeRow | undefined> {
  return (await forFamily(db, familyId).update(prizes, { ...v, updatedAt: now }, and(eq(prizes.id, id), onShelf) as SQL))[0];
}

/** Take a prize off the shelf (its hand-overs keep their snapshot). */
export async function removePrize(db: Db, familyId: string, id: string, now = new Date()): Promise<boolean> {
  return (await forFamily(db, familyId).update(prizes, { removedAt: now, updatedAt: now }, and(eq(prizes.id, id), onShelf) as SQL)).length > 0;
}
