// The Usage page's arithmetic (ld-yep, docs/DATA.md §Usage), apart from its
// drawing so node --test covers it: the date windows, the time buckets the
// chart plots (the server sends days or hours; weeks and months are summed
// here), and the series a split makes. Pure: no React, no clock of its own
// (the page passes today and the current hour in).
//
// Erasable TypeScript only: the tests import it as is.

import { USAGE_FIRST_DAY, type UsageReply, type UsageReportRow } from "../shared/wire.ts";

/* ── what is counted ───────────────────────────────────────────────── */

export type Sum = { calls: number; claudeUsd: number; claudeTokens: number; elevenChars: number; elevenSec: number; azureChars: number; azureSec: number; images: number; imageUsd: number };
export const ZERO: Sum = { calls: 0, claudeUsd: 0, claudeTokens: 0, elevenChars: 0, elevenSec: 0, azureChars: 0, azureSec: 0, images: 0, imageUsd: 0 };
export function add(s: Sum, r: UsageReportRow): Sum {
  const o = { ...s, calls: s.calls + r.calls };
  if (r.provider === "claude") {
    o.claudeUsd += r.costUsd;
    o.claudeTokens += r.inputTokens + r.outputTokens + r.cacheTokens;
  } else if (r.provider === "elevenlabs") {
    o.elevenChars += r.characters;
    o.elevenSec += r.seconds;
  } else if (r.provider === "azure") {
    o.azureChars += r.characters;
    o.azureSec += r.seconds;
  } else {
    o.images += r.images;
    o.imageUsd += r.costUsd;
  }
  return o;
}
export const sumOf = (rows: UsageReportRow[]): Sum => rows.reduce(add, ZERO);

export type Unit = "usd" | "count" | "seconds";
/** A measure the chart can plot: one at a time, since they share no scale. */
export const MEASURES = [
  { id: "claudeUsd", label: "Claude, estimated $", unit: "usd" },
  { id: "claudeTokens", label: "Claude tokens", unit: "count" },
  { id: "elevenChars", label: "ElevenLabs characters", unit: "count" },
  { id: "speechSec", label: "Audio transcribed and scored", unit: "seconds" },
  { id: "azureChars", label: "Azure characters spoken", unit: "count" },
  { id: "images", label: "Pictures drawn", unit: "count" },
] as const satisfies readonly { id: string; label: string; unit: Unit }[];
export type Measure = (typeof MEASURES)[number]["id"];

export function measureOf(r: UsageReportRow, m: Measure): number {
  switch (m) {
    case "claudeUsd":
      return r.provider === "claude" ? r.costUsd : 0;
    case "claudeTokens":
      return r.provider === "claude" ? r.inputTokens + r.outputTokens + r.cacheTokens : 0;
    case "elevenChars":
      return r.provider === "elevenlabs" ? r.characters : 0;
    case "speechSec":
      return r.provider === "elevenlabs" || r.provider === "azure" ? r.seconds : 0;
    case "azureChars":
      return r.provider === "azure" ? r.characters : 0;
    case "images":
      return r.provider === "bfl" || r.provider === "openai" ? r.images : 0;
  }
}

export const usd = (v: number) => (v === 0 ? "$0" : v < 0.01 ? "<$0.01" : `$${v.toFixed(2)}`);
export const big = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${(v / 1e3).toFixed(0)}k` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : String(Math.round(v)));
export const mins = (sec: number) => (sec < 60 ? `${Math.round(sec)}s` : `${(sec / 60).toFixed(sec < 600 ? 1 : 0)} min`);
export const fmtFor = (unit: Unit) => (unit === "usd" ? usd : unit === "seconds" ? mins : big);
/** An axis tick: as fmtFor, but a small dollar amount keeps the digits that
 *  tell one gridline from the next ($0.045, not a rounded $0.04). */
export const axisFmtFor = (unit: Unit) => (unit !== "usd" ? fmtFor(unit) : (v: number) => (v === 0 ? "$0" : v < 1 ? `$${Number(v.toFixed(3))}` : v < 100 ? `$${Number(v.toFixed(2))}` : `$${big(v)}`));

/* ── days ──────────────────────────────────────────────────────────── */

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
// A calendar day is plain text, YYYY-MM-DD; its arithmetic runs in UTC so
// no daylight-saving hour ever shifts one.
const ms = (day: string) => Date.parse(`${day.slice(0, 10)}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => iso(ms(day) + n * DAY);
/** Days in a window, both ends counted. */
export const daysIn = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY) + 1;
/** The page's own calendar day and hour for a moment. */
export const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const localHour = (d: Date) => `${localDay(d)}T${pad(d.getHours())}`;
/** A typed day that is a real one. */
export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(ms(s)) && iso(ms(s)) === s;

/** A day the page may ask for: real, not before the first day there could
 *  be usage, not after today. A date field reports a half-typed year as a
 *  whole date (0002-12-14), which this refuses. */
export const pickable = (s: string, today: string) => isDay(s) && s >= USAGE_FIRST_DAY && s <= today;

export const PRESETS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "month", label: "This month" },
  { id: "lastMonth", label: "Last month" },
  { id: "90", label: "90 days" },
  { id: "all", label: "All time" },
] as const;
export type Preset = (typeof PRESETS)[number]["id"];
export type Window = { from: string | null; to: string };

/** A preset's calendar days, ending today (`from` null: all time). */
export function presetWindow(p: Preset, today: string): Window {
  const monthStart = `${today.slice(0, 8)}01`;
  switch (p) {
    case "today":
      return { from: today, to: today };
    case "yesterday":
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case "7":
    case "30":
    case "90":
      return { from: addDays(today, 1 - Number(p)), to: today };
    case "month":
      return { from: monthStart, to: today };
    case "lastMonth": {
      const last = addDays(monthStart, -1);
      return { from: `${last.slice(0, 8)}01`, to: last };
    }
    case "all":
      return { from: null, to: today };
  }
}

/* ── time buckets ──────────────────────────────────────────────────── */

export type Every = "hour" | "day" | "week" | "month";
export const EVERY_LABEL: Record<Every, string> = { hour: "Hour", day: "Day", week: "Week", month: "Month" };
/** The server reads hours for at most this many days (usageReport.ts). */
export const HOURLY_MAX_DAYS = 7;

/** Hours exist only for per-call rows, kept 90 days (USAGE_RAW_DAYS)
 *  before they are folded into daily totals. Two days short of that, so
 *  no time zone or fold in between leaves a window half in hours. */
export const HOURS_KEPT_DAYS = 88;
/** A window starting on `from` still has its hours. */
export const hoursKept = (from: string, today: string) => daysIn(from, today) <= HOURS_KEPT_DAYS;

/** The steps a window of `span` days can be plotted in (null: all time,
 *  its length not known yet); hours only while they are kept. */
export function everyChoices(span: number | null, hours = true): Every[] {
  return hours && span !== null && span <= HOURLY_MAX_DAYS ? ["hour", "day", "week", "month"] : ["day", "week", "month"];
}
/** The step a window opens on: hours for a day or two, days up to a
 *  quarter, weeks up to about a year, then months. */
export function defaultEvery(span: number | null): Every {
  if (span === null) return "day";
  return span <= 2 ? "hour" : span <= 92 ? "day" : span <= 400 ? "week" : "month";
}

/** The bucket a row's time falls in: its hour, its day, its week's Monday,
 *  or its month (YYYY-MM). A day has no hour: it is read as midnight. */
export function bucketOf(t: string, every: Every): string {
  const day = t.slice(0, 10);
  if (every === "hour") return t.length >= 13 ? t.slice(0, 13) : `${day}T00`;
  if (every === "day") return day;
  if (every === "month") return day.slice(0, 7);
  return addDays(day, -((new Date(ms(day)).getUTCDay() + 6) % 7));
}

/** Every bucket of a window in order, the empty ones too, so a gap reads as
 *  a gap. Hours stop at `nowHour`: the rest of today hasn't happened. */
export function bucketsIn(from: string, to: string, every: Every, nowHour?: string): string[] {
  const out: string[] = [];
  let last = "";
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (every === "hour") {
      for (let h = 0; h < 24; h++) {
        const k = `${d}T${pad(h)}`;
        if (nowHour && k > nowHour) return out;
        out.push(k);
      }
    } else {
      const k = bucketOf(d, every);
      if (k !== last) out.push(k);
      last = k;
    }
  }
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthDay = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
const clock = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

/** A bucket's name: short for the axis, long for the tooltip and table.
 *  `years`: the window crosses a new year, so a short day or week says
 *  which one (Nov 10 '25). */
export function bucketLabel(key: string, every: Every, long = false, years = false): string {
  const year = key.slice(0, 4);
  if (every === "month") return `${MONTHS[Number(key.slice(5, 7)) - 1]} ${year}`;
  if (every === "hour") {
    const h = Number(key.slice(11, 13));
    if (long) return `${monthDay(key)}, ${clock(h)}`;
    return h === 0 ? monthDay(key) : clock(h);
  }
  if (!long) return years ? `${monthDay(key)} '${year.slice(2)}` : monthDay(key);
  return every === "week" ? `Week of ${monthDay(key)}, ${year}` : `${monthDay(key)}, ${year}`;
}

/* ── series ────────────────────────────────────────────────────────── */

export type Split = "total" | "family" | "user" | "learner";
export const SPLITS: { id: Split; label: string }[] = [
  { id: "total", label: "Everything together" },
  { id: "family", label: "By family" },
  { id: "user", label: "By grown-up" },
  { id: "learner", label: "By learner" },
];

/** The palette has eight hues; a ninth series is never a ninth colour, so
 *  past eight the smallest are summed as Other. */
export const MAX_SERIES = 8;
export const OTHER = "other";
/** The one series of an unsplit chart. Not "total": a point's own `total`
 *  field is its sum, and a series' value sits beside it under its id. */
export const TOTAL = "all";
/** The id standing for "none": shared work, no grown-up, no learner. */
export const NONE = "none";

/** `slot` is the series' colour: 0–7 a palette hue, -1 Other's grey, -2 the
 *  one series of an unsplit chart (the accent). */
export type Series = { id: string; name: string; slot: number; total: number };
export type Point = { key: string; label: string; long: string; total: number } & Record<string, number | string>;

export const seriesColor = (slot: number) => (slot === -2 ? "var(--accent)" : slot === -1 ? "var(--series-other)" : `var(--series-${slot + 1})`);

type Names = UsageReply["names"];
const idOf = (r: UsageReportRow, split: Split) => (split === "family" ? r.familyId : split === "user" ? r.userId : r.learnerId) ?? NONE;
const known = (names: Names, split: Split) => (split === "family" ? names.families : split === "user" ? names.users : names.learners);
export function nameOf(id: string, split: Split, names: Names): string {
  if (id === OTHER) return "Other";
  if (split === "family") return id === NONE ? "Shared (install-wide)" : names.families[id] || "A family since removed";
  if (split === "user") return id === NONE ? "Not a person (background)" : names.users[id] || "A removed account";
  return id === NONE ? "No learner picked" : names.learners[id] || "A removed learner";
}

/** The chart's data: one point per bucket of the window, one value per
 *  series in it.
 *
 *  A series keeps its colour whatever the window shows: the slot is the
 *  entity's place among everyone the install knows (by id, then "none",
 *  then ids it no longer knows), not its rank in this window, so picking
 *  another range or filter never repaints the ones still on screen. Only
 *  with more than eight entities known can that not hold; then the seven
 *  largest take the hues in that same order and the rest are Other. */
export function chartData(
  rows: UsageReportRow[],
  o: { measure: Measure; split: Split; every: Every; from: string; to: string; names: Names; nowHour?: string },
): { series: Series[]; points: Point[] } {
  const keys = bucketsIn(o.from, o.to, o.every, o.nowHour);
  const at = new Map(keys.map((k, i) => [k, i]));
  const cells: Map<string, number>[] = keys.map(() => new Map());
  const totals = new Map<string, number>();
  for (const r of rows) {
    const v = measureOf(r, o.measure);
    const i = at.get(bucketOf(r.t, o.every));
    if (!v || i === undefined) continue;
    const id = o.split === "total" ? TOTAL : idOf(r, o.split);
    cells[i].set(id, (cells[i].get(id) ?? 0) + v);
    totals.set(id, (totals.get(id) ?? 0) + v);
  }

  let series: Series[];
  if (o.split === "total") {
    series = [{ id: TOTAL, name: MEASURES.find((m) => m.id === o.measure)!.label, slot: -2, total: totals.get(TOTAL) ?? 0 }];
  } else {
    const everyone = Object.keys(known(o.names, o.split)).sort();
    const order = [...everyone, NONE, ...[...totals.keys()].filter((id) => id !== NONE && !everyone.includes(id)).sort()];
    const place = (id: string) => order.indexOf(id);
    const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1] || place(a[0]) - place(b[0]));
    const shown = (ranked.length > MAX_SERIES ? ranked.slice(0, MAX_SERIES - 1) : ranked).sort((a, b) => place(a[0]) - place(b[0]));
    const fixed = order.length <= MAX_SERIES;
    series = shown.map(([id, total], i) => ({ id, name: nameOf(id, o.split, o.names), slot: fixed ? place(id) : i, total }));
    const rest = ranked.length - shown.length;
    if (rest > 0) series.push({ id: OTHER, name: `Other (${rest})`, slot: -1, total: ranked.slice(MAX_SERIES - 1).reduce((s, [, v]) => s + v, 0) });
  }

  const mine = new Set(series.map((s) => s.id));
  const years = keys.length > 0 && keys[0].slice(0, 4) !== keys[keys.length - 1].slice(0, 4);
  const points = keys.map((key, i) => {
    const p: Point = { key, label: bucketLabel(key, o.every, false, years), long: bucketLabel(key, o.every, true), total: 0 };
    for (const s of series) p[s.id] = 0;
    for (const [id, v] of cells[i]) {
      const to = mine.has(id) ? id : OTHER;
      p[to] = (p[to] as number) + v;
      p.total += v;
    }
    return p;
  });
  return { series, points };
}

/** A table's rows under a family: its grown-ups, or its learners. */
export function breakdown(rows: UsageReportRow[], split: "user" | "learner", names: Names): { id: string; name: string; sum: Sum }[] {
  const m = new Map<string, UsageReportRow[]>();
  for (const r of rows) m.set(idOf(r, split), [...(m.get(idOf(r, split)) ?? []), r]);
  return [...m.entries()].map(([id, rs]) => ({ id, name: nameOf(id, split, names), sum: sumOf(rs) })).sort((a, b) => b.sum.claudeUsd - a.sum.claudeUsd || b.sum.calls - a.sum.calls);
}
