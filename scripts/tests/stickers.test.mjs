// Kids stickers' pure rules (scripts/stickers.mjs, docs/DATA.md §Stickers
// and the grown-up PIN): the day and its 4 a.m. rollover, the cap, what a
// session and a finish need, the watermark, the words' order and a pile's
// count as a sum over the ledger.
//   node --test scripts/tests/stickers.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DAILY_EARNING_LESSONS, GAME_STICKERS, SESSION_STICKERS, chooseStickerWords, creditable, gameWords, learnerDay, lessonEarns, pileCounts, readAdd, readFinish,
  readNote, readPlace, roundsNeeded, sessionCounts,
} from "../stickers.mjs";

test("the learner's day rolls over at 4 a.m. in the zone the offset names", () => {
  // 03:59 at UTC-7 is still yesterday; 04:00 is today.
  assert.equal(learnerDay("2026-11-29T10:59:00Z", -420), "2026-11-28");
  assert.equal(learnerDay("2026-11-29T11:00:00Z", -420), "2026-11-29");
  // UTC: the same rule without a shift.
  assert.equal(learnerDay("2026-11-29T03:59:59Z", 0), "2026-11-28");
  assert.equal(learnerDay("2026-11-29T04:00:00Z", 0), "2026-11-29");
  // Ahead of UTC: 23:30 UTC is 08:30 the next day at UTC+9.
  assert.equal(learnerDay("2026-11-29T23:30:00Z", 540), "2026-11-30");
  // A nonsense offset is UTC (readUtcOffset).
  assert.equal(learnerDay("2026-11-29T04:00:00Z", 99999), "2026-11-29");
});

test("the first three earning lessons of a day earn; the rest earn nothing and say so", () => {
  assert.equal(DAILY_EARNING_LESSONS, 3);
  assert.deepEqual(lessonEarns("session", 0), { earn: SESSION_STICKERS, capped: false });
  assert.deepEqual(lessonEarns("game", 2), { earn: GAME_STICKERS, capped: false });
  assert.deepEqual(lessonEarns("game", 3), { earn: 0, capped: true });
  assert.deepEqual(lessonEarns("session", 7), { earn: 0, capped: true });
  assert.equal(SESSION_STICKERS, 3);
  assert.equal(GAME_STICKERS, 2);
});

test("a session counts with three lines said; blank ones don't", () => {
  assert.equal(sessionCounts(["hallo", "ja", "danke"]), true);
  assert.equal(sessionCounts(["hallo", " ", null, "ja"]), false);
  assert.equal(sessionCounts([]), false);
});

test("a finish needs the game's rounds, held to 4..8: the page can't ask for fewer than four", () => {
  assert.equal(roundsNeeded(8), 8);
  assert.equal(roundsNeeded(5), 5);
  assert.equal(roundsNeeded(2), 4);
  assert.equal(roundsNeeded(1), 4);
  assert.equal(roundsNeeded(30), 8);
  assert.equal(roundsNeeded("8"), 8);
  assert.equal(roundsNeeded(undefined), 8);
});

test("creditable: above the watermark, inside the hour, the latest eight; the watermark passes old ones once", () => {
  const now = new Date("2026-11-29T12:00:00Z");
  const at = (min) => new Date(now.getTime() - min * 60_000);
  const rows = [
    { id: 5, reviewedAt: at(200), rating: 3, phraseId: "old" },
    ...Array.from({ length: 10 }, (_, i) => ({ id: 10 + i, reviewedAt: at(10 - i), rating: i % 2 ? 3 : 1, phraseId: `p${i}` })),
  ];
  const a = creditable(rows, { watermark: 0, now });
  assert.deepEqual(a.credited.map((r) => r.id), [12, 13, 14, 15, 16, 17, 18, 19]);
  assert.equal(a.through, 19);
  // Past the watermark nothing is credited again.
  assert.deepEqual(creditable(rows, { watermark: 19, now }).credited, []);
  // Only old answers above it: none credited, and the watermark moves past them.
  const b = creditable([{ id: 30, reviewedAt: at(120), rating: 3, phraseId: "x" }], { watermark: 19, now });
  assert.deepEqual(b.credited, []);
  assert.equal(b.through, 30);
  // maxAbove (the caller read only the window) still moves it.
  assert.equal(creditable([], { watermark: 19, maxAbove: 44, now }).through, 44);
  // Nothing at all: it stays.
  assert.equal(creditable([], { watermark: 7, now }).through, 7);
});

test("a game's words: right answers first (latest first), then the rest, each once", () => {
  const credited = [
    { rating: 1, phraseId: "a" },
    { rating: 3, phraseId: "b" },
    { rating: 3, phraseId: "c" },
    { rating: 1, phraseId: "b" },
  ];
  assert.deepEqual(gameWords(credited), ["c", "b", "a"]);
});

test("chooseStickerWords: the lesson's new words, then other new words, then repeats; never twice", () => {
  const bank = ["a", "b", "c", "d", "e"].map((phraseId) => ({ phraseId }));
  const inBook = new Map([["a", 2], ["d", 1]]);
  const pick = (o) => chooseStickerWords({ bank, inBook, seed: "s", ...o }).map((x) => x.phraseId);
  // a is the lesson's but in the book: c (lesson, new) first, then the others new (b, e), then a.
  const three = pick({ lessonWords: ["a", "c"], count: 3 });
  assert.equal(three[0], "c");
  assert.deepEqual(new Set(three.slice(1)), new Set(["b", "e"]));
  const all = pick({ lessonWords: ["a", "c"], count: 9 });
  assert.equal(all.length, 5, "never more than the bank, never one twice");
  assert.deepEqual(all.slice(3), ["a", "d"], "repeats: the lesson's own first, then the rest by fewest held");
  // A word not in the bank (no picture a child may see) is never chosen.
  assert.deepEqual(pick({ lessonWords: ["zzz"], count: 1 }).length, 1);
  assert.ok(!pick({ lessonWords: ["zzz"], count: 5 }).includes("zzz"));
  // The same seed picks the same; an empty bank picks nothing.
  assert.deepEqual(pick({ count: 2 }), pick({ count: 2 }));
  assert.deepEqual(chooseStickerWords({ bank: [], count: 3 }), []);
});

test("a pile's count is a sum over the ledger", () => {
  const moves = [
    { fromPile: null, toPile: "waiting" },
    { fromPile: null, toPile: "waiting" },
    { fromPile: null, toPile: "waiting" },
    { fromPile: "waiting", toPile: "build" },
    { fromPile: "waiting", toPile: "jar" },
    { fromPile: "build", toPile: "jar" },
    { fromPile: "jar", toPile: "removed" },
  ];
  assert.deepEqual(pileCounts(moves), { waiting: 1, build: 0, jar: 1, removed: 1, spent: 0 });
});

test("the bodies: place, finish, add and a note", () => {
  assert.deepEqual(readPlace({ where: "jar" }), { value: "jar" });
  assert.ok(readPlace({ where: "waiting" }).error);
  assert.ok(readPlace(null).error);
  assert.deepEqual(readFinish({ submitId: "abcdefgh12", rounds: 8, tz: -420 }), { value: { submitId: "abcdefgh12", rounds: 8, utcOffsetMinutes: -420 } });
  assert.ok(readFinish({ submitId: "short", rounds: 8 }).error);
  assert.ok(readFinish({ submitId: "abcdefgh12", rounds: 0 }).error);
  assert.deepEqual(readAdd({ count: 2, note: "  for  tidying up " }), { value: { count: 2, where: "waiting", note: "for tidying up" } });
  assert.ok(readAdd({ count: 11 }).error);
  assert.ok(readAdd({ count: 1, where: "removed" }).error);
  assert.ok(readNote("x".repeat(121)).error);
  assert.deepEqual(readNote(""), { value: null });
});
