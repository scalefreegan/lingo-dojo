// Kids stickers' calls (web/server/stickers.ts; docs/DATA.md §Stickers and
// the grown-up PIN), through the same req() as everything else: the page's
// learner and language headers, the 401 and the stale-learner 409. A
// sticker's picture is fetched with those headers too (an <img src> can't
// send them) and shown from a blob URL; the route answers immutable, keyed
// by the picture's ref in the URL.
//
// The grown-up PIN is sent on each grown-up call (X-Grownup-Pin) and kept
// only in the grown-up corner's own state while it is open: never stored.

import { json, req, reqBlob } from "./api";
import { utcOffset } from "./practiceApi";
import {
  PIN_HEADER,
  type AddStickersRequest, type GameFinishRequest, type LessonStickersReply, type PinState, type PlaceStickerRequest, type RemoveStickerRequest, type SetPinRequest, type Sticker,
  type StickerBookReply, type StickerLedgerReply, type StickerPiles, type StickerPlace, type StickerReply,
} from "../shared/stickers";

import type { GoalHandOverRequest, GoalIdRequest, PrizeHandOverRequest, GoalRequest, GrownUpGoal, GrownUpPrize, GrownUpRewardsReply, HandOverReply, PrizeRequest } from "../shared/rewards";

export type { LessonStickersReply, PinState, Sticker, StickerBookReply, StickerLedgerReply, StickerPiles, StickerPlace };
export type { BuildGoal, GoalRequest, GrownUpGoal, GrownUpPrize, GrownUpRewardsReply, HandOver, HandOverReply, Prize, PrizeRequest } from "../shared/rewards";

/** GET /api/stickers: the book. */
export const stickerBook = (signal?: AbortSignal) => req<StickerBookReply>("/api/stickers", { signal });

/** GET /api/stickers/session/:id: a session's stickers ({pending} while counted). */
export const sessionStickers = (conversationId: string, signal?: AbortSignal) =>
  req<LessonStickersReply>(`/api/stickers/session/${encodeURIComponent(conversationId)}?tz=${utcOffset()}`, { signal });

/** POST /api/game/finish: the game played through (one submit id per game). */
export const finishGame = (submitId: string, rounds: number) =>
  req<LessonStickersReply>("/api/game/finish", json({ submitId, rounds, tz: utcOffset() } satisfies GameFinishRequest));

/** POST /api/stickers/:id/place: the child's choice, once. */
export const placeSticker = (id: string, where: StickerPlace) => req<StickerReply>(`/api/stickers/${encodeURIComponent(id)}/place`, json({ where } satisfies PlaceStickerRequest));

/** GET /api/stickers/:id/picture/:ref: a sticker's picture. */
export async function stickerPicture(id: string, ref: string, signal?: AbortSignal): Promise<Blob> {
  return (await reqBlob(`/api/stickers/${encodeURIComponent(id)}/picture/${encodeURIComponent(ref)}`, { signal })).blob;
}

/* ------------------------------- the grown-up ------------------------------- */

const withPin = (pin: string, init: RequestInit = {}): RequestInit => ({ ...init, headers: { ...(init.headers as Record<string, string>), [PIN_HEADER]: pin } });

export const pinState = () => req<PinState>("/api/stickers/pin");
export const setPin = (body: SetPinRequest) => req<PinState>("/api/stickers/pin", json(body));
export const checkPin = (pin: string) => req<{ ok: true }>("/api/stickers/grownup/check", withPin(pin, json({})));
export const stickerLedger = (pin: string) => req<StickerLedgerReply>("/api/stickers/grownup", withPin(pin));
export const addStickers = (pin: string, body: AddStickersRequest) => req<{ stickers: Sticker[]; piles: StickerPiles }>("/api/stickers/grownup/add", withPin(pin, json(body)));
export const moveSticker = (pin: string, id: string, where: StickerPlace) =>
  req<StickerReply>(`/api/stickers/grownup/${encodeURIComponent(id)}/move`, withPin(pin, json({ where } satisfies PlaceStickerRequest)));
export const removeSticker = (pin: string, id: string, note: string) =>
  req<{ piles: StickerPiles }>(`/api/stickers/grownup/${encodeURIComponent(id)}/remove`, withPin(pin, json((note ? { note } : {}) satisfies RemoveStickerRequest)));

/* ----------------------- the big build and the prize shelf ----------------------- */
// web/server/rewards.ts (ld-j09.3). Each is a grown-up's call with the PIN;
// what the child sees (the goal, the shelf) comes with the book.

export const grownUpRewards = (pin: string) => req<GrownUpRewardsReply>("/api/stickers/grownup/rewards", withPin(pin));
export const setGoal = (pin: string, body: GoalRequest) => req<{ goal: GrownUpGoal }>("/api/stickers/grownup/goal", withPin(pin, json(body)));
export const removeGoal = (pin: string, goalId: string) => req<{ goal: null }>("/api/stickers/grownup/goal/remove", withPin(pin, json({ goalId } satisfies GoalIdRequest)));
export const handOverGoal = (pin: string, goalId: string, pieces: number) => req<HandOverReply>("/api/stickers/grownup/goal/handover", withPin(pin, json({ goalId, pieces } satisfies GoalHandOverRequest)));
export const addPrize = (pin: string, body: PrizeRequest) => req<{ prize: GrownUpPrize }>("/api/stickers/grownup/prizes", withPin(pin, json(body)));
export const editPrize = (pin: string, id: string, body: PrizeRequest) => req<{ prize: GrownUpPrize }>(`/api/stickers/grownup/prizes/${encodeURIComponent(id)}`, withPin(pin, json(body)));
export const removePrize = (pin: string, id: string) => req<{ ok: true }>(`/api/stickers/grownup/prizes/${encodeURIComponent(id)}/remove`, withPin(pin, json({})));
export const handOverPrize = (pin: string, id: string, body: PrizeHandOverRequest) => req<HandOverReply>(`/api/stickers/grownup/prizes/${encodeURIComponent(id)}/handover`, withPin(pin, json(body)));
