import type { IncomingMessage, ServerResponse } from "node:http";
import type { LanguageProfile } from "../../scripts/db/accounts.ts";
import { household, languageActivity } from "../../scripts/db/progress.ts";
import { ACTIVE_ANSWERS, dayIndex, readProgressTz, strip, summarize } from "../../scripts/progress.mjs";
import { localeFor } from "../../scripts/voice.mjs";
import type { HouseholdRow, ProgressLanguage, ProgressReply } from "../shared/wire.ts";
import { learnerMode, type LearnerCtx } from "./auth.ts";
import { rawDb } from "./db.ts";
import { HttpError, methodNotAllowed, sendJson, subPath } from "./sse.ts";

// The Progress page (ld-j09.1; docs/DATA.md §Progress and belts): the active
// learner's belts, streak and 12-week strip, and the household's numbers.
//
//   GET /api/progress?tz=<minutes>  → ProgressReply
//                                     (400 a tz that isn't whole minutes within ±14 h)
//
// Mounted with wrap's `learner: true`, so the page must name the session's
// learner and language (else 409 stale_learner); the learner is the
// session's, every language of it is read through its own scope, and the
// household is the session's account (forUser), never one a request names.
// The page is an adult's: a kids learner gets no streak anywhere (ld-j09),
// so a kids session is refused here (403) rather than only left without a
// menu entry. A grown-up sees the kids' numbers in the household table.
// Read-only: nothing here writes, calls a model or costs anything.

/** One language profile's activity, with what the page shows of it. */
async function activityOf(p: LanguageProfile, tz: number) {
  const a = await languageActivity(rawDb(), p, tz);
  return {
    ...a,
    id: p.id, target_language: p.targetLanguage, target_variant: p.targetVariant, locale: localeFor(p.targetLanguage, p.targetVariant) ?? "", level: p.level,
  };
}

export async function handleProgress(req: IncomingMessage, res: ServerResponse, ctx: LearnerCtx): Promise<void> {
  if (subPath(req)) return sendJson(res, 404, { error: "no such route" });
  if (req.method !== "GET") return methodNotAllowed(res, "GET");
  const tz = readProgressTz(new URL(req.url ?? "/", "http://localhost").searchParams.get("tz"));
  if ("error" in tz) throw new HttpError(400, tz.error);
  if (learnerMode(req, ctx) === "kids") throw new HttpError(403, "the Progress page is for grown-ups");
  const today = dayIndex(new Date(), tz.value);

  const everyone = await household(rawDb(), ctx.family.id);
  const rows = await Promise.all(
    everyone.map(async ({ learner, languages }) => ({ learner, ...summarize(await Promise.all(languages.map((p) => activityOf(p, tz.value))), today, tz.value) })),
  );
  const mine = rows.find((r) => r.learner.id === ctx.learner.id);
  // The session's learner is live (wrap checked it), so it is in the list;
  // were it not (archived between the check and the read), it has nothing.
  const own = mine ?? summarize([], today, tz.value);

  const householdRows: HouseholdRow[] = rows
    .map((r) => ({
      id: r.learner.id,
      name: r.learner.name,
      mode: r.learner.mode,
      current: r.learner.id === ctx.learner.id,
      languages: r.languages.map((l) => ({
        id: l.id, target_language: l.target_language, target_variant: l.target_variant, locale: l.locale, known: l.words.known, sessions: l.sessions, answers: l.answers,
      })),
      streak: r.streak.current,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current));

  const languages: ProgressLanguage[] = own.languages.map((l) => ({
    id: l.id, target_language: l.target_language, target_variant: l.target_variant, locale: l.locale, level: l.level,
    words: l.words, belt: l.belt, next: l.next, toNext: l.toNext, sessions: l.sessions, minutes: l.minutes, answers: l.answers, lastActive: l.lastActive,
  }));
  sendJson(res, 200, {
    languages,
    streak: own.streak,
    totals: own.totals,
    days: strip(own.days, today),
    household: householdRows,
    activeAnswers: ACTIVE_ANSWERS,
  } satisfies ProgressReply);
}
