// A scene's playback speed (ld-j5q): a kept choice per language profile,
// read back defensively, and multiplied with a slow piece's own rate.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SCENE_SPEEDS, clipRate, readSceneSpeed } from "../../web/src/sceneSpeed.ts";
import { PREFS } from "../../web/shared/prefs.ts";

test("scene speed: kept per language, unknown values play at 1×", () => {
  assert.ok(PREFS["scene-speed"], "kept on the server per language, not in localStorage alone");
  for (const s of SCENE_SPEEDS) assert.equal(readSceneSpeed(String(s)), s);
  for (const bad of [null, undefined, "", "fast", "2", "0.5", "NaN"]) assert.equal(readSceneSpeed(bad), 1, String(bad));
  assert.ok(SCENE_SPEEDS.includes(1));
  assert.deepEqual([...SCENE_SPEEDS].sort((a, b) => a - b), [...SCENE_SPEEDS], "in order");
});

test("scene speed: a clip's rate is the speed times its own, within what browsers play", () => {
  assert.equal(clipRate(1, undefined), 1);
  assert.equal(clipRate(0.75, undefined), 0.75);
  assert.equal(clipRate(1, 0.8), 0.8, "a slow piece the voice couldn't slow");
  assert.equal(clipRate(0.75, 0.8), 0.6);
  assert.equal(clipRate(1.3, 0.8), 1.04);
  assert.equal(clipRate(0.75, 0.5), 0.5, "never below 0.5");
  assert.equal(clipRate(1, 0), 1, "a nonsense own rate is ignored");
  assert.equal(clipRate(1, NaN), 1);
});
