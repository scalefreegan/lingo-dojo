// Who has the floor in a voice session (web/src/playback.ts, ld-2w2): a
// replay never costs a reply, and the status says who is doing what.
//   node --test scripts/tests/playback.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { SLOW_SECS, clipKey, floor, nextAfterReplay, restOf, sessionStatus, tellWhile, until, within } from "../../web/src/playback.ts";

const tick = () => new Promise((r) => setTimeout(r, 0));

/** A made-up reply whose lines each last until `heard()`. */
function reply(lines) {
  const log = [];
  let heard = () => {};
  const d = { idx: 2, next: 0 };
  const play = async (from, cut) => {
    for (let i = from; i < lines; i++) {
      d.next = i;
      log.push(i);
      const done = await until(new Promise((r) => (heard = () => r(true))), cut);
      if (!done) return;
      d.next = i + 1;
    }
  };
  return { d, log, play, heard: async () => (heard(), await tick()) };
}

test("a replay borrows the floor: the reply goes on from the line it cut", async () => {
  const f = floor();
  const r = reply(3);
  let over = false;
  const done = f.deliver(r.d, new AbortController().signal, r.play).then(() => (over = true));
  await tick();
  await r.heard();
  assert.deepEqual(r.log, [0, 1]);
  const t = f.take();
  await tick();
  assert.equal(f.replaying, true);
  assert.deepEqual(r.log, [0, 1], "nothing of the reply plays under the replay");
  assert.equal(t.release(), true);
  await tick();
  assert.deepEqual(r.log, [0, 1, 1]);
  await r.heard();
  await r.heard();
  await done;
  assert.equal(over, true);
  assert.deepEqual(r.log, [0, 1, 1, 2]);
  assert.equal(f.delivery, null);
});

test("a reply that arrives during a replay waits for it, and for one that takes over from it", async () => {
  const f = floor();
  const first = f.take();
  const r = reply(1);
  const done = f.deliver(r.d, new AbortController().signal, r.play);
  await tick();
  const second = f.take();
  assert.equal(first.signal.aborted, true);
  assert.equal(first.release(), false, "the first no longer has it to give back");
  await tick();
  assert.deepEqual(r.log, []);
  second.release();
  await tick();
  assert.deepEqual(r.log, [0]);
  await r.heard();
  await done;
});

test("talking wins: the turn's signal ends a waiting or playing reply, and clear() the replay", async () => {
  for (const replaying of [true, false]) {
    const f = floor();
    const r = reply(2);
    const c = new AbortController();
    const done = f.deliver(r.d, c.signal, r.play);
    await tick();
    const t = replaying ? f.take() : null;
    c.abort();
    f.clear();
    await done;
    assert.equal(t?.signal.aborted ?? true, true);
    assert.equal(f.replaying, false);
    assert.equal(f.delivery, null);
    assert.deepEqual(r.log, [0]);
    assert.deepEqual(restOf(r.d, 2, "stopped"), { idx: 2, line: 0, why: "stopped" });
  }
});

test("a line that fails ends the delivery at that line", async () => {
  const f = floor();
  const d = { idx: 1, next: 0 };
  await assert.rejects(f.deliver(d, new AbortController().signal, async () => {
    d.next = 1;
    throw new Error("no voice");
  }), /no voice/);
  assert.equal(f.delivery, null);
  assert.deepEqual(restOf(d, 3, "failed"), { idx: 1, line: 1, why: "failed" });
});

test("only replaying the next unheard line counts as hearing it", () => {
  const at = { idx: 4, next: 1 };
  assert.equal(nextAfterReplay(at, 4, 1), 2);
  assert.equal(nextAfterReplay(at, 4, 0), 1, "an earlier line");
  assert.equal(nextAfterReplay(at, 4, 3), 1, "a later one: line 1 and 2 are still to come");
  assert.equal(nextAfterReplay(at, 2, 1), 1, "another reply's");
  assert.equal(restOf({ idx: 4, next: 2 }, 2, "stopped"), null);
  assert.equal(restOf(null, 2, "stopped"), null);
});

test("until and within: a hung call never holds the session", async () => {
  const c = new AbortController();
  const p = until(new Promise(() => {}), c.signal);
  c.abort();
  assert.equal(await p, null);
  const hung = (signal) => new Promise((_, no) => signal.addEventListener("abort", () => no(new DOMException("aborted", "AbortError"))));
  await assert.rejects(within(hung, 5, "too slow", new AbortController().signal), /too slow/);
  const c2 = new AbortController();
  const q = within(hung, 5000, "too slow", c2.signal);
  c2.abort();
  await assert.rejects(q, { name: "AbortError" });
  assert.equal(await within(async () => 7, 5000, "too slow", new AbortController().signal), 7);
});

const base = { phase: "idle", voice: "audible", replaying: false, kids: false, secs: 0 };

test("every state reads differently, in words and in shape", () => {
  const states = [
    { phase: "opening" },
    { phase: "recording" },
    { phase: "transcribing" },
    { phase: "thinking" },
    ...["more", "finding", "making", "audible", "paused", "blocked"].map((voice) => ({ phase: "speaking", voice })),
    { replaying: true },
  ];
  for (const kids of [false, true]) {
    const texts = states.map((s) => sessionStatus({ ...base, ...s, kids }).text);
    assert.equal(new Set(texts).size, states.length);
  }
  assert.equal(sessionStatus(base), null);
});

test("Mochi talks only while something can be heard", () => {
  const mood = (s) => sessionStatus({ ...base, phase: "speaking", ...s }).mood;
  assert.equal(mood({}), "talking");
  for (const voice of ["more", "finding", "making"]) assert.equal(mood({ voice }), "thinking");
  for (const voice of ["paused", "blocked"]) assert.equal(mood({ voice }), "idle");
  assert.equal(mood({ phase: "recording" }), "listening");
});

test("a held voice has a button; a replay over a paused reply says so too", () => {
  for (const voice of ["paused", "blocked"]) {
    assert.ok(sessionStatus({ ...base, phase: "speaking", voice }).resume);
    assert.ok(sessionStatus({ ...base, replaying: true, voice }).resume);
  }
});

test("the seconds are shown, never announced; a slow voice says you can go on", () => {
  const at = (secs, o = {}) => sessionStatus({ ...base, phase: "speaking", voice: "making", secs, ...o });
  assert.match(at(3).text, /3s/);
  assert.equal(at(3).say, at(5).say);
  assert.equal(at(3).say, at(SLOW_SECS).say);
  assert.doesNotMatch(at(SLOW_SECS - 1).text, /slow/);
  assert.match(at(SLOW_SECS).text, /slow/);
  assert.equal(at(0, { voice: "audible" }).say, "", "a voice speaks for itself");
});

test("a replay over a turn on its way never promises Talk, which waits then", () => {
  const text = (phase, voice) => sessionStatus({ ...base, phase, voice, replaying: true, secs: SLOW_SECS }).text;
  for (const phase of ["thinking", "transcribing"]) {
    assert.equal(text(phase, "paused"), "Paused.");
    assert.match(text(phase, "making"), /it's slow$/);
  }
  for (const phase of ["idle", "speaking"]) {
    assert.match(text(phase, "paused"), /say the next thing/);
    assert.match(text(phase, "making"), /you can go on/);
  }
});

test("a clip is named by its words and voice, not only its place", () => {
  const ask = { speaker: "narrator", gender: "female", text: "hola", locale: "es-MX", lang: "target", voice: "a", fallback: "x", provider: "elevenlabs" };
  const key = clipKey("2:0:0", ask);
  assert.equal(clipKey("2:0:0", { ...ask }), key, "asked again, the same clip");
  assert.equal(clipKey("2:0:0", { ...ask, fallback: "y" }), key);
  for (const other of [{ text: "adiós" }, { voice: "b" }, { pace: "slow" }, { lang: "native" }, { speaker: "character" }, { gender: "male" }, { locale: "es-ES" }, { provider: "azure" }]) assert.notEqual(clipKey("2:0:0", { ...ask, ...other }), key, JSON.stringify(other));
  assert.notEqual(clipKey("2:1:0", ask), key);
});

test("a silent wait is told even when it began under the last clip's tail, and not after", async () => {
  let tail = true;
  let told = 0;
  const tell = () => {
    if (!tail) told++;
  };
  let done = () => {};
  const p = tellWhile(new Promise((r) => (done = r)), tell, 5);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(told, 0);
  tail = false;
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(told > 0);
  done("clip");
  assert.equal(await p, "clip");
  const after = told;
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(told, after);
  await assert.rejects(tellWhile(Promise.reject(new Error("no voice")), tell, 5), /no voice/);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(told, after, "cleaned up after a failure too");
});

test("a replay says where it goes back to", () => {
  const text = (phase) => sessionStatus({ ...base, phase, replaying: true }).text;
  assert.doesNotMatch(text("idle"), /back/);
  assert.match(text("speaking"), /back to the scene/);
  assert.match(text("thinking"), /back to the scene/);
});
