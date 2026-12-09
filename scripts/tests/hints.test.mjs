// Phrase hints (web/src/hints.ts, ld-uvj): which of a session's glosses are
// kept in view beside the conversation. Node strips the TS types.
//   node --test scripts/tests/hints.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_HINTS, hintsOn, sessionHints } from "../../web/src/hints.ts";
import { PREFS } from "../../web/shared/prefs.ts";

const plan = [
  { id: "intro", title: "Introduction", kind: "intro" },
  { id: "warmup:vocab", title: "Key phrases", kind: "warmup" },
  { id: "practice:vocab", title: "Try them", kind: "practice" },
  { id: "scene", title: "Taxi across town", kind: "scene" },
];
const master = (stage, ...glosses) => ({ role: "master", lines: [], ...(stage ? { stage } : {}), glosses: glosses.map(([term, meaning]) => ({ term, meaning })) });
const me = (text) => ({ role: "learner", text });
const terms = (hints) => hints.map((h) => h.term);

test("a warm-up's short sentences are hints; the scene's sentences are only translations", () => {
  const hints = sessionHints(
    [
      master("warmup:vocab", ["A esta dirección, por favor", "To this address, please"], ["¿Cuánto tiempo tarda?", "How long will it take?"]),
      me("a esta dirección, por favor"),
      master("scene", ["¡Claro que sí! Súbase, que ya nos vamos al centro ahora mismo", "Of course! Hop in"], ["Súbase", "Hop in"], ["¿Adónde lo llevo hoy, joven?", "Where am I taking you today?"]),
    ],
    plan,
    "es-MX",
  );
  assert.deepEqual(terms(hints), ["A esta dirección, por favor", "¿Cuánto tiempo tarda?", "Súbase"]);
  assert.deepEqual(hints.map((h) => h.part), ["warmup:vocab", "warmup:vocab", "scene"]);
});

test("a turn with no STAGE line stays in the part before it, or goes where a jump sent it", () => {
  const long = ["Quisiera ir al aeropuerto, por favor", "I'd like to go to the airport, please"];
  assert.deepEqual(terms(sessionHints([master("warmup:vocab"), me("ok"), master(null, long)], plan, "es")), [long[0]]);
  assert.deepEqual(terms(sessionHints([master("scene"), me("[jump] practice:vocab"), master(null, long)], plan, "es")), [long[0]]);
  assert.deepEqual(terms(sessionHints([master(null, long)], plan, "es")), [], "before any part is named, only words");
});

test("the first wording of a term wins, and a very long gloss is never a hint", () => {
  const hints = sessionHints(
    [
      master("warmup:vocab", ["la cuenta", "the bill"], ["Uno dos tres cuatro cinco seis siete ocho nueve", "too long to glance at"]),
      master("scene", ["La cuenta", "the check"]),
    ],
    plan,
    "es",
  );
  assert.deepEqual(hints.map((h) => [h.term, h.meaning]), [["la cuenta", "the bill"]]);
});

test("words are counted by the language's own rules, and the reading is kept", () => {
  const hints = sessionHints([{ role: "master", stage: "scene", glosses: [{ term: "銀行", meaning: "bank", reading: "yín háng" }, { term: "請問最近的銀行在哪裡", meaning: "Excuse me, where is the nearest bank?" }] }], plan, "zh-TW");
  assert.deepEqual(hints.map((h) => [h.term, h.reading]), [["銀行", "yín háng"]]);
});

test("a long list drops the scene's oldest words first, never what the warm-up taught", () => {
  const entries = [master("warmup:vocab", ["la cuenta, por favor", "the bill, please"]), ...Array.from({ length: MAX_HINTS + 5 }, (_, i) => master("scene", [`palabra${i}`, `word ${i}`]))];
  const hints = sessionHints(entries, plan, "es");
  assert.equal(hints.length, MAX_HINTS);
  assert.deepEqual(terms(hints).slice(0, 2), ["la cuenta, por favor", "palabra6"]);
  assert.equal(terms(hints).at(-1), `palabra${MAX_HINTS + 4}`);
});

test("past the cap in taught phrases alone, the oldest of those go; odd entries don't throw", () => {
  const entries = Array.from({ length: MAX_HINTS + 2 }, (_, i) => master("warmup:vocab", [`frase ${i}`, `phrase ${i}`]));
  const hints = sessionHints([...entries, master("scene", ["vale", "ok"])], plan, "es");
  assert.equal(hints.length, MAX_HINTS);
  assert.deepEqual([terms(hints)[0], terms(hints).at(-1)], ["frase 2", `frase ${MAX_HINTS + 1}`], "the scene's word went first, then the two oldest phrases");
  // A restored session: a master turn with no glosses, a learner entry with no text.
  assert.deepEqual(sessionHints([{ role: "learner" }, { role: "master", lines: [] }, master("scene", ["vale", "ok"])], [], null).map((h) => h.term), ["vale"]);
});

test("on for an adult until turned off; off for a kids learner until turned on", () => {
  assert.equal(hintsOn(null, "adult"), true);
  assert.equal(hintsOn("off", "adult"), false);
  assert.equal(hintsOn(null, "kids"), false);
  assert.equal(hintsOn("on", "kids"), true);
  assert.equal(hintsOn("garbage", "adult"), true, "anything else in storage is no choice");
  assert.ok(PREFS["phrase-hints"], "kept on the server per language, not in localStorage alone");
});
