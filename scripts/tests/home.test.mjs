// Home (web/src/components/HomeView.tsx, ld-h47.3): the words of its
// Practice card, and when a page load lands on Go instead (a session this
// browser keeps that is still going). Node strips the TS types.
//   node --test scripts/tests/home.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { practiceLine } from "../../web/src/home.ts";
import { LIVE_MAX_AGE_MS, goingOn, parseLive } from "../../web/src/liveSession.ts";

test("the Practice card says what is due first, else what is new, else where phrases come from", () => {
  assert.equal(practiceLine({ due: 12, new: 3 }), "12 phrases due for review, and new ones to learn.");
  assert.equal(practiceLine({ due: 1, new: 0 }), "1 phrase due for review.");
  assert.equal(practiceLine({ due: 1200, new: 0 }), "1,200 phrases due for review.");
  assert.equal(practiceLine({ due: 0, new: 1 }), "1 new phrase to learn.");
  assert.equal(practiceLine({ due: 0, new: 40 }), "40 new phrases to learn.");
  assert.equal(practiceLine({ due: 0, new: 0 }), "Nothing is due right now. Phrases come from the scenes you play.");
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
