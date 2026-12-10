// The scene's text size (ld text-size): a kept choice per language profile,
// read back defensively, and growing in order.
import assert from "node:assert/strict";
import { test } from "node:test";
import { TEXT_SIZES, readTextSize, textScale } from "../../web/src/textSize.ts";
import { PREFS } from "../../web/shared/prefs.ts";

test("text size: kept on the server per language, unknown values read as Normal, sizes grow", () => {
  assert.ok(PREFS["text-size"], "kept on the server per language, not in localStorage alone");
  assert.equal(PREFS["text-size"].rule, "latest");
  assert.ok(PREFS["hints-size"], "the phrase hints have their own size");
  for (const s of TEXT_SIZES) assert.equal(readTextSize(s.id), s.id);
  for (const bad of [null, undefined, "", "huge", "LARGE", "1.3"]) assert.equal(readTextSize(bad), "normal", String(bad));
  assert.equal(textScale("normal"), 1);
  const scales = TEXT_SIZES.map((s) => s.scale);
  assert.deepEqual([...scales].sort((a, b) => a - b), scales, "in order");
  assert.ok(new Set(scales).size === scales.length);
});

test("text size: a learner's line scales its non-Latin runs only", async () => {
  const { scaledRuns } = await import("../../web/src/textSize.ts");
  const join = (t) => scaledRuns(t).map((r) => (r.scaled ? `[${r.text}]` : r.text)).join("");
  assert.equal(join("我要一碗牛肉面。"), "[我要一碗牛肉面。]");
  assert.equal(join("How do I say 你好！ again?"), "How do I say [你好！] again?");
  assert.equal(join("Can you repeat that?"), "Can you repeat that?");
  assert.equal(join("Quiero un café, por favor."), "Quiero un café, por favor.");
  assert.equal(join("我要 two 碗"), "[我要] two [碗]");
  assert.equal(join("Привет, как дела?"), "[Привет, как дела?]");
});
