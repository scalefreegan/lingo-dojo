// The big build and the prize shelf (ld-j09.3; docs/DATA.md §The big build
// and the prize shelf): the wire shapes, the fixed limits and icon set, and
// the progress maths the server and the page share. Pure: no clock, no
// database. Node strips the types, so the server's pure half
// (scripts/rewards.mjs) and the tests import it as is.
//
// A kids learner places stickers on the big build or in the treat jar
// (ld-j09.2). The build fills toward one goal a grown-up set up (a real toy
// the child gets when it is complete); the jar pays for small treats on the
// family's prize shelf. Handing either over takes the grown-up PIN.

/** What the build is drawn as (web/shared/build.ts). */
export type BuildKind = "bricks" | "cars" | "other";
export const BUILD_KINDS: readonly BuildKind[] = ["bricks", "cars", "other"];

export const GOAL_NAME_MAX = 40;
export const GOAL_PIECES_MIN = 5;
export const GOAL_PIECES_MAX = 500;
export const GOAL_NOTE_MAX = 120;

export const PRIZE_NAME_MAX = 24;
export const PRIZE_COST_MIN = 1;
export const PRIZE_COST_MAX = 999;
/** Live prizes on one account's shelf, at most. */
export const PRIZE_SHELF_MAX = 12;

/**
 * The prize icons, a fixed safe set: a prize stores the id, never an emoji
 * or text a grown-up typed, so the shelf only ever shows these.
 */
export const PRIZE_ICONS = {
  "ice-cream": "🍦",
  film: "🎬",
  moon: "🌙",
  dinner: "🍝",
  pizza: "🍕",
  cookie: "🍪",
  cake: "🧁",
  book: "📚",
  game: "🎲",
  paint: "🎨",
  park: "🛝",
  swim: "🏊",
  bike: "🚲",
  music: "🎵",
  balloon: "🎈",
  gift: "🎁",
  star: "⭐",
  teddy: "🧸",
} as const;
export type PrizeIcon = keyof typeof PRIZE_ICONS;
export const isPrizeIcon = (v: unknown): v is PrizeIcon => typeof v === "string" && Object.prototype.hasOwnProperty.call(PRIZE_ICONS, v);

/** The form's tappable starting points (never seeded as rows: the shelf
 *  starts empty, and a grown-up adds what this family actually does). */
export const PRIZE_SUGGESTIONS: readonly { name: string; icon: PrizeIcon; cost: number }[] = [
  { name: "An ice cream", icon: "ice-cream", cost: 10 },
  { name: "A film night", icon: "film", cost: 20 },
  { name: "Staying up late", icon: "moon", cost: 15 },
  { name: "Choosing dinner", icon: "dinner", cost: 12 },
];

/* ---------------------------------- progress --------------------------------- */

/** How far the build is toward its goal: `have` is the stickers on it that
 *  count (never more than the goal), `extra` the ones beyond it (they carry
 *  over to the next goal), `left` how many more it needs. */
export function goalProgress(onBuild: number, pieces: number): { have: number; left: number; extra: number; complete: boolean; share: number } {
  const n = Math.max(0, Math.floor(onBuild));
  const p = Math.max(1, Math.floor(pieces));
  const have = Math.min(n, p);
  return { have, left: p - have, extra: Math.max(0, n - p), complete: n >= p, share: have / p };
}

/** How close the treat jar is to a prize: `left` more stickers, `share` of
 *  the bar filled (0..1), `afford` when the jar holds the cost. */
export function prizeProgress(inJar: number, cost: number): { left: number; share: number; afford: boolean } {
  const n = Math.max(0, Math.floor(inJar));
  const c = Math.max(1, Math.floor(cost));
  return { left: Math.max(0, c - n), share: Math.min(1, n / c), afford: n >= c };
}

/**
 * A number a grown-up typed (the goal's pieces, a prize's cost), kept as
 * the text typed: `{ value }` when it is a whole number in min..max, else
 * `{ error }` in plain words. The forms ask on save, never per keystroke
 * (clamping each keystroke turns 30 into 50 on its way).
 */
export function readWhole(text: string, min: number, max: number): { value: number; error?: undefined } | { error: string; value?: undefined } {
  const t = String(text ?? "").trim();
  const n = /^[0-9]{1,6}$/.test(t) ? Number(t) : NaN;
  if (!(n >= min && n <= max)) return { error: `Type a whole number from ${min} to ${max}.` };
  return { value: n };
}

/* ------------------------------------ wire ----------------------------------- */

/** The build goal as the child sees it (no grown-up note). `have`: stickers
 *  on the build counting toward it (at most `pieces`). */
export interface BuildGoal {
  id: string;
  name: string;
  kind: BuildKind;
  pieces: number;
  have: number;
  complete: boolean;
}

/** The build goal as the grown-up corner sees it. */
export interface GrownUpGoal extends BuildGoal {
  note: string | null;
  /** Stickers on the build beyond the goal: they carry over to the next one. */
  extra: number;
}

/** A prize as the child sees it: on the shelf for them. */
export interface Prize {
  id: string;
  name: string;
  icon: PrizeIcon;
  cost: number;
}

/** A prize as the grown-up corner sees it: the family's whole shelf. */
export interface GrownUpPrize extends Prize {
  /** Shown only to this learner of the account (null: to every kids learner). */
  onlyFor: string | null;
}

/** One hand-over: what was handed over (a snapshot) and when. */
export interface HandOver {
  id: string;
  kind: "prize" | "build";
  name: string;
  /** A prize's icon id, or the build's kind. */
  icon: string;
  cost: number;
  at: string;
}

/** POST /api/stickers/grownup/goal (PIN): set up the goal, or change the live one. */
export interface GoalRequest {
  name: string;
  kind: BuildKind;
  pieces: number;
  note?: string | null;
}

/** POST /api/stickers/grownup/prizes and …/prizes/:id (PIN). */
export interface PrizeRequest {
  name: string;
  icon: PrizeIcon;
  cost: number;
  onlyFor?: string | null;
}

/** POST /api/stickers/grownup/goal/remove (PIN). */
export interface GoalIdRequest {
  goalId: string;
}

/** POST /api/stickers/grownup/goal/handover (PIN): the goal the page showed,
 *  with its pieces as shown (changed since: 409 `reward_changed`). */
export interface GoalHandOverRequest {
  goalId: string;
  pieces: number;
}

/** POST /api/stickers/grownup/prizes/:id/handover (PIN): the price as shown
 *  (changed since: 409 `reward_changed`) and the hand-over's own id, made
 *  once per tap (a resend with it replays the first reply, `replayed`). */
export interface PrizeHandOverRequest {
  cost: number;
  submitId: string;
}

/** A hand-over's reply: what was handed over, and the piles after it. */
export interface HandOverReply {
  handOver: HandOver;
  piles: { waiting: number; build: number; jar: number };
  /** The build after it (a build hand-over: none until a grown-up sets the next). */
  goal: BuildGoal | null;
  /** A resend of a prize's hand-over: nothing was spent again. */
  replayed?: boolean;
}

/** GET /api/stickers/grownup/rewards (PIN): the corner's goal, the family's
 *  shelf, the account's live kids learners (for "only for"), the learner
 *  whose book this is, and their hand-overs. A prize only for a learner
 *  no longer in `learners` (archived) is shown as for a learner who was
 *  removed, and can be saved as it is. */
export interface GrownUpRewardsReply {
  goal: GrownUpGoal | null;
  prizes: GrownUpPrize[];
  learners: { id: string; name: string }[];
  learnerId: string;
  /** The treat jar as this reply read it: what the corner checks a hand-over against. */
  jar: number;
  handOvers: HandOver[];
}
