// Home (web/src/components/HomeView.tsx, ld-h47.3): the words of its
// Practice card, and when a page load lands on Go instead (a session this
// browser keeps that is still going). Node strips the TS types.
//   node --test scripts/tests/home.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { inClosingPart, practiceAsk, practiceLine } from "../../web/src/home.ts";
import { LIVE_MAX_AGE_MS, goingOn, parseLive } from "../../web/src/liveSession.ts";

const stats = (due, fresh, left = { new: 20, reviews: 100 }) => ({ due, new: fresh, left });

test("the Practice card says what a session started now would ask, within the day's limits", () => {
  assert.equal(practiceLine(stats(12, 3)), "15 cards ready: 12 to review, 3 new.");
  assert.equal(practiceLine(stats(1, 0)), "1 card ready to review.");
  assert.equal(practiceLine(stats(0, 1)), "1 new card ready to learn.");
  assert.equal(practiceLine(stats(0, 40)), "20 new cards ready to learn.", "never more new cards than today has left");
  assert.equal(practiceLine(stats(1500, 0, { new: 20, reviews: 1200 })), "1,200 cards ready to review.");
});

test("with nothing to ask it says why, as the Practice tab does", () => {
  assert.equal(practiceLine(stats(0, 0)), "Nothing to practice yet. Phrases come from the scenes you play.");
  // The bank has new cards, but today's are done: Home must not promise them.
  assert.equal(practiceLine(stats(0, 40, { new: 0, reviews: 100 })), "Nothing is due right now, and today's new cards are done.");
  assert.equal(practiceLine(stats(5, 40, { new: 0, reviews: 0 })), "Today's limit is reached. More after 4 a.m.");
  assert.equal(practiceLine(stats(0, 3), 3), "3 new cards ready to learn.", "a sentence waiting doesn't hide cards that are ready");
  assert.equal(practiceLine(stats(0, 0), 4), "No sentence is ready yet.");
});

test("Home counts the drill the Practice tab will open on", () => {
  assert.deepEqual(practiceAsk(null), { mode: "flashcards", direction: "mixed" });
  assert.deepEqual(practiceAsk(JSON.stringify({ length: 10, mode: "listening", direction: "produce" })), { mode: "listening", direction: "produce" });
  assert.deepEqual(practiceAsk(JSON.stringify({ mode: "nonsense", direction: 7 })), { mode: "flashcards", direction: "mixed" });
  assert.deepEqual(practiceAsk("{"), { mode: "flashcards", direction: "mixed" });
  // The picture game has no card counts: no sentence, no read.
  assert.equal(practiceAsk(JSON.stringify({ mode: "pictures" })), null);
});

const NOW = 1_800_000_000_000;
const kept = (extra = {}, now = NOW) =>
  parseLive(JSON.stringify({ v: 1, at: NOW - 60_000, entries: [{ role: "master", lines: [{ speaker: "narrator", gender: "female", text: "Hola." }] }], plan: [], conversation: null, ...extra }), "G", now);

test("a page load lands on Go only for a kept session that is still going", () => {
  assert.equal(goingOn(kept()), true);
  // Its recap is in History: Home, not the Go tab.
  assert.equal(goingOn(kept({ ended: true })), false);
  // Left longer than a session lasts.
  assert.equal(goingOn(kept({}, NOW + LIVE_MAX_AGE_MS)), false);
  // Nothing kept, or not a session.
  assert.equal(goingOn(null), false);
  assert.equal(goingOn(parseLive("{", "G", NOW)), false);
});

test("the Go tab offers to end the scene only in the plan's closing part", () => {
  const plan = [{ id: "intro", kind: "intro" }, { id: "scene", kind: "scene" }, { id: "debrief:a", kind: "debrief" }, { id: "debrief:b", kind: "debrief" }];
  assert.equal(inClosingPart(plan, "debrief:b"), true);
  assert.equal(inClosingPart(plan, "debrief:a"), false, "a debrief still to come");
  assert.equal(inClosingPart(plan, "scene"), false);
  assert.equal(inClosingPart(plan, null), false);
  assert.equal(inClosingPart([], null), false);
  assert.equal(inClosingPart([{ id: "scene", kind: "scene" }, { id: "ending:x", kind: "ending" }], "ending:x"), true, "a kids ending");
  assert.equal(inClosingPart([{ id: "scene", kind: "scene" }], "scene"), false, "a scene alone is its last part from the start");
});
