// Practice's kept choices, shared by the Practice tab and Home's card
// (ld-o5a): read defensively, every drill the picker offers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PRACTICE, PRACTICE_LENGTHS, PRACTICE_MODES, readPracticePrefs } from "../../web/src/practicePrefs.ts";
import { practiceAsk } from "../../web/src/home.ts";

test("practice prefs: kept choices read back, anything else is the default", () => {
  assert.deepEqual(readPracticePrefs(JSON.stringify({ length: 20, mode: "speak", direction: "produce" })), { length: 20, mode: "speak", direction: "produce" });
  for (const bad of [null, "", "{", "[]", JSON.stringify({ length: 7, mode: "karaoke", direction: "up" })]) assert.deepEqual(readPracticePrefs(bad), DEFAULT_PRACTICE, String(bad));
  assert.deepEqual(readPracticePrefs(JSON.stringify({ mode: "pictures" })), { ...DEFAULT_PRACTICE, mode: "pictures" });
  assert.ok(PRACTICE_MODES.some((m) => m.value === "pictures") && PRACTICE_MODES.some((m) => m.value === "mixed"));
  assert.deepEqual([...PRACTICE_LENGTHS], [5, 10, 20]);
});

test("practice prefs: Home counts the drill the card picked, none for the picture game", () => {
  for (const m of PRACTICE_MODES) {
    const ask = practiceAsk(JSON.stringify({ mode: m.value, direction: "recognize" }));
    if (m.value === "pictures") assert.equal(ask, null);
    else assert.deepEqual(ask, { mode: m.value, direction: "recognize" });
  }
});

test("practice prefs: Start practice from Home starts only when it would get cards", async () => {
  const { startsOnArrival } = await import("../../web/src/practicePrefs.ts");
  const base = { mode: "flashcards", ready: 3, blocked: false, clozeWaiting: 0 };
  assert.equal(startsOnArrival(base), true);
  assert.equal(startsOnArrival({ ...base, ready: 0 }), false, "nothing ready: the start screen says why");
  assert.equal(startsOnArrival({ ...base, blocked: true }), false, "a setup that can't run the drill");
  assert.equal(startsOnArrival({ ...base, mode: "pictures" }), false, "the picture game decides for itself");
  assert.equal(startsOnArrival({ ...base, mode: "cloze", ready: 0, clozeWaiting: 4 }), true, "a start writes the waiting sentences");
  assert.equal(startsOnArrival({ ...base, mode: "cloze", ready: 0, clozeWaiting: 4, clozeHeld: true }), false, "today's writing used or under way");
  assert.equal(startsOnArrival({ ...base, mode: "speak", ready: 0, clozeWaiting: 2 }), false, "only gap drills write sentences");
});
