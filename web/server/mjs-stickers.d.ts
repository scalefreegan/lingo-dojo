// Declarations for scripts/stickers.mjs (kids stickers' pure half), in a
// file of its own like mjs-practice.d.ts. It must sort before mjs.d.ts (its
// catch-all `*.mjs`), which "mjs-stickers" does.

declare module "*/scripts/stickers.mjs" {
  type Pile = "waiting" | "build" | "jar" | "removed" | "spent";
  type Place = "build" | "jar";
  type Read<T> = { value: T; error?: undefined } | { value?: undefined; error: string };

  export const SESSION_STICKERS: number;
  export const GAME_STICKERS: number;
  export const DAILY_EARNING_LESSONS: number;
  export const MIN_SESSION_TURNS: number;
  export const GAME_ROUNDS_MAX: number;
  export const GAME_ROUNDS_MIN: number;
  export const GAME_FINISH_WINDOW_MS: number;
  export const PILES: readonly Pile[];
  export const PLACES: readonly Place[];
  export const NOTE_MAX: number;
  export const ADD_MAX: number;
  export const PIN_RE: RegExp;
  export const SUBMIT_ID_RE: RegExp;

  export function learnerDay(now: Date | string | number, utcOffsetMinutes?: number): string;
  export function serverOffset(now: Date | string | number): number;
  export function lessonEarns(kind: "session" | "game", earnedToday: number): { earn: number; capped: boolean };
  export function sessionCounts(learnerLines: (string | null | undefined)[]): boolean;
  export function roundsNeeded(claimed: unknown): number;
  export function creditable<R extends { id: number; reviewedAt: Date | string; rating: number; phraseId: string }>(
    reviews: R[],
    opts: { watermark?: number; maxAbove?: number; now: Date | string | number },
  ): { credited: R[]; through: number };
  export function gameWords(credited: { rating: number; phraseId: string }[]): string[];
  export function chooseStickerWords<B extends { phraseId: string }>(opts: { bank: B[]; lessonWords?: string[]; inBook?: Map<string, number>; count: number; seed?: string }): B[];
  export function pileCounts(moves: { fromPile: Pile | null; toPile: Pile }[]): Record<Pile, number>;
  export function readNote(v: unknown): Read<string | null>;
  export function readPlace(body: unknown): Read<Place>;
  export function readFinish(body: unknown): Read<{ submitId: string; rounds: number; utcOffsetMinutes: number }>;
  export function readAdd(body: unknown): Read<{ count: number; where: "waiting" | Place; note: string | null }>;
  export function readRemove(body: unknown): Read<{ note: string | null }>;
}
