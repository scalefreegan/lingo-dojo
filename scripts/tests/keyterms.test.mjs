// The pure rules for the keyterms a Go-tab transcription carries (ld-7q4):
// scripts/keyterms.mjs, and keytermsFrom's Scribe limits.
//   node --test scripts/tests/keyterms.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { REPO_ROOT, loadContent } from "../content.mjs";
import { drillKeyterms, KEYTERM_SHARE, scenarioKeyterms, sessionKeyterms } from "../keyterms.mjs";
import { keytermsFrom, localeFor } from "../voice.mjs";

test("keytermsFrom drops the characters Scribe refuses and keeps every term within 50 characters and 5 words", () => {
  const terms = keytermsFrom(["hola <b>mundo</b> {x} [y] a\\b", "x".repeat(60), "uno dos tres cuatro cinco seis siete"]);
  for (const t of terms) {
    assert.doesNotMatch(t, /[<>{}[\]\\]/, t);
    assert.ok(t.length <= 50 && t.split(/\s+/).length <= 5, t);
  }
  assert.ok(terms.includes("uno dos tres cuatro cinco"));
});

test("scenarioKeyterms: vocab terms only, none for a scenario of another language", () => {
  const scenario = { language: "es-MX", vocab: [{ term: "¿A cómo el kilo?", gloss: "x" }, { term: "mezcal", gloss: "y" }], phrases: ["how much"] };
  assert.deepEqual(scenarioKeyterms(scenario, "es-MX"), ["A cómo el kilo", "mezcal"]);
  assert.deepEqual(scenarioKeyterms(scenario, "de-DE"), []);
  assert.deepEqual(scenarioKeyterms(undefined, "es-MX"), []);
});

test("sessionKeyterms: excluded phrases (a review, kept phrases) are sent from no source", () => {
  const out = sessionKeyterms({ heard: ["Cuánto cuesta", "hola"], scenario: ["cuánto cuesta", "mezcal"], bank: ["¿Cuánto cuesta?", "la vuelta"], exclude: ["¿Cuánto cuesta?"] });
  assert.deepEqual(out, ["hola", "mezcal", "la vuelta"]);
});

test("sessionKeyterms: each source under its share, deduplicated across, at most 100 in all", () => {
  const many = (p, n) => Array.from({ length: n }, (_, i) => `${p}${i}`);
  const out = sessionKeyterms({ heard: ["Hola", ...many("oído", 80)], scenario: ["hola", ...many("escena", 80)], bank: many("banco", 80) });
  assert.equal(out.length, 100);
  assert.equal(out[0], "Hola");
  assert.equal(out.filter((t) => t.toLowerCase() === "hola").length, 1);
  assert.equal(out.filter((t) => t.startsWith("oído")).length, KEYTERM_SHARE.heard - 1);
  assert.equal(out.filter((t) => t.startsWith("escena")).length, KEYTERM_SHARE.scenario);
  assert.equal(out.filter((t) => t.startsWith("banco")).length, KEYTERM_SHARE.bank);
  assert.deepEqual(sessionKeyterms({}), []);
});

test("drillKeyterms: words both glossed and spoken, newest first; no lone sounds, unasked answers or glossed mishearings", () => {
  const master = (target, terms) => ({ role: "master", lines: [{ segments: [{ lang: "native", text: "Listen:" }, ...target.map((text) => ({ lang: "target", text }))] }], glosses: terms.map((term) => ({ term, meaning: "x" })) });
  const turns = [
    master(["oi", "r,", "trois."], ["trois", "Toi"]),
    { role: "learner", text: "Toi" },
    master(["Très bien,", "deux"], ["Très bien", "quatre"]),
    master(["z", "un."], ["un", "Deux"]),
  ];
  assert.deepEqual(drillKeyterms(turns), ["trois", "Très bien", "un", "Deux"]);
  assert.deepEqual(drillKeyterms([]), []);
  assert.deepEqual(drillKeyterms([{ role: "master", lines: null, glosses: null }]), []);
});

test("drillKeyterms: every library language's own script and punctuation", () => {
  const cases = {
    Spanish: [["¿Cuántos?", "uno."], ["Cuántos", "uno"]],
    French: [["un.", "s’il vous plaît !"], ["un", "s'il vous plaît"]],
    German: [["Tschüss!", "„eins“"], ["Tschüss", "eins"]],
    Italian: [["perché?"], ["perché"]],
    Portuguese: [["um.", "não!"], ["um", "não"]],
    Japanese: [["「に」", "いち。"], ["に", "いち"]],
    "Mandarin Chinese": [["一。", "多少？"], ["一", "多少"]],
    Korean: [["하나.", "둘!"], ["하나", "둘"]],
    Dutch: [["één.", "twee"], ["één", "twee"]],
    Russian: [["«один»", "два."], ["один", "два"]],
    Arabic: [["كم؟", "مرحبا،", "شُكْرًا."], ["كم", "مرحبا", "شكرا"]],
    Hindi: [["एक।", "दो"], ["एक", "दो"]],
    Greek: [["πόσα;", "ένα."], ["πόσα", "ένα"]],
    Swedish: [["två.", "hej!"], ["två", "hej"]],
  };
  const targets = loadContent(path.join(REPO_ROOT, "content")).languages.map((l) => l.name).filter((n) => n !== "English");
  assert.deepEqual(targets.filter((n) => !cases[n]), [], "a new language needs a case here");
  for (const [language, [spoken, words]] of Object.entries(cases)) {
    const turn = { role: "master", lines: [{ segments: spoken.map((text) => ({ lang: "target", text })) }], glosses: words.map((term) => ({ term, meaning: "x" })) };
    assert.deepEqual(drillKeyterms([turn], localeFor(language)), words, language);
  }
});

test("drillKeyterms: matched as whole words, whatever way the narrator said or glossed them", () => {
  const terms = (spoken, glossed, locale) => drillKeyterms([{ role: "master", lines: [{ segments: spoken.map((text) => ({ lang: "target", text })) }], glosses: glossed.map((term) => ({ term, meaning: "x" })) }], locale);
  assert.deepEqual(terms(["le café"], ["café"], "fr-FR"), ["café"]);
  assert.deepEqual(terms(["un deux trois"], ["un", "deux", "trois"], "fr-FR"), ["un", "deux", "trois"], "counting together");
  assert.deepEqual(terms(["Apfel"], ["der Apfel"], "de-DE"), ["apfel"], "only the part said");
  assert.deepEqual(terms(["trois", "o"], ["trois cafés", "o café"], "fr-FR"), ["trois"], "no lone sound, no word not said");
  assert.deepEqual(terms(["uno — dos — tres"], ["uno", "dos", "tres"], "es-MX"), ["uno", "dos", "tres"]);
  assert.deepEqual(terms(["mercado"], ["mar"], "es-MX"), [], "whole words only");
  assert.deepEqual(terms(["一二三"], ["一", "二", "四"], "zh-CN"), ["一", "二"]);
  assert.deepEqual(terms(["оди́н"], ["один"], "ru-RU"), ["один"]);
  assert.deepEqual(terms(["πόσα\u037e"], ["πόσα\u037e"], "el-GR"), ["πόσα"]);
  assert.deepEqual(terms(["هٰذا"], ["هذا"], "ar-SA"), ["هذا"]);
});

test("drillKeyterms: unspoken glosses don't use up the cap", () => {
  const glosses = [...Array.from({ length: 150 }, (_, i) => `nope${i}`), "uno"].map((term) => ({ term, meaning: "x" }));
  assert.deepEqual(drillKeyterms([{ role: "master", lines: [{ segments: [{ lang: "target", text: "uno" }] }], glosses }], "es-MX"), ["uno"]);
});
