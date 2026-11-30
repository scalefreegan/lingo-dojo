// The Progress page (docs/DATA.md §Progress and belts, ld-j09.1): the pure
// rules in scripts/progress.mjs (belts, the learner's day and its 4 a.m.
// rollover, active days, the streak, the strip), flagFor in
// web/shared/flags.ts, and the reads in scripts/db/progress.ts on a fresh
// PGlite (words known agree with the phrase bank's bands; pending and
// suspended phrases, skipped and open sessions and session reviews left
// out; another learner's rows never counted). Every name here is made up.
//   node --test scripts/tests/progress.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { createLanguageProfile, createLearner, createUser } from "../db/accounts.ts";
import { household, languageActivity } from "../db/progress.ts";
import { listPhrases } from "../db/phrases.ts";
import { bankPage } from "../phrases.mjs";
import { dayStart } from "../practice.mjs";
import {
  ACTIVE_ANSWERS, BELTS, beltFor, dateOfDay, dayIndex, isActiveDay, readProgressTz, strip, streaks, summarize, weekdayOf, wordCounts,
} from "../progress.mjs";
import { flagFor, regionOf } from "../../web/shared/flags.ts";
import { freshDb } from "./testdb.mjs";

const DAY = 86_400_000;

/* ---------------------------------- belts ---------------------------------- */

test("BELTS: nine belts, white to black, from 0 to 1000 words, frozen", () => {
  assert.deepEqual(
    BELTS.map((b) => [b.id, b.min]),
    [["white", 0], ["yellow", 10], ["orange", 25], ["green", 50], ["blue", 100], ["purple", 200], ["brown", 400], ["red", 700], ["black", 1000]],
  );
  assert.ok(Object.isFrozen(BELTS) && BELTS.every(Object.isFrozen));
  assert.throws(() => {
    "use strict";
    BELTS[0].min = 5;
  });
});

test("beltFor: each boundary is the new belt's, one short is the old one's", () => {
  for (let i = 1; i < BELTS.length; i++) {
    const b = BELTS[i];
    assert.equal(beltFor(b.min).belt.id, b.id, `${b.min} is ${b.id}`);
    assert.equal(beltFor(b.min - 1).belt.id, BELTS[i - 1].id, `${b.min - 1} is still ${BELTS[i - 1].id}`);
    assert.equal(beltFor(b.min - 1).toNext, 1);
    assert.equal(beltFor(b.min - 1).next.id, b.id);
  }
  assert.deepEqual([beltFor(0).belt.id, beltFor(0).next.id, beltFor(0).toNext], ["white", "yellow", 10]);
  assert.deepEqual([beltFor(77).belt.id, beltFor(77).next.id, beltFor(77).toNext], ["green", "blue", 23]);
  const black = beltFor(5000);
  assert.deepEqual([black.belt.id, black.next, black.toNext], ["black", null, 0]);
  for (const bad of [-3, NaN, undefined, null, "12"]) assert.equal(beltFor(bad).belt.id, "white", String(bad));
});

/* ---------------------------------- words ---------------------------------- */

test("wordCounts: known is Familiar + Mastered, learning is Learning, both without pending or suspended phrases", () => {
  const p = (mastery, extra = {}) => ({ mastery, pending: false, suspended: false, ...extra });
  const items = [p("New"), p("Learning"), p("Learning"), p("Familiar"), p("Mastered"), p("Mastered", { suspended: true }), p("Familiar", { pending: true }), p("Learning", { suspended: true })];
  assert.deepEqual(wordCounts(items), { all: 8, known: 2, learning: 2 });
  // The bank's own chip counts, for the same rows.
  const { counts } = bankPage(items);
  assert.equal(counts.bands.Familiar + counts.bands.Mastered, 2);
  assert.equal(counts.bands.Learning, 2);
  assert.deepEqual(wordCounts([]), { all: 0, known: 0, learning: 0 });
});

/* ----------------------------------- days ---------------------------------- */

test("dayIndex: the 4 a.m. rollover in the learner's own time, the same day dayStart begins", () => {
  // 2026-11-15 03:59 and 04:00 UTC, at UTC: yesterday and today.
  const before = Date.parse("2026-11-15T03:59:00Z");
  const after = Date.parse("2026-11-15T04:00:00Z");
  assert.equal(dateOfDay(dayIndex(before, 0)), "2026-11-14");
  assert.equal(dateOfDay(dayIndex(after, 0)), "2026-11-15");
  // UTC-7 (Pacific): 4 a.m. local is 11:00 UTC.
  assert.equal(dateOfDay(dayIndex(Date.parse("2026-11-15T10:59:00Z"), -420)), "2026-11-14");
  assert.equal(dateOfDay(dayIndex(Date.parse("2026-11-15T11:00:00Z"), -420)), "2026-11-15");
  // UTC+9 (Tokyo): 4 a.m. local on the 15th is 19:00 UTC on the 14th.
  assert.equal(dateOfDay(dayIndex(Date.parse("2026-11-14T19:00:00Z"), 540)), "2026-11-15");
  assert.equal(dateOfDay(dayIndex(Date.parse("2026-11-14T18:59:00Z"), 540)), "2026-11-14");
  // Half-hour zones too (India, UTC+5:30).
  assert.equal(dateOfDay(dayIndex(Date.parse("2026-11-14T22:30:00Z"), 330)), "2026-11-15");
  // One rule with practice's: the start of a time's day is dayStart of it.
  for (const tz of [-720, -420, 0, 60, 330, 540, 840]) {
    for (const t of [before, after, Date.parse("2026-06-01T12:34:56Z")]) {
      assert.equal(dayIndex(dayStart(t, tz), tz), dayIndex(t, tz), `tz ${tz}`);
      assert.equal(dayIndex(dayStart(t, tz).getTime() - 1, tz), dayIndex(t, tz) - 1, `tz ${tz}: a ms before is yesterday`);
    }
  }
});

test("weekdayOf: Monday 0 … Sunday 6", () => {
  assert.equal(weekdayOf(dayIndex(Date.parse("2026-11-30T12:00:00Z"))), 0); // a Monday
  assert.equal(weekdayOf(dayIndex(Date.parse("2026-11-29T12:00:00Z"))), 6); // a Sunday
  assert.equal(weekdayOf(0), 3); // 1970-01-01, a Thursday
});

test("readProgressTz: absent is UTC, whole minutes within ±14 h, anything else an error", () => {
  for (const [v, want] of [[null, 0], [undefined, 0], ["", 0], ["  ", 0], ["0", 0], ["-420", -420], ["+330", 330], ["840", 840], ["-840", -840]]) {
    assert.deepEqual(readProgressTz(v), { value: want }, String(v));
  }
  for (const v of ["841", "-900", "1.5", "abc", "60m", "0x10", "1e2"]) assert.ok("error" in readProgressTz(v), v);
});

test("isActiveDay: a finished session, or ACTIVE_ANSWERS practice answers", () => {
  assert.equal(ACTIVE_ANSWERS, 5);
  assert.equal(isActiveDay({ sessions: 1, answers: 0 }), true);
  assert.equal(isActiveDay({ sessions: 0, answers: 5 }), true);
  assert.equal(isActiveDay({ sessions: 0, answers: 4 }), false);
  assert.equal(isActiveDay(undefined), false);
});

const daysOf = (entries) => new Map(entries.map(([day, sessions, answers]) => [day, { sessions, answers }]));

test("streaks: today and the days before; yesterday keeps it until today is done; a gap breaks it; the longest is kept", () => {
  const T = 20_000;
  assert.deepEqual(streaks(new Map(), T), { current: 0, longest: 0 });
  // Three days ending today.
  assert.deepEqual(streaks(daysOf([[T, 1, 0], [T - 1, 0, 5], [T - 2, 1, 0]]), T), { current: 3, longest: 3 });
  // Nothing yet today: the run ending yesterday still counts.
  assert.deepEqual(streaks(daysOf([[T - 1, 1, 0], [T - 2, 1, 0]]), T), { current: 2, longest: 2 });
  // Today short of active (4 answers) is not active, but doesn't break yesterday's run.
  assert.deepEqual(streaks(daysOf([[T, 0, 4], [T - 1, 1, 0]]), T), { current: 1, longest: 1 });
  // Two days ago was the last: broken.
  assert.deepEqual(streaks(daysOf([[T - 2, 1, 0], [T - 3, 1, 0]]), T), { current: 0, longest: 2 });
  // A gap, with a longer run before it.
  const gap = daysOf([[T, 1, 0], [T - 1, 1, 0], [T - 3, 1, 0], [T - 4, 1, 0], [T - 5, 0, 9], [T - 6, 1, 0]]);
  assert.deepEqual(streaks(gap, T), { current: 2, longest: 4 });
  // A day short of active in the middle breaks a run.
  assert.deepEqual(streaks(daysOf([[T, 1, 0], [T - 1, 0, 2], [T - 2, 1, 0]]), T), { current: 1, longest: 1 });
});

test("strip: from the Monday eleven weeks before this week's to today, with a level per day", () => {
  const today = dayIndex(Date.parse("2026-11-26T12:00:00Z")); // a Thursday
  const days = strip(daysOf([[today, 0, 2], [today - 1, 1, 0], [today - 200, 1, 0]]), today);
  assert.equal(days.length, 11 * 7 + 4);
  assert.equal(weekdayOf(dayIndex(Date.parse(`${days[0].date}T12:00:00Z`))), 0, "starts on a Monday");
  assert.equal(days.at(-1).date, "2026-11-26");
  assert.deepEqual(days.at(-1), { date: "2026-11-26", sessions: 0, answers: 2, level: 1 });
  assert.deepEqual(days.at(-2), { date: "2026-11-25", sessions: 1, answers: 0, level: 2 });
  assert.equal(days.at(-3).level, 0);
  assert.equal(days.filter((d) => d.level > 0).length, 2, "older than 12 weeks is left out");
});

test("summarize: per-language counts, minutes, belt; the streak across languages together", () => {
  const tz = 60;
  const now = Date.parse("2026-11-26T12:00:00Z");
  const today = dayIndex(now, tz);
  const at = (daysAgo, h = 10) => new Date(dayStart(now, tz).getTime() - daysAgo * DAY + h * 3_600_000);
  const spanish = {
    id: "es", words: { all: 40, known: 27, learning: 5 },
    sessions: [{ startedAt: at(0), endedAt: new Date(at(0).getTime() + 12.4 * 60_000) }, { startedAt: at(2), endedAt: new Date(at(2).getTime() + 8 * 60_000) }],
    answerDays: [{ day: today - 1, count: 3 }],
  };
  // Mandarin's 2 answers on yesterday make it active with Spanish's 3.
  const mandarin = { id: "zh", words: { all: 3, known: 0, learning: 1 }, sessions: [], answerDays: [{ day: today - 1, count: 2 }, { day: today - 30, count: 1 }] };
  const s = summarize([spanish, mandarin], today, tz);
  const [es, zh] = s.languages;
  assert.equal(es.id, "es");
  assert.deepEqual([es.belt.id, es.next.id, es.toNext, es.sessions, es.minutes, es.answers], ["orange", "green", 23, 2, 20, 3]);
  assert.equal(es.lastActive, dateOfDay(today));
  assert.deepEqual([zh.belt.id, zh.sessions, zh.minutes, zh.answers, zh.lastActive], ["white", 0, 0, 3, dateOfDay(today - 1)]);
  assert.equal("answerDays" in es, false);
  assert.deepEqual(s.totals, { known: 27, sessions: 2, minutes: 20, answers: 6 });
  assert.deepEqual(s.streak, { current: 3, longest: 3 });
  assert.deepEqual(summarize([], today).streak, { current: 0, longest: 0 });
});

/* ---------------------------------- flags ---------------------------------- */

test("flagFor: the region's emoji flag; no region, a numeric region or a private code gives none", () => {
  assert.equal(flagFor("es-MX"), "🇲🇽");
  assert.equal(flagFor("es-ES"), "🇪🇸");
  assert.equal(flagFor("zh-TW"), "🇹🇼");
  assert.equal(flagFor("zh-CN"), "🇨🇳");
  assert.equal(flagFor("pt-BR"), "🇧🇷");
  assert.equal(flagFor("en-GB"), "🇬🇧");
  assert.equal(flagFor("en_us"), "🇺🇸");
  assert.equal(flagFor("zh-Hant-TW"), "🇹🇼", "a script before the region");
  assert.equal(regionOf("zh-Hant-TW"), "TW");
  for (const none of ["es-419", "zh-Hant", "es", "", null, undefined, "Spanish", "xx-ZZ", "en-XA", "en-QO", "en-AA", "1-US", "e-US"]) {
    assert.equal(flagFor(none), "", String(none));
  }
});

/* -------------------------------- the reads -------------------------------- */

async function seedBank(query, l, phrases) {
  for (const p of phrases) {
    const [row] = await query(
      `insert into phrases (learner_id, language_profile_id, lang, text, norm, meaning, meaning_norm, source, suspended)
       values ($1, $2, 'es', $3, $4, $5, $6, 'manual', $7) returning id`,
      [l.id, l.language.id, p.pending ? null : p.text, p.pending ? null : p.text, p.text, p.text, !!p.suspended],
    );
    for (const c of p.cards ?? []) {
      await query(
        `insert into cards (phrase_id, learner_id, language_profile_id, skill, state, reps, stability) values ($1, $2, $3, $4, $5, $6, $7)`,
        [row.id, l.id, l.language.id, c.skill, c.state, c.reps, c.stability],
      );
    }
  }
}
const card = (skill, stability) => ({ skill, state: 2, reps: 3, stability });

test("languageActivity: words known match the bank's bands; finished sessions only; practice answers per day without session reviews; never another learner's rows", async (t) => {
  const { db, query, close } = await freshDb();
  t.after(close);
  const user = await createUser(db, { username: "rowan", passwordHash: "x" });
  const sam = await createLearner(db, user.id, { name: "Sam", mode: "adult", targetLanguage: "Spanish", targetVariant: "Mexican Spanish", level: "A2" });
  const other = await createUser(db, { username: "quinn", passwordHash: "x" });
  const kit = await createLearner(db, other.id, { name: "Kit", mode: "adult", targetLanguage: "Spanish", targetVariant: "", level: "A1" });

  await seedBank(query, sam, [
    { text: "hola", cards: [card("recognize", 30), card("produce", 25)] }, // Mastered
    { text: "gracias", cards: [card("recognize", 30), card("produce", 5)] }, // Familiar (weakest card)
    { text: "mercado", cards: [card("recognize", 10), card("produce", 1)] }, // Learning
    { text: "vuelta", cards: [{ skill: "recognize", state: 0, reps: 0, stability: 0 }] }, // New
    { text: "cuenta", suspended: true, cards: [card("recognize", 40)] }, // Mastered but suspended
    { text: "a pending meaning", pending: true },
    { text: "sin tarjetas" }, // no cards: New
  ]);
  // Kit's bank: well known, never Sam's.
  await seedBank(query, kit, [{ text: "hola", cards: [card("recognize", 50)] }, { text: "adios", cards: [card("recognize", 50)] }]);

  const tz = -420;
  const conv = (l, startedAt, endedAt, status) =>
    query(
      `insert into conversations (learner_id, language_profile_id, pack_snapshot, title, mode, target_language, started_at, ended_at, extraction_status)
       values ($1, $2, '{}', 'Market', 'adult', 'Spanish', $3, $4, $5) returning id`,
      [l.id, l.language.id, startedAt, endedAt, status],
    );
  // A session counts when the learner said something in it, whatever
  // became of its recap.
  const said = (c) => query(`insert into turns (conversation_id, learner_id, language_profile_id, idx, role, text) select id, learner_id, language_profile_id, 0, 'learner', 'hola' from conversations where id = $1`, [c.id]);
  const [done] = await conv(sam, "2026-11-20T18:00:00Z", "2026-11-20T18:15:00Z", "done");
  await said(done);
  const [failed] = await conv(sam, "2026-11-21T18:00:00Z", "2026-11-21T18:20:00Z", "failed"); // the learner spoke; the recap failed
  await said(failed);
  await conv(sam, "2026-11-22T18:00:00Z", "2026-11-22T18:01:00Z", "skipped"); // nothing said
  // Nothing said and the recap never ran (a restart between End and it).
  const [silent] = await conv(sam, "2026-11-22T20:00:00Z", "2026-11-22T20:01:00Z", "none");
  await query(`insert into turns (conversation_id, learner_id, language_profile_id, idx, role, lines) select id, learner_id, language_profile_id, 0, 'master', '[{"text":"Hola"}]'::jsonb from conversations where id = $1`, [silent.id]);
  await query(`insert into turns (conversation_id, learner_id, language_profile_id, idx, role, text) select id, learner_id, language_profile_id, 1, 'learner', '  ' from conversations where id = $1`, [silent.id]);
  const [open] = await conv(sam, "2026-11-23T18:00:00Z", null, "none"); // still open
  await said(open);
  const [kits] = await conv(kit, "2026-11-20T18:00:00Z", "2026-11-20T19:00:00Z", "done");
  await said(kits);

  const [samCard] = await query(`select id from cards where learner_id = $1 limit 1`, [sam.id]);
  const [kitCard] = await query(`select id from cards where learner_id = $1 limit 1`, [kit.id]);
  const review = (l, cardId, mode, at, conversationId = null) =>
    query(
      `insert into reviews (card_id, learner_id, language_profile_id, mode, rating, card_before, reviewed_at, conversation_id) values ($1, $2, $3, $4, 3, '{}', $5, $6)`,
      [cardId, l.id, l.language.id, mode, at, conversationId],
    );
  // At UTC-7 with the 4 a.m. rollover, 10:59 UTC on the 21st is still the 20th.
  for (const mode of ["flashcard", "cloze", "listening", "speak", "picture"]) await review(sam, samCard.id, mode, "2026-11-21T10:59:00Z");
  await review(sam, samCard.id, "flashcard", "2026-11-21T11:00:00Z");
  await review(sam, samCard.id, "session", "2026-11-21T12:00:00Z", done.id); // a session's own: not practice
  for (let i = 0; i < 7; i++) await review(kit, kitCard.id, "flashcard", "2026-11-21T12:00:00Z");

  const a = await languageActivity(db, sam.language, tz);
  const bank = bankPage(await listPhrases(db, sam.language));
  assert.equal(a.words.known, bank.counts.bands.Familiar + bank.counts.bands.Mastered, "the bank's bands");
  assert.equal(a.words.learning, bank.counts.bands.Learning);
  assert.deepEqual(a.words, { all: 7, known: 2, learning: 1 });
  assert.equal(a.sessions.length, 2, "done and failed; not the silent ones (skipped, or never recapped), not open");
  assert.deepEqual(
    a.answerDays.sort((x, y) => x.day - y.day).map((d) => [dateOfDay(d.day), d.count]),
    [["2026-11-20", 5], ["2026-11-21", 1]],
  );
  // The SQL floors exactly as dayIndex does.
  assert.equal(a.answerDays.find((d) => d.count === 5).day, dayIndex("2026-11-21T10:59:00Z", tz));

  const k = await languageActivity(db, kit.language, tz);
  assert.deepEqual([k.words.known, k.sessions.length, k.answerDays[0].count], [2, 1, 7]);
});

test("household: the account's live learners, kids too, each with its live languages; never another account's", async (t) => {
  const { db, close } = await freshDb();
  t.after(close);
  const user = await createUser(db, { username: "rowan", passwordHash: "x" });
  const sam = await createLearner(db, user.id, { name: "Sam", mode: "adult", targetLanguage: "Spanish", targetVariant: "Mexican Spanish", level: "A2" });
  await createLanguageProfile(db, sam.id, { targetLanguage: "Mandarin Chinese", targetVariant: "Taiwan Mandarin", level: "A1" });
  await createLearner(db, user.id, { name: "Pip", mode: "kids", targetLanguage: "German", targetVariant: "", level: "First words" });
  const other = await createUser(db, { username: "quinn", passwordHash: "x" });
  await createLearner(db, other.id, { name: "Kit", mode: "adult", targetLanguage: "French", targetVariant: "", level: "A1" });

  const rows = await household(db, user.id);
  assert.deepEqual(
    rows.map((r) => [r.learner.name, r.learner.mode, r.languages.map((p) => p.targetLanguage)]),
    [["Sam", "adult", ["Spanish", "Mandarin Chinese"]], ["Pip", "kids", ["German"]]],
  );
});
