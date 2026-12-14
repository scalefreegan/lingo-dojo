import type { IncomingMessage, ServerResponse } from "node:http";
import { voiceKeys } from "../../scripts/voice.mjs";
import { foldUsage, usageNames, usageSince } from "../../scripts/db/usage.ts";
import type { UsageRange, UsageReply, UsageReportRow } from "../shared/wire.ts";
import type { Ctx } from "./auth.ts";
import { rawDb } from "./db.ts";
import { isUsageOwner } from "./owner.ts";
import { HttpError, methodNotAllowed, sendJson, subPath } from "./sse.ts";

/* GET /api/usage (ld-yep, docs/DATA.md §Usage): the owner's report, mounted
 * `auth: "admin"` and answered only to the owner (LINGO_USAGE_OWNER; every
 * other admin gets the plain 404 an unknown route gets). Per-call rows
 * older than 90 days are folded into daily totals as it reads. ElevenLabs'
 * own account figures come along, read at most every 10 minutes. */

const RANGES: UsageRange[] = ["month", "7", "30", "90", "all"];
const ELEVEN_FRESH_MS = 10 * 60_000;
let eleven: { at: number; value: UsageReply["elevenlabs"] } | null = null;

/** Tests: forget ElevenLabs' cached figures. */
export function resetUsageMemory(): void {
  eleven = null;
}

/** The first moment counted for a range (UTC), null for all time. */
export function rangeStart(range: UsageRange, now = new Date()): Date | null {
  if (range === "all") return null;
  if (range === "month") return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return new Date(d.getTime() - (Number(range) - 1) * 86_400_000);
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
  const asked = new URL(req.url ?? "", "http://x").searchParams.get("range") ?? "month";
  const range = (RANGES as string[]).includes(asked) ? (asked as UsageRange) : "month";
  const since = rangeStart(range);
  await foldUsage(rawDb()).catch((e: unknown) => console.warn("[lingo-dojo] usage: fold failed:", String((e as Error)?.message ?? e).slice(0, 200)));
  const [rows, names, elevenlabs] = await Promise.all([usageSince(rawDb(), since), usageNames(rawDb()), elevenFigures()]);
  sendJson(res, 200, { range, since: since ? since.toISOString().slice(0, 10) : null, rows: rows as UsageReportRow[], names, elevenlabs } satisfies UsageReply);
}
