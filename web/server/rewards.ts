import type { IncomingMessage, ServerResponse } from "node:http";
import { listLearners } from "../../scripts/db/accounts.ts";
import {
  RewardRefused, addPrize, editPrize, handOverGoal, handOverPrize, handOversOf, listPrizes, liveGoal, removeGoal, removePrize, setGoal, type GoalRow, type PrizeRow, type RedemptionRow,
} from "../../scripts/db/rewards.ts";
import { movesOf } from "../../scripts/db/stickers.ts";
import { isUuid } from "../../scripts/phrases.mjs";
import { readGoal, readGoalHandOver, readGoalId, readPrize, readPrizeHandOver } from "../../scripts/rewards.mjs";
import { pileCounts } from "../../scripts/stickers.mjs";
import {
  goalProgress, isPrizeIcon, type BuildGoal, type GrownUpGoal, type GrownUpPrize, type GrownUpRewardsReply, type HandOver, type HandOverReply, type Prize, type PrizeIcon,
} from "../shared/rewards.ts";
import type { StickerPiles } from "../shared/stickers.ts";
import type { ErrorCode } from "../shared/wire.ts";
import type { LearnerCtx } from "./auth.ts";
import { rawDb } from "./db.ts";
import { HttpError, methodNotAllowed, readJsonBody, sendJson } from "./sse.ts";

// The big build and the prize shelf (ld-j09.3; docs/DATA.md §The big build
// and the prize shelf), on top of the stickers (stickers.ts). A kids
// learner's big build fills toward one goal a grown-up set up (a real toy:
// a set of bricks, some toy cars); the treat jar pays for the family's
// prize shelf. The child sees both in the sticker book and after a lesson
// (the book's reply carries `goal` and `shelf`); everything a grown-up
// does is behind the PIN, mounted under /api/stickers/grownup/ by
// stickers.ts, which has already checked it (requirePin) on this request:
//
//   GET  …/grownup/rewards                 the goal (with its note), the family's shelf, the account's kids learners, the hand-overs
//   POST …/grownup/goal                    {name, kind, pieces, note?}: set up the goal, or change the live one
//   POST …/grownup/goal/remove             {goalId}: take the live goal away (its stickers stay on the build)
//   POST …/grownup/goal/handover           {goalId, pieces}: the finished build handed over (409 not finished)
//   POST …/grownup/prizes                  {name, icon, cost, onlyFor?}: 201; 409 when the shelf holds 12
//   POST …/grownup/prizes/:id              the same body: change it
//   POST …/grownup/prizes/:id/remove       take it off the shelf
//   POST …/grownup/prizes/:id/handover     {cost, submitId}: pay it from the treat jar (409 not enough)
//
// A hand-over names what the screen showed (a goal's pieces, a prize's
// cost): changed since is a 409 `reward_changed`, decided under the lock,
// so a grown-up never pays a price they didn't see. A resend replays the
// first reply (`replayed`) and spends nothing: a prize's hand-over by its own
// submit id, a goal's by the goal (handed over once).
//
// The shelf is the account's (forUser), one for the family; a prize "only
// for" a learner is left out of every other learner's shelf, and another
// account's prize id is the same 404 as none. Hand-overs are immediate (no
// pending state, as in Arcade): the PIN is the grown-up saying yes.
// Sentences are fixed; nothing a grown-up typed reaches a log line.

const NOT_ENOUGH: ErrorCode = "not_enough";
const CHANGED: ErrorCode = "reward_changed";

/* ---------------------------------- shapes ---------------------------------- */

export async function pilesOf(learnerId: string): Promise<StickerPiles> {
  const c = pileCounts(await movesOf(rawDb(), learnerId));
  return { waiting: c.waiting, build: c.build, jar: c.jar };
}

function childGoal(g: GoalRow, onBuild: number): BuildGoal {
  const p = goalProgress(onBuild, g.pieces);
  return { id: g.id, name: g.name, kind: g.kind, pieces: g.pieces, have: p.have, complete: p.complete };
}

function grownGoal(g: GoalRow, onBuild: number): GrownUpGoal {
  return { ...childGoal(g, onBuild), note: g.note, extra: goalProgress(onBuild, g.pieces).extra };
}

const icon = (v: string): PrizeIcon => (isPrizeIcon(v) ? v : "gift");
const childPrize = (p: PrizeRow): Prize => ({ id: p.id, name: p.name, icon: icon(p.icon), cost: p.cost });
const handOver = (r: RedemptionRow): HandOver => ({ id: r.id, kind: r.kind, name: r.name, icon: r.icon, cost: r.cost, at: r.createdAt.toISOString() });

/** What the child sees: the live goal (with how far the build is) and the
 *  shelf as it is for them. */
export async function childRewards(ctx: LearnerCtx, piles?: StickerPiles): Promise<{ goal: BuildGoal | null; shelf: Prize[] }> {
  const [g, shelf, p] = await Promise.all([liveGoal(rawDb(), ctx.learner.id), listPrizes(rawDb(), ctx.family.id, ctx.learner.id), piles ?? pilesOf(ctx.learner.id)]);
  return { goal: g ? childGoal(g, p.build) : null, shelf: shelf.map(childPrize) };
}

/** The live goal as the child sees it, or null. */
export async function childGoalOf(ctx: LearnerCtx, piles: StickerPiles): Promise<BuildGoal | null> {
  const g = await liveGoal(rawDb(), ctx.learner.id);
  return g ? childGoal(g, piles.build) : null;
}

/* ---------------------------------- routes ---------------------------------- */

const refused = (e: unknown): never => {
  if (e instanceof RewardRefused) {
    if (e.why === "gone") throw new HttpError(404, e.message);
    if (e.why === "short") throw new HttpError(409, e.message, NOT_ENOUGH);
    if (e.why === "stale") throw new HttpError(409, e.message, CHANGED);
    throw new HttpError(409, e.message);
  }
  throw e;
};

/** The account's kids learners, live ones: who a prize can be "only for". */
async function kidsLearners(ctx: LearnerCtx) {
  return (await listLearners(rawDb(), ctx.family.id)).filter((l) => l.mode === "kids");
}

/**
 * A prize's fields from the body. `onlyFor` must be one of the account's
 * live kids learners, or the one the prize already has (`kept`): a prize
 * only for a learner archived since still saves as it is (shown as for a
 * learner who was removed) rather than failing every edit.
 */
async function prizeFields(ctx: LearnerCtx, body: unknown, kept: string | null = null) {
  const r = readPrize(body);
  if (r.error !== undefined) throw new HttpError(400, r.error);
  const { onlyFor, ...rest } = r.value;
  if (onlyFor && onlyFor !== kept && !(await kidsLearners(ctx)).some((l) => l.id === onlyFor)) throw new HttpError(400, "A prize can be only for one of this account's kids learners.");
  return { ...rest, onlyForLearnerId: onlyFor };
}

const grownPrize = (p: PrizeRow): GrownUpPrize => ({ ...childPrize(p), onlyFor: p.onlyForLearnerId });

async function rewardsReply(ctx: LearnerCtx): Promise<GrownUpRewardsReply> {
  const [g, shelf, kids, done, piles] = await Promise.all([
    liveGoal(rawDb(), ctx.learner.id),
    listPrizes(rawDb(), ctx.family.id),
    kidsLearners(ctx),
    handOversOf(rawDb(), ctx.learner.id),
    pilesOf(ctx.learner.id),
  ]);
  return {
    goal: g ? grownGoal(g, piles.build) : null,
    prizes: shelf.map(grownPrize),
    learners: kids.map((l) => ({ id: l.id, name: l.name })),
    learnerId: ctx.learner.id,
    jar: piles.jar,
    handOvers: done.map(handOver),
  };
}

async function handOverReply(ctx: LearnerCtx, r: RedemptionRow, replayed = false): Promise<HandOverReply> {
  const piles = await pilesOf(ctx.learner.id);
  return { handOver: handOver(r), piles, goal: await childGoalOf(ctx, piles), ...(replayed ? { replayed: true } : {}) };
}

const prizeId = (raw: string | undefined): string => {
  if (!isUuid(raw)) throw new HttpError(404, "That prize isn't on the shelf.");
  return raw.toLowerCase();
};

const notAllowed = (res: ServerResponse, allow: string): true => {
  methodNotAllowed(res, allow);
  return true;
};

/**
 * /api/stickers/grownup/{rewards,goal,prizes}…: true when the path was one
 * of these (and answered), false to leave it to the sticker routes. The
 * caller (stickers.ts grownup) has checked the PIN on this request and that
 * the learner is a kids learner.
 */
export async function handleRewards(req: IncomingMessage, res: ServerResponse, ctx: LearnerCtx, rest: string[]): Promise<boolean> {
  const [what, a, b] = rest;
  const learnerId = ctx.learner.id;
  if (what === "rewards" && a === undefined) {
    if (req.method !== "GET") return notAllowed(res, "GET");
    sendJson(res, 200, await rewardsReply(ctx));
    return true;
  }
  if (what === "goal") {
    if (req.method !== "POST") return notAllowed(res, "POST");
    if (a === undefined) {
      const r = readGoal(await readJsonBody(req));
      if (r.error !== undefined) throw new HttpError(400, r.error);
      const g = await setGoal(rawDb(), learnerId, r.value);
      sendJson(res, 200, { goal: grownGoal(g, (await pilesOf(learnerId)).build) });
      return true;
    }
    if (a === "remove" && b === undefined) {
      const r = readGoalId(await readJsonBody(req));
      if (r.error !== undefined) throw new HttpError(400, r.error);
      if (!(await removeGoal(rawDb(), learnerId, r.value))) throw new HttpError(404, "That build isn't the one being built now.");
      sendJson(res, 200, { goal: null });
      return true;
    }
    if (a === "handover" && b === undefined) {
      const r = readGoalHandOver(await readJsonBody(req));
      if (r.error !== undefined) throw new HttpError(400, r.error);
      const done = await handOverGoal(rawDb(), learnerId, r.value.goalId, { pieces: r.value.pieces }).catch(refused);
      sendJson(res, 200, await handOverReply(ctx, done.redemption, done.replayed));
      return true;
    }
    sendJson(res, 404, { error: "no such route" });
    return true;
  }
  if (what === "prizes") {
    if (req.method !== "POST") return notAllowed(res, "POST");
    if (a === undefined) {
      const v = await prizeFields(ctx, await readJsonBody(req));
      const p = await addPrize(rawDb(), ctx.family.id, v).catch(refused);
      sendJson(res, 201, { prize: grownPrize(p) });
      return true;
    }
    const id = prizeId(a);
    if (b === undefined) {
      const had = (await listPrizes(rawDb(), ctx.family.id)).find((p) => p.id === id);
      if (!had) throw new HttpError(404, "That prize isn't on the shelf.");
      const v = await prizeFields(ctx, await readJsonBody(req), had.onlyForLearnerId);
      const p = await editPrize(rawDb(), ctx.family.id, id, v);
      if (!p) throw new HttpError(404, "That prize isn't on the shelf.");
      sendJson(res, 200, { prize: grownPrize(p) });
      return true;
    }
    if (b === "remove" && rest.length === 3) {
      if (!(await removePrize(rawDb(), ctx.family.id, id))) throw new HttpError(404, "That prize isn't on the shelf.");
      sendJson(res, 200, { ok: true });
      return true;
    }
    if (b === "handover" && rest.length === 3) {
      const r = readPrizeHandOver(await readJsonBody(req));
      if (r.error !== undefined) throw new HttpError(400, r.error);
      const done = await handOverPrize(rawDb(), { familyId: ctx.family.id, learnerId }, id, r.value).catch(refused);
      sendJson(res, 200, await handOverReply(ctx, done.redemption, done.replayed));
      return true;
    }
    sendJson(res, 404, { error: "no such route" });
    return true;
  }
  return false;
}
