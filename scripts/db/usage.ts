// Paid work, counted (ld-yep, docs/DATA.md §Usage): the rows web/server/usage.ts
// writes, the fold of old rows into daily totals, and the owner's reads.
//
// Erasable TypeScript only: the tests import it as is.

import { sql } from "drizzle-orm";
import type { Db } from "./owned.ts";
import { usageEvents } from "./schema.ts";

/** Per-call rows are kept this long; older ones become daily totals. */
export const USAGE_RAW_DAYS = 90;

export type UsageCall = {
  provider: "claude" | "elevenlabs" | "azure" | "bfl" | "openai";
  kind: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  cacheTokens?: number;
  characters?: number;
  seconds?: number;
  images?: number;
  costUsd?: number;
};

const int = (n: number | undefined) => Math.max(0, Math.round(n ?? 0));
const num = (n: number | undefined) => (Number.isFinite(n) && (n as number) > 0 ? (n as number) : 0);

/** One call's row. */
export async function recordUsage(db: Db, r: UsageCall & { familyId: string | null; userId: string | null; learnerId: string | null }, at?: Date): Promise<void> {
  await db.insert(usageEvents).values({
    ...(at ? { at } : {}),
    familyId: r.familyId,
    userId: r.userId,
    learnerId: r.learnerId,
    provider: r.provider,
    kind: r.kind.slice(0, 40),
    model: (r.model ?? "").slice(0, 80),
    inputTokens: int(r.inputTokens),
    outputTokens: int(r.outputTokens),
    cacheTokens: int(r.cacheTokens),
    characters: int(r.characters),
    seconds: num(r.seconds),
    images: int(r.images),
    costUsd: num(r.costUsd),
  });
}

/** Fold per-call rows older than USAGE_RAW_DAYS into usage_daily (by UTC
 *  day), in one transaction: summed, then deleted. Returns rows folded. */
export async function foldUsage(db: Db, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - USAGE_RAW_DAYS * 86_400_000);
  return db.transaction(async (tx) => {
    await tx.execute(sql`
      insert into usage_daily (day, family_id, user_id, learner_id, provider, kind, model, calls, input_tokens, output_tokens, cache_tokens, characters, seconds, images, cost_usd)
      select (at at time zone 'UTC')::date, family_id, user_id, learner_id, provider, kind, model, count(*), sum(input_tokens), sum(output_tokens), sum(cache_tokens), sum(characters), sum(seconds), sum(images), sum(cost_usd)
        from usage_events where at < ${cutoff}
        group by 1, 2, 3, 4, 5, 6, 7
      on conflict on constraint usage_daily_key do update set
        calls = usage_daily.calls + excluded.calls,
        input_tokens = usage_daily.input_tokens + excluded.input_tokens,
        output_tokens = usage_daily.output_tokens + excluded.output_tokens,
        cache_tokens = usage_daily.cache_tokens + excluded.cache_tokens,
        characters = usage_daily.characters + excluded.characters,
        seconds = usage_daily.seconds + excluded.seconds,
        images = usage_daily.images + excluded.images,
        cost_usd = usage_daily.cost_usd + excluded.cost_usd`);
    const gone = await tx.execute(sql`delete from usage_events where at < ${cutoff}`);
    return (gone as unknown as { rowCount?: number; affectedRows?: number }).rowCount ?? (gone as unknown as { affectedRows?: number }).affectedRows ?? 0;
  });
}

/** One summed row of the owner's report: a day, who, what. */
export type UsageRow = {
  day: string;
  familyId: string | null;
  userId: string | null;
  learnerId: string | null;
  provider: string;
  kind: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheTokens: number;
  characters: number;
  seconds: number;
  images: number;
  costUsd: number;
};

/** Everything since `since` (all time when null), summed per UTC day, who
 *  and what: recent per-call rows and the folded daily totals alike. */
export async function usageSince(db: Db, since: Date | null): Promise<UsageRow[]> {
  const day = since ? since.toISOString().slice(0, 10) : null;
  const res = await db.execute(sql`
    select day::text as day, family_id, user_id, learner_id, provider, kind,
           sum(calls)::float8 as calls, sum(input_tokens)::float8 as input_tokens, sum(output_tokens)::float8 as output_tokens,
           sum(cache_tokens)::float8 as cache_tokens, sum(characters)::float8 as characters, sum(seconds)::float8 as seconds,
           sum(images)::float8 as images, sum(cost_usd)::float8 as cost_usd
      from (
        select (at at time zone 'UTC')::date as day, family_id, user_id, learner_id, provider, kind, 1::bigint as calls,
               input_tokens, output_tokens, cache_tokens, characters, seconds, images, cost_usd
          from usage_events where ${since ? sql`at >= ${since}` : sql`true`}
        union all
        select day, family_id, user_id, learner_id, provider, kind, calls, input_tokens, output_tokens, cache_tokens, characters, seconds, images, cost_usd
          from usage_daily where ${day ? sql`day >= ${day}::date` : sql`true`}
      ) u
     group by 1, 2, 3, 4, 5, 6
     order by 1`);
  const rows = (res as unknown as { rows: Record<string, unknown>[] }).rows;
  return rows.map((r) => ({
    day: String(r.day),
    familyId: (r.family_id as string | null) ?? null,
    userId: (r.user_id as string | null) ?? null,
    learnerId: (r.learner_id as string | null) ?? null,
    provider: String(r.provider),
    kind: String(r.kind),
    calls: Number(r.calls),
    inputTokens: Number(r.input_tokens),
    outputTokens: Number(r.output_tokens),
    cacheTokens: Number(r.cache_tokens),
    characters: Number(r.characters),
    seconds: Number(r.seconds),
    images: Number(r.images),
    costUsd: Number(r.cost_usd),
  }));
}

/** Names for the report: every family, grown-up and learner, live or not
 *  (a removed one's usage still shows under its name). */
export async function usageNames(db: Db): Promise<{ families: Record<string, string>; users: Record<string, string>; learners: Record<string, string> }> {
  const pick = async (q: ReturnType<typeof sql>) => Object.fromEntries(((await db.execute(q)) as unknown as { rows: { id: string; name: string }[] }).rows.map((r) => [r.id, r.name]));
  return {
    families: await pick(sql`select id, name from families`),
    users: await pick(sql`select id, username as name from users`),
    learners: await pick(sql`select id, name from learners`),
  };
}
