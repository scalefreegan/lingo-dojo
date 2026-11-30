// The Progress page's call (web/server/progress.ts), through api.ts's req()
// like practiceApi.ts, so the learner headers, the 401 and the
// stale-learner 409 behave as everywhere.

import { req } from "./api";
import { utcOffset } from "./practiceApi";
import type { ProgressReply } from "./types";

/** GET /api/progress: belts, streak, the 12-week strip and the household,
 *  with days counted on this browser's clock (and its 4 a.m. rollover). */
export function getProgress(signal?: AbortSignal): Promise<ProgressReply> {
  return req<ProgressReply>(`/api/progress?${new URLSearchParams({ tz: String(utcOffset()) })}`, { signal });
}
