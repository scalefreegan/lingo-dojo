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
 *  day). One statement: the rows it deletes are the rows it sums, so two
 *  folds at once can't add the same rows twice (the second waits on the
 *  first's deleted rows, finds them gone and sums nothing). Returns rows
 *  folded. */
export async function foldUsage(db: Db, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - USAGE_RAW_DAYS * 86_400_000);
  const res = await db.execute(sql`
    with gone as (
      delete from usage_events where at < ${cutoff} returning *
    ), folded as (
      insert into usage_daily (day, family_id, user_id, learner_id, provider, kind, model, calls, input_tokens, output_tokens, cache_tokens, characters, seconds, images, cost_usd)
      select (at at time zone 'UTC')::date, family_id, user_id, learner_id, provider, kind, model, count(*), sum(input_tokens), sum(output_tokens), sum(cache_tokens), sum(characters), sum(seconds), sum(images), sum(cost_usd)
        from gone
        group by 1, 2, 3, 4, 5, 6, 7
      on conflict on constraint usage_daily_key do update set
        calls = usage_daily.calls + excluded.calls,
        input_tokens = usage_daily.input_tokens + excluded.input_tokens,
        output_tokens = usage_daily.output_tokens + excluded.output_tokens,
        cache_tokens = usage_daily.cache_tokens + excluded.cache_tokens,
        characters = usage_daily.characters + excluded.characters,
        seconds = usage_daily.seconds + excluded.seconds,
        images = usage_daily.images + excluded.images,
        cost_usd = usage_daily.cost_usd + excluded.cost_usd
      returning 1
    )
    select (select count(*) from gone)::int as n, (select count(*) from folded)::int as days`);
  return Number((res as unknown as { rows: { n: number }[] }).rows[0]?.n ?? 0);
}

/** One summed row of the owner's report: a time bucket, who, what. `t` is
 *  a local calendar day, YYYY-MM-DD, or an hour of one, YYYY-MM-DDTHH. */
export type UsageRow = {
  t: string;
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

/** What the report reads: local calendar days `from` to `to`, both counted
 *  (`from` null: from the beginning), where local is UTC plus `tz` minutes;
 *  summed per day or per hour. */
export type UsageWindow = { from: string | null; to: string; tz: number; by: "day" | "hour" };

const DAY_MS = 86_400_000;
/** The UTC instant a local calendar day starts. */
const dayStart = (day: string, tz: number) => new Date(Date.parse(`${day}T00:00:00Z`) - tz * 60_000);

/** The window's usage, summed per bucket, who and what. Per-call rows are
 *  bucketed in local time. The folded daily totals (older than
 *  USAGE_RAW_DAYS) were summed by UTC day and are read as those days; they
 *  have no hours, so an hourly read has each at its day's midnight: a
 *  window's sum is the same whichever way it is asked (the page asks by
 *  the hour only for days recent enough to have hours). */
export async function usageIn(db: Db, w: UsageWindow): Promise<UsageRow[]> {
  const start = w.from ? dayStart(w.from, w.tz) : null;
  const end = new Date(dayStart(w.to, w.tz).getTime() + DAY_MS);
  const local = sql`(at at time zone 'UTC') + make_interval(mins => ${w.tz}::int)`;
  const bucket = w.by === "hour" ? sql`to_char(${local}, 'YYYY-MM-DD"T"HH24')` : sql`to_char(${local}, 'YYYY-MM-DD')`;
  const dayBucket = w.by === "hour" ? sql`to_char(day, 'YYYY-MM-DD"T00"')` : sql`to_char(day, 'YYYY-MM-DD')`;
  const daily = sql`union all
        select ${dayBucket} as t, family_id, user_id, learner_id, provider, kind, calls, input_tokens, output_tokens, cache_tokens, characters, seconds, images, cost_usd
          from usage_daily where day <= ${w.to}::date and ${w.from ? sql`day >= ${w.from}::date` : sql`true`}`;
  const res = await db.execute(sql`
    select t, family_id, user_id, learner_id, provider, kind,
           sum(calls)::float8 as calls, sum(input_tokens)::float8 as input_tokens, sum(output_tokens)::float8 as output_tokens,
           sum(cache_tokens)::float8 as cache_tokens, sum(characters)::float8 as characters, sum(seconds)::float8 as seconds,
           sum(images)::float8 as images, sum(cost_usd)::float8 as cost_usd
      from (
        select ${bucket} as t, family_id, user_id, learner_id, provider, kind, 1::bigint as calls,
               input_tokens, output_tokens, cache_tokens, characters, seconds, images, cost_usd
          from usage_events where at < ${end} and ${start ? sql`at >= ${start}` : sql`true`}
        ${daily}
      ) u
     group by 1, 2, 3, 4, 5, 6
     order by 1`);
  const rows = (res as unknown as { rows: Record<string, unknown>[] }).rows;
  return rows.map((r) => ({
    t: String(r.t),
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
