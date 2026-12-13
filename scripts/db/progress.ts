// The Progress page's reads (docs/DATA.md §Progress and belts; ld-j09.1).
// No table of its own and no migration: every number is counted from rows
// the rest of the app writes (the phrase bank, conversations, reviews), and
// the rules that turn them into belts and streaks are scripts/progress.mjs.
//
// One language profile at a time, through its own scope
// (forLanguageProfile), so another learner's rows can't be counted; the
// household (every live learner of the account, kids too) is found through
// the user's scope (scripts/db/accounts.ts listLearners and
// languagesByLearner, both forUser) and then read language by language the
// same way. Numbers only leave here: no phrase text, no transcript.
//
// Erasable TypeScript only, like schema.ts: node --test imports it as is.

import { and, inArray, isNotNull, sql } from "drizzle-orm";
import { PRACTICE_MODES, dayShiftMs, wordCounts } from "../../scripts/progress.mjs";
import { languagesByLearner, listLearners, type LanguageProfile, type Learner } from "./accounts.ts";
import { forLanguageProfile, type Db, type LanguageProfileRef } from "./owned.ts";
import { recallBank } from "./phrases.ts";
import { conversations, reviews, turns } from "./schema.ts";

/** What one language did: its words, its finished sessions and its practice
 *  answers by the learner's day (scripts/progress.mjs summarize's input). */
export interface LanguageActivity {
  words: { all: number; known: number; learning: number };
  /** Ended conversations the learner spoke in (recap not 'skipped'). */
  sessions: { startedAt: Date; endedAt: Date }[];
  /** Practice answers per learner day (dayIndex), the days with any. */
  answerDays: { day: number; count: number }[];
}

/**
 * One language's activity. `utcOffsetMinutes` is the learner's clock (the
 * page's `tz`): the answers are counted per day in the database, floored by
 * the same shift dayIndex uses (its 4 a.m. rollover), so a bank with years
 * of reviews comes back as one row per day, not one per answer.
 */
export async function languageActivity(db: Db, profile: LanguageProfileRef, utcOffsetMinutes: number): Promise<LanguageActivity> {
  const mine = forLanguageProfile(db, profile);
  // The phrase bank's own read and metrics (scripts/db/phrases.ts), so a
  // word known here is a band the bank shows, by fsrs.mjs's rule alone.
  const words = wordCounts(await recallBank(db, profile));
  const sessions = await db
    .select({ startedAt: conversations.startedAt, endedAt: conversations.endedAt })
    .from(conversations)
    // A session is one the learner said something in (extraction.mjs's
    // learnerSpoke, read from the turns): the recap's 'skipped' says the
    // same, but only once the recap has run, and a server restarted between
    // End and the recap leaves a silent session at 'none' for good.
    .where(mine.where(conversations, and(
      isNotNull(conversations.endedAt),
      sql`exists (select 1 from ${turns} where ${turns.conversationId} = ${conversations.id} and ${turns.role} = 'learner' and btrim(coalesce(${turns.text}, '')) <> '')`,
    )));
  const shift = dayShiftMs(utcOffsetMinutes);
  const day = sql<number>`floor((extract(epoch from ${reviews.reviewedAt}) * 1000 + ${shift}::numeric) / 86400000)::int`;
  const answerDays = await db
    .select({ day, count: sql<number>`count(*)::int` })
    .from(reviews)
    .where(mine.where(reviews, inArray(reviews.mode, [...PRACTICE_MODES] as (typeof reviews.mode._.data)[])))
    // By position: the expression's shift is a bound parameter, and Postgres
    // would not see two parameters of one value as the same expression.
    .groupBy(sql`1`);
  return {
    words,
    sessions: sessions.map((s) => ({ startedAt: s.startedAt, endedAt: s.endedAt! })),
    answerDays: answerDays.map((a) => ({ day: Number(a.day), count: Number(a.count) })),
  };
}

/** Every live learner of the account with its live languages, in the
 *  picker's order: who the household table lists. */
export async function household(db: Db, familyId: string): Promise<{ learner: Learner; languages: LanguageProfile[] }[]> {
  const [learners, languages] = await Promise.all([listLearners(db, familyId), languagesByLearner(db, familyId)]);
  return learners.map((learner) => ({ learner, languages: languages.get(learner.id) ?? [] }));
}
