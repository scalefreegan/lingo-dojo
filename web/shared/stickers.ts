// Wire shapes for kids stickers and the grown-up PIN (web/server/stickers.ts,
// web/server/pin.ts; docs/DATA.md §Stickers and the grown-up PIN). Shared by
// the server and the page, like game.ts.

import type { BuildGoal, Prize } from "./rewards.ts";

/** Where a sticker is. The child chooses between `build` and `jar`. */
export type StickerPile = "waiting" | "build" | "jar" | "removed" | "spent";
export type StickerPlace = "build" | "jar";

/** One sticker as the page shows it. `word` null: a plain star (no picture
 *  a kids learner may see existed when it was earned). `picture`: the path
 *  segment of its image (`GET /api/stickers/:id/picture/:picture`), null
 *  when there is none to show now (the star then). `hear`: its word can be
 *  played (`GET /api/game/audio/:phraseId`): the word is a phrase of the
 *  language the page is in. */
export interface Sticker {
  id: string;
  word: string | null;
  lang: string;
  /** Mandarin's stored reading hint, for the page's reader. */
  reading?: string;
  picture: string | null;
  phraseId: string | null;
  hear: boolean;
  pile: StickerPile;
  source: "session" | "game" | "adjust";
  earnedAt: string;
}

/** The piles' counts, each a sum over the ledger. */
export interface StickerPiles {
  waiting: number;
  build: number;
  jar: number;
}

/** Today's earning lessons and the cap. No streak: kids are never shown one. */
export interface StickerToday {
  lessons: number;
  cap: number;
  /** Every earning lesson of today is done: today's stickers are collected. */
  full: boolean;
}

/** GET /api/stickers: the sticker book. An adult learner's is empty (`kids: false`). */
export interface StickerBookReply {
  kids: boolean;
  stickers: Sticker[];
  piles: StickerPiles;
  pin: PinState;
  /** The big build's live goal (ld-j09.3), null until a grown-up sets one up. */
  goal: BuildGoal | null;
  /** The prize shelf as it is for this child, cheapest first. */
  shelf: Prize[];
}

/** A lesson's stickers: POST /api/game/finish's reply, and GET
 *  /api/stickers/session/:conversationId's. `capped`: the lesson earned
 *  nothing because today's stickers are collected. `pending` (a session's
 *  only): the end is still being counted, ask again in a moment. `none`: it
 *  earns nothing (too few lines said; not a kids session). */
export interface LessonStickersReply {
  stickers: Sticker[];
  capped: boolean;
  pending?: boolean;
  none?: boolean;
  replayed?: boolean;
  today: StickerToday;
  /** The piles as they stand (an earned lesson's reply). */
  piles?: StickerPiles;
  /** The big build's goal, when one is set up (an earned lesson's reply). */
  goal?: BuildGoal | null;
}

/** POST /api/game/finish: the game played through. `rounds`: the answers
 *  the page recorded; `submitId`: one per game (a resend replays). */
export interface GameFinishRequest {
  submitId: string;
  rounds: number;
  tz?: number;
}

/** POST /api/stickers/:id/place (the child, once) and the grown-up's move. */
export interface PlaceStickerRequest {
  where: StickerPlace;
}

export interface StickerReply {
  sticker: Sticker;
  piles: StickerPiles;
  goal?: BuildGoal | null;
}

/** Is there a PIN, and how many seconds it stays locked (0: not locked). */
export interface PinState {
  set: boolean;
  lockedFor: number;
}

/** POST /api/stickers/pin: choose or change the PIN, with the account's password. */
export interface SetPinRequest {
  password: string;
  pin: string;
}

/** POST /api/stickers/grownup/add (PIN). */
export interface AddStickersRequest {
  count: number;
  where?: "waiting" | StickerPlace;
  note?: string;
}

/** POST /api/stickers/grownup/:id/remove (PIN). */
export interface RemoveStickerRequest {
  note?: string;
}

/** One row of the ledger, as the grown-up's corner lists it. */
export interface StickerMove {
  id: number;
  word: string | null;
  from: StickerPile | null;
  to: StickerPile;
  reason: "earned" | "added" | "placed" | "moved" | "removed" | "spent" | "built";
  note: string | null;
  at: string;
}

/** GET /api/stickers/grownup (PIN): the recent ledger. */
export interface StickerLedgerReply {
  moves: StickerMove[];
  piles: StickerPiles;
}

/** The request header the PIN travels in. */
export const PIN_HEADER = "X-Grownup-Pin";
