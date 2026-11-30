// Declarations for scripts/progress.mjs (the Progress page's pure half,
// ld-j09.1), in a file of its own like mjs-practice.d.ts. It must sort
// before mjs.d.ts (its catch-all `*.mjs`), which "mjs-progress" does.

declare module "*/scripts/progress.mjs" {
  type Belt = import("../shared/wire.ts").Belt;
  type WordCounts = import("../shared/wire.ts").WordCounts;
  type ProgressDay = import("../shared/wire.ts").ProgressDay;
  type Streak = import("../shared/wire.ts").Streak;
  type DayCounts = { sessions: number; answers: number };

  export const BELTS: readonly Belt[];
  export function beltFor(known: number): { belt: Belt; next: Belt | null; toNext: number };
  export const KNOWN_BANDS: readonly string[];
  export function wordCounts(items: readonly { pending: boolean; suspended: boolean; mastery: string }[]): WordCounts;
  export const PRACTICE_MODES: readonly ("flashcard" | "cloze" | "listening" | "speak" | "picture")[];
  export const ACTIVE_ANSWERS: number;
  export const STRIP_WEEKS: number;
  export function readProgressTz(v: unknown): { value: number } | { error: string };
  export function dayShiftMs(utcOffsetMinutes?: number): number;
  export function dayIndex(t: Date | string | number, utcOffsetMinutes?: number): number;
  export function dateOfDay(day: number): string;
  export function weekdayOf(day: number): number;
  export function isActiveDay(d: DayCounts | null | undefined): boolean;
  export function addTo(days: Map<number, DayCounts>, day: number, key: keyof DayCounts, n?: number): Map<number, DayCounts>;
  export function mergeDays(maps: Iterable<Map<number, DayCounts>>): Map<number, DayCounts>;
  export function streaks(days: Map<number, DayCounts>, today: number): Streak;
  export function lastActive(days: Map<number, DayCounts>): string | null;
  export function strip(days: Map<number, DayCounts>, today: number, weeks?: number): ProgressDay[];
  export function summarize<T extends { words: WordCounts; sessions: { startedAt: Date | string; endedAt: Date | string | null }[]; answerDays: { day: number; count: number }[] }>(
    langs: readonly T[],
    today: number,
    utcOffsetMinutes?: number,
  ): {
    languages: (Omit<T, "sessions" | "answerDays"> & {
      words: WordCounts;
      belt: Belt;
      next: Belt | null;
      toNext: number;
      sessions: number;
      minutes: number;
      answers: number;
      lastActive: string | null;
    })[];
    streak: Streak;
    totals: { known: number; sessions: number; minutes: number; answers: number };
    days: Map<number, DayCounts>;
  };
}
