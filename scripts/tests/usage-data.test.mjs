// The Usage page's arithmetic (web/src/usageData.ts, ld-yep): the date
// windows, the buckets a chart plots and the series a split makes.

import { test } from "node:test";
import assert from "node:assert/strict";
import "./no-network.mjs";
import { MAX_SERIES, NONE, OTHER, addDays, axisFmtFor, bucketLabel, bucketOf, bucketsIn, chartData, daysIn, defaultEvery, everyChoices, hoursKept, isDay, pickable, measureOf, presetWindow, sumOf } from "../../web/src/usageData.ts";

const row = (o) => ({ t: "2026-12-14", familyId: null, userId: null, learnerId: null, provider: "claude", kind: "recap", calls: 1, inputTokens: 0, outputTokens: 0, cacheTokens: 0, characters: 0, seconds: 0, images: 0, costUsd: 0, ...o });
const NAMES = { families: { f1: "Ash", f2: "Birch", f3: "Cedar" }, users: { u1: "ann" }, learners: { l1: "Lee" } };

test("presets are calendar days ending today; last month is the whole month before", () => {
  assert.deepEqual(presetWindow("today", "2026-12-14"), { from: "2026-12-14", to: "2026-12-14" });
  assert.deepEqual(presetWindow("yesterday", "2026-12-01"), { from: "2026-11-30", to: "2026-11-30" });
  assert.deepEqual(presetWindow("7", "2026-12-14"), { from: "2026-12-08", to: "2026-12-14" });
  assert.deepEqual(presetWindow("month", "2026-12-14"), { from: "2026-12-01", to: "2026-12-14" });
  assert.deepEqual(presetWindow("lastMonth", "2027-01-05"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(presetWindow("lastMonth", "2028-03-31"), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(presetWindow("all", "2026-12-14"), { from: null, to: "2026-12-14" });
  assert.equal(daysIn("2026-12-08", "2026-12-14"), 7);
  assert.equal(addDays("2026-03-08", 1), "2026-03-09", "no daylight-saving hour shifts a day");
  assert.equal(isDay("2026-02-29"), false);
  assert.equal(isDay("2028-02-29"), true);
});

test("the step a window opens on, and the steps it offers", () => {
  assert.equal(defaultEvery(1), "hour");
  assert.equal(defaultEvery(2), "hour");
  assert.equal(defaultEvery(7), "day");
  assert.equal(defaultEvery(92), "day");
  assert.equal(defaultEvery(200), "week");
  assert.equal(defaultEvery(900), "month");
  assert.equal(defaultEvery(null), "day");
  assert.deepEqual(everyChoices(7), ["hour", "day", "week", "month"]);
  assert.deepEqual(everyChoices(8), ["day", "week", "month"]);
  assert.deepEqual(everyChoices(null), ["day", "week", "month"]);
  // A year half typed into a date field is a date too; it is never a window.
  assert.equal(pickable("0002-12-14", "2026-12-14"), false);
  assert.equal(pickable("2025-12-14", "2026-12-14"), true);
  assert.equal(pickable("2026-12-15", "2026-12-14"), false, "not after today");
  assert.equal(pickable("", "2026-12-14"), false);
  // Hours are kept about 90 days: an old day is plotted by the day.
  assert.equal(hoursKept("2026-12-13", "2026-12-14"), true);
  assert.equal(hoursKept("2026-09-18", "2026-12-14"), true);
  assert.equal(hoursKept("2026-09-17", "2026-12-14"), false);
  assert.deepEqual(everyChoices(1, hoursKept("2026-09-05", "2026-12-14")), ["day", "week", "month"]);
});

test("buckets: an hour, a day, the week's Monday, the month; every one of a window is listed, hours only up to now", () => {
  assert.equal(bucketOf("2026-12-14T09", "hour"), "2026-12-14T09");
  assert.equal(bucketOf("2026-12-14T09", "day"), "2026-12-14");
  assert.equal(bucketOf("2026-12-14", "week"), "2026-12-14", "a Monday is its own week");
  assert.equal(bucketOf("2026-12-20", "week"), "2026-12-14", "Sunday belongs to the Monday before");
  assert.equal(bucketOf("2027-01-01", "week"), "2026-12-28");
  assert.equal(bucketOf("2026-12-14", "month"), "2026-12");
  assert.deepEqual(bucketsIn("2026-12-12", "2026-12-14", "day"), ["2026-12-12", "2026-12-13", "2026-12-14"]);
  assert.deepEqual(bucketsIn("2026-11-28", "2026-12-14", "week"), ["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"]);
  assert.deepEqual(bucketsIn("2026-10-30", "2026-12-02", "month"), ["2026-10", "2026-11", "2026-12"]);
  assert.equal(bucketsIn("2026-12-13", "2026-12-14", "hour").length, 48);
  const today = bucketsIn("2026-12-14", "2026-12-14", "hour", "2026-12-14T13");
  assert.equal(today.length, 14);
  assert.equal(today.at(-1), "2026-12-14T13");
  // A long window is never cut short: three years of days, the newest last.
  const long = bucketsIn("2024-01-01", "2026-12-14", "day");
  assert.equal(long.length, daysIn("2024-01-01", "2026-12-14"));
  assert.equal(long.at(-1), "2026-12-14");

  assert.equal(bucketLabel("2026-12-14", "day"), "Dec 14");
  assert.equal(bucketLabel("2026-12-14", "day", true), "Dec 14, 2026");
  assert.equal(bucketLabel("2026-12-14", "week", true), "Week of Dec 14, 2026");
  assert.equal(bucketLabel("2026-12", "month"), "Dec 2026");
  assert.equal(bucketLabel("2026-12-14T00", "hour"), "Dec 14");
  assert.equal(bucketLabel("2026-12-14T15", "hour"), "3 PM");
  assert.equal(bucketLabel("2026-12-14T12", "hour", true), "Dec 14, 12 PM");
  assert.equal(bucketLabel("2025-11-10", "week", false, true), "Nov 10 '25", "a window over a new year says which");
  assert.equal(axisFmtFor("usd")(0.045), "$0.045", "a tick keeps the digit that tells it from its neighbour");
  assert.equal(axisFmtFor("usd")(0.9), "$0.9");
  assert.equal(axisFmtFor("usd")(12.5), "$12.5");
  assert.equal(axisFmtFor("count")(12500), "13k");
});

test("a measure counts only its own provider's rows", () => {
  const claude = row({ costUsd: 2, inputTokens: 10, outputTokens: 5, cacheTokens: 1 });
  const speech = row({ provider: "elevenlabs", kind: "speech", characters: 300 });
  const heard = row({ provider: "azure", kind: "pronunciation", seconds: 4, characters: 9 });
  const pic = row({ provider: "bfl", kind: "image", images: 1, costUsd: 0.008 });
  assert.equal(measureOf(claude, "claudeUsd"), 2);
  assert.equal(measureOf(pic, "claudeUsd"), 0, "a picture's cost is not Claude's");
  assert.equal(measureOf(claude, "claudeTokens"), 16);
  assert.equal(measureOf(speech, "elevenChars"), 300);
  assert.equal(measureOf(heard, "elevenChars"), 0);
  assert.equal(measureOf(heard, "speechSec"), 4);
  assert.equal(measureOf(heard, "azureChars"), 9);
  assert.equal(measureOf(pic, "images"), 1);
  const s = sumOf([claude, speech, heard, pic]);
  assert.deepEqual([s.calls, s.claudeUsd, s.elevenChars, s.azureSec, s.images, s.imageUsd], [4, 2, 300, 4, 1, 0.008]);
});

test("unsplit: one series, a point for every bucket, the empty days at zero", () => {
  const rows = [row({ t: "2026-12-12", costUsd: 1 }), row({ t: "2026-12-14", costUsd: 2, familyId: "f1" }), row({ t: "2026-12-14", costUsd: 0.5, familyId: "f2" })];
  const { series, points } = chartData(rows, { measure: "claudeUsd", split: "total", every: "day", from: "2026-12-11", to: "2026-12-14", names: NAMES });
  assert.deepEqual(series.map((s) => [s.id, s.slot, s.total]), [["all", -2, 3.5]]);
  assert.deepEqual(points.map((p) => [p.key, p.total]), [["2026-12-11", 0], ["2026-12-12", 1], ["2026-12-13", 0], ["2026-12-14", 2.5]]);
  assert.equal(points[3].all, 2.5, "the series' value, beside the point's own total");
  assert.equal(points[3].long, "Dec 14, 2026");
});

test("split by family: a series each, the colour following the family and not its rank or the window", () => {
  const all = [row({ t: "2026-12-12", familyId: "f3", costUsd: 9 }), row({ t: "2026-12-13", familyId: "f1", costUsd: 1 }), row({ t: "2026-12-14", costUsd: 4 })];
  const o = { measure: "claudeUsd", split: "family", every: "day", from: "2026-12-12", to: "2026-12-14", names: NAMES };
  const a = chartData(all, o);
  assert.deepEqual(a.series.map((s) => [s.name, s.slot, s.total]), [["Ash", 0, 1], ["Cedar", 2, 9], ["Shared (install-wide)", 3, 4]]);
  assert.deepEqual(a.points.map((p) => [p.f1, p.f3, p[NONE], p.total]), [[0, 9, 0, 9], [1, 0, 0, 1], [0, 0, 4, 4]]);
  // Another window, where Ash has nothing: Cedar and Shared keep their colours.
  const b = chartData(all, { ...o, from: "2026-12-14", to: "2026-12-14" });
  assert.deepEqual(b.series.map((s) => [s.name, s.slot]), [["Shared (install-wide)", 3]]);
  const c = chartData(all.filter((r) => r.familyId !== "f1"), o);
  assert.deepEqual(c.series.map((s) => [s.name, s.slot]), [["Cedar", 2], ["Shared (install-wide)", 3]]);
  // A family the install no longer knows comes after everyone it does.
  const d = chartData([...all, row({ familyId: "gone", costUsd: 1 })], o);
  assert.deepEqual(d.series.map((s) => [s.name, s.slot]), [["Ash", 0], ["Cedar", 2], ["Shared (install-wide)", 3], ["A family since removed", 4]]);
});

test("more than eight: the seven largest keep a hue each, the rest are summed as Other", () => {
  const learners = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`l${String(i).padStart(2, "0")}`, `Learner ${i}`]));
  const rows = Object.keys(learners).map((id, i) => row({ learnerId: id, provider: "elevenlabs", kind: "speech", characters: (i + 1) * 10 }));
  const { series, points } = chartData(rows, { measure: "elevenChars", split: "learner", every: "day", from: "2026-12-14", to: "2026-12-14", names: { ...NAMES, learners } });
  assert.equal(series.length, MAX_SERIES);
  assert.deepEqual(series.map((s) => s.slot), [0, 1, 2, 3, 4, 5, 6, -1]);
  assert.deepEqual(series.at(-1), { id: OTHER, name: "Other (4)", slot: -1, total: 10 + 20 + 30 + 40 });
  assert.equal(series[0].name, "Learner 4", "the largest seven, in the install's own order");
  assert.equal(points[0][OTHER], 100);
  assert.equal(points[0].total, 660);
});

test("weeks and months are days summed; an hourly chart puts a day's row at midnight", () => {
  const rows = [row({ t: "2026-11-30", costUsd: 1 }), row({ t: "2026-12-06", costUsd: 2 }), row({ t: "2026-12-07", costUsd: 4 })];
  const o = { measure: "claudeUsd", split: "total", from: "2026-11-30", to: "2026-12-07", names: NAMES };
  assert.deepEqual(chartData(rows, { ...o, every: "week" }).points.map((p) => [p.key, p.total]), [["2026-11-30", 3], ["2026-12-07", 4]]);
  assert.deepEqual(chartData(rows, { ...o, every: "month" }).points.map((p) => [p.key, p.total]), [["2026-11", 1], ["2026-12", 6]]);
  const hours = chartData([row({ t: "2026-12-07T09", costUsd: 1 }), row({ t: "2026-12-07T09", costUsd: 2, familyId: "f1" })], { ...o, every: "hour", from: "2026-12-07", nowHour: "2026-12-07T10" });
  assert.equal(hours.points.length, 11);
  assert.equal(hours.points[9].total, 3);
  assert.equal(hours.points[9].label, "9 AM");
});
