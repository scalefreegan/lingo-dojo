import type { IncomingMessage, ServerResponse } from "node:http";
import { voiceKeys } from "../../scripts/voice.mjs";
import { readProgressTz } from "../../scripts/progress.mjs";
import { foldUsage, usageIn, usageNames, type UsageWindow } from "../../scripts/db/usage.ts";
import { USAGE_FIRST_DAY, type UsageReply, type UsageReportRow } from "../shared/wire.ts";
import type { Ctx } from "./auth.ts";
import { rawDb } from "./db.ts";
import { isUsageOwner } from "./owner.ts";
import { HttpError, methodNotAllowed, sendJson, subPath } from "./sse.ts";

/* GET /api/usage (ld-yep, docs/DATA.md §Usage): the owner's report, mounted
 * `auth: "admin"` and answered only to the owner (LINGO_USAGE_OWNER; every
 * other admin gets the plain 404 an unknown route gets). Per-call rows
 * older than 90 days are folded into daily totals as it reads. ElevenLabs'
 * own account figures come along, read at most every 10 minutes.
 *
 *   ?from=YYYY-MM-DD   the first calendar day counted (none: all time)
 *   &to=YYYY-MM-DD     the last one (none: today)
 *   &tz=<minutes>      the page's UTC offset, local minus UTC, as Progress
 *                      sends it: the days and hours are the owner's own
 *   &by=day|hour       hours for a window of at most HOURLY_MAX_DAYS days
 *
 * The page turns days into weeks and months itself. */

/** The longest window read by the hour (168 buckets). */
export const HOURLY_MAX_DAYS = 7;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
/** A real calendar day, as UTC midnight's ms; null for 2026-02-31. */
function dayMs(day: string): number | null {
  if (!DAY_RE.test(day)) return null;
  const ms = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day ? ms : null;
}

/** The window a request asks for; an HttpError 400 for one it can't have. */
export function readWindow(q: URLSearchParams, now = new Date()): UsageWindow {
  const tz = readProgressTz(q.get("tz"));
  if ("error" in tz) throw new HttpError(400, tz.error);
  const today = new Date(now.getTime() + tz.value * 60_000).toISOString().slice(0, 10);
  const to = q.get("to") || today;
  const from = q.get("from") || null;
  const toMs = dayMs(to);
  const fromMs = from === null ? null : dayMs(from);
  if (toMs === null || (from !== null && fromMs === null)) throw new HttpError(400, "from and to are calendar days, YYYY-MM-DD");
  if (fromMs !== null && fromMs > toMs) throw new HttpError(400, "from is after to");
  // Bounds the buckets a reply can make the page draw.
  if ((from !== null && from < USAGE_FIRST_DAY) || to < USAGE_FIRST_DAY) throw new HttpError(400, `days start at ${USAGE_FIRST_DAY}`);
  const by = q.get("by") ?? "day";
  if (by !== "day" && by !== "hour") throw new HttpError(400, "by is day or hour");
  if (by === "hour" && (fromMs === null || toMs - fromMs >= HOURLY_MAX_DAYS * DAY_MS)) throw new HttpError(400, `hours are for a window of at most ${HOURLY_MAX_DAYS} days`);
  return { from, to, tz: tz.value, by };
}
const ELEVEN_FRESH_MS = 10 * 60_000;
let eleven: { at: number; value: UsageReply["elevenlabs"] } | null = null;

/** Tests: forget ElevenLabs' cached figures. */
export function resetUsageMemory(): void {
  eleven = null;
}

async function elevenFigures(): Promise<UsageReply["elevenlabs"]> {
  const key = voiceKeys().elevenlabs;
  if (!key) return null;
  if (eleven && Date.now() - eleven.at < ELEVEN_FRESH_MS) return eleven.value;
  let value: UsageReply["elevenlabs"];
  try {
    const r = await fetch("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": String(key), Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      // A key limited to speech may not read the account: said plainly.
      value = { error: r.status === 401 || r.status === 403 ? "The ElevenLabs key can't read the account's usage (it needs the User read permission)." : `ElevenLabs answered ${r.status}.` };
    } else {
      const j = (await r.json()) as { character_count?: unknown; character_limit?: unknown; next_character_count_reset_unix?: unknown; tier?: unknown };
      value = {
        used: Number(j.character_count) || 0,
        limit: Number(j.character_limit) || 0,
        resetsAt: typeof j.next_character_count_reset_unix === "number" ? new Date(j.next_character_count_reset_unix * 1000).toISOString() : null,
        tier: typeof j.tier === "string" ? j.tier : "",
      };
    }
  } catch (e) {
    value = { error: `ElevenLabs could not be reached: ${String((e as Error)?.message ?? e).slice(0, 120)}` };
  }
  eleven = { at: Date.now(), value };
  return value;
}

export async function handleUsage(req: IncomingMessage, res: ServerResponse, ctx: Ctx): Promise<void> {
  if (!isUsageOwner(ctx.user)) throw new HttpError(404, "no such route");
  if (subPath(req)) return sendJson(res, 404, { error: "no such route" });
  if (req.method !== "GET") return methodNotAllowed(res, "GET");
  const w = readWindow(new URL(req.url ?? "", "http://x").searchParams);
  await foldUsage(rawDb()).catch((e: unknown) => console.warn("[lingo-dojo] usage: fold failed:", String((e as Error)?.message ?? e).slice(0, 200)));
  const [rows, names, elevenlabs] = await Promise.all([usageIn(rawDb(), w), usageNames(rawDb()), elevenFigures()]);
  sendJson(res, 200, { from: w.from, to: w.to, by: w.by, rows: rows as UsageReportRow[], names, elevenlabs } satisfies UsageReply);
}
