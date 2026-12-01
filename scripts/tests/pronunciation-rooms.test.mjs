// The room-echo measurement's signal helpers (scripts/pronunciation-rooms.mjs):
// checked on synthesized signals only, no survey files, no recordings.
import test from "node:test";
import assert from "node:assert/strict";
import { bucketOf, convolve, fromDirect, placeOf, quickestFallMs, rt60 } from "../pronunciation-rooms.mjs";

const RATE = 16_000;

// A seeded generator, so a failure reproduces.
function noise(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32 - 0.5;
  };
}

// Exponentially decaying noise falling 60 dB in `t60` seconds: a room whose
// reverberation time is known.
function decay(t60, seconds = 2, seed = 1) {
  const r = noise(seed);
  const k = Math.log(1000) / t60; // amplitude falls 1000x (60 dB) in t60
  return Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => r() * Math.exp(-k * (i / RATE)));
}

test("convolve agrees with direct convolution, cut to the signal's length", () => {
  const r = noise(7);
  const x = Float32Array.from({ length: 300 }, r);
  const ir = Float32Array.from({ length: 70 }, r);
  const got = convolve(x, ir);
  assert.equal(got.length, x.length);
  for (let n = 0; n < x.length; n++) {
    let want = 0;
    for (let k = 0; k < ir.length && k <= n; k++) want += x[n - k] * ir[k];
    assert.ok(Math.abs(got[n] - want) < 1e-5, `sample ${n}: ${got[n]} vs ${want}`);
  }
});

test("fromDirect starts at the loudest sample and makes it 1", () => {
  const out = fromDirect(Float32Array.from([0.01, -0.02, 0.5, 0.25, -0.1]));
  assert.deepEqual(Array.from(out).map((v) => +v.toFixed(6)), [1, 0.5, -0.2]);
  // A negative direct sound comes out with its magnitude 1 (its sign flips
  // the whole response, which leaves its echo the same).
  assert.equal(Math.abs(fromDirect(Float32Array.from([0, -0.4, 0.2]))[0]), 1);
});

test("rt60 recovers a known reverberation time, null with nothing to fit", () => {
  for (const t of [0.2, 0.5, 1.0]) {
    const got = rt60(decay(t, 3));
    assert.ok(Math.abs(got - t) < 0.05 * t, `${t} s read as ${got}`);
  }
  // Silence has no decay; a lone click falls past -25 dB within one sample.
  assert.equal(rt60(new Float32Array(RATE)), null);
  assert.equal(rt60(Float32Array.from([1, 0, 0, 0])), null);
});

test("rooms are bucketed by reverberation time, and places read from file names", () => {
  assert.equal(bucketOf(0.1), "dry");
  assert.equal(bucketOf(0.3), "mid");
  assert.equal(bucketOf(0.6), "live");
  assert.equal(placeOf("h010_Livingroom_31txts.wav"), "Livingroom");
  assert.equal(placeOf("readme.txt"), null);
});

test("quickestFallMs: a dry burst falls fast, the same bursts in a live room slowly", () => {
  // Three bursts of noise with silence between, like syllables with pauses.
  const r = noise(3);
  const x = new Float32Array(RATE * 2);
  for (const start of [0.2, 0.8, 1.4]) for (let i = 0; i < 0.25 * RATE; i++) x[Math.round(start * RATE) + i] = r();
  const dry = quickestFallMs(x);
  const wet = quickestFallMs(convolve(x, fromDirect(decay(1.0, 1, 9))));
  assert.ok(dry !== null && dry < 50, `dry ${dry}`);
  assert.ok(wet === null || wet > dry * 3, `wet ${wet} vs dry ${dry}`);
  assert.equal(quickestFallMs(new Float32Array(100)), null);
});
