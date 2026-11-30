// The big build and the prize shelf, the pure half (ld-j09.3; docs/DATA.md
// §The big build and the prize shelf): the bodies a grown-up sends, and
// which stickers a hand-over takes. No database, no clock: the routes
// (web/server/rewards.ts) and the queries (scripts/db/rewards.ts) pass the
// rows. The limits, the icon set and the progress maths are shared with the
// page in web/shared/rewards.ts.

import {
  BUILD_KINDS, GOAL_NAME_MAX, GOAL_NOTE_MAX, GOAL_PIECES_MAX, GOAL_PIECES_MIN, PRIZE_COST_MAX, PRIZE_COST_MIN, PRIZE_NAME_MAX, isPrizeIcon,
} from "../web/shared/rewards.ts";
import { isUuid } from "./phrases.mjs";

const isObject = (b) => !!b && typeof b === "object" && !Array.isArray(b);
const chars = (s) => [...s].length;

/** A name: one line, trimmed, 1 to `max` characters. */
function readName(v, max, what) {
  if (typeof v !== "string") return { error: `Give the ${what} a name.` };
  const name = v.replace(/\s+/g, " ").trim();
  if (!name) return { error: `Give the ${what} a name.` };
  if (chars(name) > max) return { error: `Keep the ${what}'s name to ${max} characters.` };
  return { value: name };
}

/** POST /api/stickers/grownup/goal: `{ name, kind, pieces, note? }`. */
export function readGoal(body) {
  if (!isObject(body)) return { error: "the body must be a JSON object" };
  const name = readName(body.name, GOAL_NAME_MAX, "build");
  if (name.error) return name;
  if (!BUILD_KINDS.includes(body.kind)) return { error: "kind is bricks, cars or other" };
  if (!Number.isInteger(body.pieces) || body.pieces < GOAL_PIECES_MIN || body.pieces > GOAL_PIECES_MAX) {
    return { error: `A build takes ${GOAL_PIECES_MIN} to ${GOAL_PIECES_MAX} stickers.` };
  }
  let note = null;
  if (body.note !== undefined && body.note !== null) {
    if (typeof body.note !== "string") return { error: "a note is text" };
    note = body.note.replace(/\s+/g, " ").trim() || null;
    if (note && chars(note) > GOAL_NOTE_MAX) return { error: `Keep the note to ${GOAL_NOTE_MAX} characters.` };
  }
  return { value: { name: name.value, kind: body.kind, pieces: body.pieces, note } };
}

/** POST /api/stickers/grownup/prizes (and …/:id): `{ name, icon, cost, onlyFor? }`.
 *  `onlyFor` is a learner id or null; whether it is the account's kids
 *  learner is the route's to check. */
export function readPrize(body) {
  if (!isObject(body)) return { error: "the body must be a JSON object" };
  const name = readName(body.name, PRIZE_NAME_MAX, "prize");
  if (name.error) return name;
  if (!isPrizeIcon(body.icon)) return { error: "Pick one of the prize pictures." };
  if (!Number.isInteger(body.cost) || body.cost < PRIZE_COST_MIN || body.cost > PRIZE_COST_MAX) {
    return { error: `A prize costs ${PRIZE_COST_MIN} to ${PRIZE_COST_MAX} stickers.` };
  }
  const onlyFor = body.onlyFor ?? null;
  if (onlyFor !== null && !isUuid(onlyFor)) return { error: "onlyFor is a learner's id or null" };
  return { value: { name: name.value, icon: body.icon, cost: body.cost, onlyFor: onlyFor && onlyFor.toLowerCase() } };
}

/** POST /api/stickers/grownup/goal/handover: `{ goalId }`. */
export function readGoalHandOver(body) {
  if (!isObject(body) || !isUuid(body.goalId)) return { error: "goalId is the goal's id" };
  return { value: body.goalId.toLowerCase() };
}

/**
 * The stickers a hand-over takes from a pile: the `count` that have been
 * there longest (`placedAt` oldest first, then the order they were made,
 * `made`), so what a child put on the build first is what a finished build
 * uses up, and anything beyond carries over to the next goal. Null when the
 * pile holds fewer than `count`. `rows`: `{ id, placedAt, made }`.
 */
export function oldestFirst(rows, count) {
  if (!Number.isInteger(count) || count < 1 || rows.length < count) return null;
  const at = (r) => (r.placedAt ? new Date(r.placedAt).getTime() : 0);
  return [...rows].sort((a, b) => at(a) - at(b) || (a.made ?? 0) - (b.made ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, count);
}
