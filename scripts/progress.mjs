// The adult Progress page's rules (docs/DATA.md §Progress and belts): belts
// from words known, the learner's active days and streak, and the 12-week
// strip. Pure ESM, no server imports, so node --test covers it directly;
// the reads are scripts/db/progress.ts, the route web/server/progress.ts.
//
// Everything here is a count of rows that exist (phrases and their cards,
// finished sessions, practice answers). No points, no XP: a belt is a
// number of words known, a streak a run of days something was done.

import { BANDS } from "./fsrs.mjs";
import { isBanded } from "./phrases.mjs";
import { MAX_UTC_OFFSET, ROLLOVER_HOUR } from "./practice.mjs";
import { sessionMinutes } from "./revisit.mjs";

const DAY = 86_400_000;

/* ---------------------------------- belts ---------------------------------- */

/** The dojo's belts, each from `min` words known, lowest first. One table:
 *  the page, the docs and the tests all read it. */
export const BELTS = Object.freeze(
  [
    ["white", "White", 0],
    ["yellow", "Yellow", 10],
    ["orange", "Orange", 25],
    ["green", "Green", 50],
    ["blue", "Blue", 100],
    ["purple", "Purple", 200],
    ["brown", "Brown", 400],
    ["red", "Red", 700],
    ["black", "Black", 1000],
  ].map(([id, name, min]) => Object.freeze({ id, name, min })),
);

/** The belt `known` words earn, the next one (null at black) and how many
 *  words to it (0 at black). A negative or non-number count reads as 0. */
export function beltFor(known) {
  const n = Number.isFinite(known) && known > 0 ? Math.floor(known) : 0;
  let i = 0;
  while (i + 1 < BELTS.length && BELTS[i + 1].min <= n) i++;
  const next = BELTS[i + 1] ?? null;
  return { belt: BELTS[i], next, toNext: next ? next.min - n : 0 };
}

/* ---------------------------------- words ---------------------------------- */

/** The bands that count as a word known. */
export const KNOWN_BANDS = Object.freeze(["Familiar", "Mastered"]);

/**
 * Words in a bank (`items`: phrases with their metrics, as listPhrases or
 * recallBank gives them): `all` every phrase, `known` the Familiar and
 * Mastered ones, `learning` the Learning ones. Known and learning leave out
 * pending and suspended phrases, exactly as the phrase bank's band counts
 * do (scripts/phrases.mjs bankPage), so the two pages never disagree.
 */
export function wordCounts(items) {
  const out = { all: 0, known: 0, learning: 0 };
  for (const p of items ?? []) {
    out.all++;
    if (!isBanded(p) || !BANDS.includes(p.mastery)) continue;
    if (KNOWN_BANDS.includes(p.mastery)) out.known++;
    else if (p.mastery === "Learning") out.learning++;
  }
  return out;
}

/* ---------------------------------- days ----------------------------------- */

/** The practice drills whose answers count (a session's own reviews are
 *  the session, counted once as a session). */
export const PRACTICE_MODES = Object.freeze(["flashcard", "cloze", "listening", "speak", "picture"]);
/** Practice answers that make a day active without a session. */
export const ACTIVE_ANSWERS = 5;
/** Weeks the activity strip shows. */
export const STRIP_WEEKS = 12;

/**
 * A `?tz=` for this page: absent (or blank) is UTC, as on the practice
 * routes (scripts/practice.mjs readUtcOffset); a value that is there must be
 * an integer number of minutes within ±14 h, else an error. Practice reads a
 * bad one as 0; here it would silently move every day, so it is refused.
 */
export function readProgressTz(v) {
  if (v == null || String(v).trim() === "") return { value: 0 };
  const s = String(v).trim();
  if (!/^[+-]?\d+$/.test(s)) return { error: "tz must be the UTC offset in whole minutes (local minus UTC)" };
  const n = Number(s);
  if (Math.abs(n) > MAX_UTC_OFFSET) return { error: `tz must be within ±${MAX_UTC_OFFSET} minutes` };
  return { value: n };
}

/** What is added to a UTC time, in ms, before flooring to a day: the
 *  offset, less the 4 a.m. rollover (scripts/practice.mjs dayStart). The
 *  database query floors by the same shift. */
export const dayShiftMs = (utcOffsetMinutes = 0) => utcOffsetMinutes * 60_000 - ROLLOVER_HOUR * 3_600_000;

/** The learner's day a time falls in, as a whole number (days since the
 *  epoch's), with the 4 a.m. rollover: dayStart(t) is the start of day
 *  dayIndex(t). */
export const dayIndex = (t, utcOffsetMinutes = 0) => Math.floor((new Date(t).getTime() + dayShiftMs(utcOffsetMinutes)) / DAY);

/** A day's calendar date, "YYYY-MM-DD" (the date its 4 a.m. falls on). */
export const dateOfDay = (day) => new Date(day * DAY).toISOString().slice(0, 10);

/** Monday 0 … Sunday 6 (day 0, 1970-01-01, was a Thursday). */
export const weekdayOf = (day) => (((day + 3) % 7) + 7) % 7;

/** Whether a day's counts make it active: a finished session, or at least
 *  ACTIVE_ANSWERS practice answers. */
export const isActiveDay = (d) => (d?.sessions ?? 0) > 0 || (d?.answers ?? 0) >= ACTIVE_ANSWERS;

/** Add `n` sessions or answers to day `day` of `days` (a Map day → counts). */
export function addTo(days, day, key, n = 1) {
  const d = days.get(day) ?? { sessions: 0, answers: 0 };
  d[key] += n;
  days.set(day, d);
  return days;
}

/** Merge per-day count maps (one per language) into one. */
export function mergeDays(maps) {
  const out = new Map();
  for (const m of maps) for (const [day, d] of m) {
    addTo(out, day, "sessions", d.sessions);
    addTo(out, day, "answers", d.answers);
  }
  return out;
}

/**
 * The streak over `days` (day → counts) on day `today`: `current` is the run
 * of active days ending today, or ending yesterday while today isn't active
 * yet (so it doesn't read 0 every morning before the first session); `longest`
 * the longest run ever. A run is broken by one day that isn't active.
 */
export function streaks(days, today) {
  const active = new Set([...days].filter(([, d]) => isActiveDay(d)).map(([day]) => day));
  let current = 0;
  for (let day = active.has(today) ? today : today - 1; active.has(day); day--) current++;
  let longest = 0;
  for (const day of active) {
    if (active.has(day - 1)) continue;
    let run = 0;
    while (active.has(day + run)) run++;
    longest = Math.max(longest, run);
  }
  return { current, longest: Math.max(longest, current) };
}

/** The last day with any session or answer in `days`, as a date; null when none. */
export function lastActive(days) {
  let last = null;
  for (const [day, d] of days) if ((d.sessions > 0 || d.answers > 0) && (last == null || day > last)) last = day;
  return last == null ? null : dateOfDay(last);
}

/**
 * The strip: every day from the Monday STRIP_WEEKS - 1 weeks before this
 * week's to today, oldest first, each with its counts and a level for its
 * square: 0 nothing, 1 something short of active, 2 active.
 */
export function strip(days, today, weeks = STRIP_WEEKS) {
  const start = today - weekdayOf(today) - (weeks - 1) * 7;
  const out = [];
  for (let day = start; day <= today; day++) {
    const d = days.get(day) ?? { sessions: 0, answers: 0 };
    out.push({ date: dateOfDay(day), sessions: d.sessions, answers: d.answers, level: isActiveDay(d) ? 2 : d.sessions + d.answers > 0 ? 1 : 0 });
  }
  return out;
}

/* --------------------------------- summary --------------------------------- */

/**
 * A learner's progress from what each of its languages read
 * (scripts/db/progress.ts languageActivity): `langs` is
 * `[{ words, sessions: [{startedAt, endedAt}], answerDays: [{day, count}], … }]`
 * (anything else on an entry is passed through), `today` the learner's day
 * now (dayIndex). The sessions are finished ones only, each on the day it
 * started.
 *
 * Per language: its belt, finished sessions and their minutes
 * (scripts/revisit.mjs sessionMinutes, History's rule, rounded once over
 * the language's total), practice answers and the last day anything was
 * done in it. The streak is the learner's, over every language at once: a
 * day is active by what was done that day in all of them together.
 */
export function summarize(langs, today, utcOffsetMinutes = 0) {
  const perLang = (langs ?? []).map((l) => {
    const days = new Map();
    let minutes = 0;
    for (const s of l.sessions ?? []) {
      addTo(days, dayIndex(s.startedAt, utcOffsetMinutes), "sessions");
      minutes += sessionMinutes(s);
    }
    let answers = 0;
    for (const a of l.answerDays ?? []) {
      addTo(days, a.day, "answers", a.count);
      answers += a.count;
    }
    const { sessions, answerDays: _answerDays, ...rest } = l;
    const words = l.words ?? { all: 0, known: 0, learning: 0 };
    return { days, row: { ...rest, words, ...beltFor(words.known), sessions: (sessions ?? []).length, minutes: Math.round(minutes), answers, lastActive: lastActive(days) } };
  });
  const days = mergeDays(perLang.map((p) => p.days));
  const languages = perLang.map((p) => p.row);
  const totals = { known: 0, sessions: 0, minutes: 0, answers: 0 };
  for (const l of languages) {
    totals.known += l.words.known;
    totals.sessions += l.sessions;
    totals.minutes += l.minutes;
    totals.answers += l.answers;
  }
  return { languages, streak: streaks(days, today), totals, days };
}
