// The scene's text size (ld text-size): a kept choice per language profile,
// read back defensively, and growing in order.
import assert from "node:assert/strict";
import { test } from "node:test";
import { TEXT_SIZES, readTextSize, textScale } from "../../web/src/textSize.ts";
import { PREFS } from "../../web/shared/prefs.ts";

test("text size: kept on the server per language, unknown values read as Normal, sizes grow", () => {
  assert.ok(PREFS["text-size"], "kept on the server per language, not in localStorage alone");
  assert.equal(PREFS["text-size"].rule, "latest");
  for (const s of TEXT_SIZES) assert.equal(readTextSize(s.id), s.id);
  for (const bad of [null, undefined, "", "huge", "LARGE", "1.3"]) assert.equal(readTextSize(bad), "normal", String(bad));
  assert.equal(textScale("normal"), 1);
  const scales = TEXT_SIZES.map((s) => s.scale);
  assert.deepEqual([...scales].sort((a, b) => a - b), scales, "in order");
  assert.ok(new Set(scales).size === scales.length);
});
