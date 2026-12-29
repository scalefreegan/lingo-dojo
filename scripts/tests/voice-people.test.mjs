// The people of a scene (ld-fb94; docs/VOICE.md §The cast, "People and
// names"): a name on each speaker tag, from the model's text to the label and
// the voice. Two women in one scene used to be one "Character · woman".
//   node --test scripts/tests/voice-people.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCast, parseGlosses, parseVoiceReply, replyStream, tagName, voiceTurnPrompt } from "../voice.mjs";
import { peopleIn, personKey, personLabel, personName, resolvePerson, sceneCast, tagVoiceFits } from "../../web/shared/voice-cast.ts";

const who = (text, opts, mode) => parseVoiceReply(text, mode, opts).map((l) => [l.speaker, l.gender, l.name ?? null, l.text]);

test("a tag's name goes on its line, however it is written, and is never spoken", () => {
  for (const tag of ["CHARACTER-F Doña Carmen:", "**CHARACTER-F Doña Carmen:**", "CHARACTER-F (Doña Carmen):", "CHARACTER (F) Doña Carmen:", "Character-Female, Doña Carmen:", "<pause 1.2> CHARACTER-F Doña Carmen:", "- CHARACTER-F – Doña Carmen :"]) {
    assert.deepEqual(who(`${tag} <t>Hola</t>`), [["character", "female", "Doña Carmen", "Hola"]], tag);
  }
  assert.deepEqual(who("CHARACTER-F 陳阿姨: <t>你好</t>"), [["character", "female", "陳阿姨", "你好"]]);
  // A colon in the words is not the tag's; the narrator has no name.
  assert.deepEqual(who("CHARACTER-M Beto: <t>Mira: esto</t>\nNARRATOR-F Ana: Listen: again"), [["character", "male", "Beto", "Mira: esto"], ["narrator", "female", null, "Listen: again"]]);
  // As before: no name at all.
  assert.deepEqual(who("CHARACTER-F: <t>Hola</t>"), [["character", "female", null, "Hola"]]);
  // A shown-not-spoken line behind a named tag stays unspoken.
  assert.equal(parseGlosses("CHARACTER-F Rosa: GLOSS: hola = hi").length, 1);
  assert.deepEqual(who("CHARACTER-F Rosa: GLOSS: hola = hi"), []);
});

test("two women in one reply are two people, and a bare tag is whoever had it last", () => {
  const reply = [
    "CAST: CHARACTER-F middle-aged, Rosa, a neighbour",
    "CHARACTER-F Rosa: <t>Hola</t>",
    "CAST: CHARACTER-F middle-aged, Lupe, Rosa's friend",
    "CHARACTER-F: <t>¡Rosa!</t>",
    "CHARACTER-F Rosa: <t>¡Lupe!</t>",
    "<t>¿Qué tal?</t>",
  ].join("\n");
  assert.deepEqual(who(reply).map((l) => l[2]), ["Rosa", "Lupe", "Rosa"]);
  assert.deepEqual(parseCast(reply).map((n) => n.who), ["Rosa, a neighbour", "Lupe, Rosa's friend"]);
  // A change of person is a change of speaker for the pause between lines.
  assert.equal(parseVoiceReply(reply)[1].pauseMs, 400);
  // The session so far names a bare tag too, and a short form is the same person.
  const people = { "character:female": ["Doña Carmen", "Lupe"] };
  assert.deepEqual(who("CHARACTER-F: <t>a</t>\nCHARACTER-F Carmen: <t>b</t>\nCHARACTER Lupe: <t>c</t>", { people }).map((l) => l.slice(1, 3)), [["female", "Lupe"], ["female", "Doña Carmen"], ["female", "Lupe"]]);
  assert.deepEqual(people, { "character:female": ["Doña Carmen", "Lupe"] }, "the caller's own is left alone");
});

test("streamed lines are named as the whole reply names them", () => {
  const reply = "CAST: CHARACTER-F old, Doña Carmen, a vendor\nCHARACTER-F: <t>Hola</t>\nCHARACTER-F Lupe: <t>Hola</t>\nGLOSS: Hola = Hi\n";
  const s = replyStream("adult", { people: {} });
  const lines = [...reply].flatMap((c) => s.push(c).lines);
  assert.deepEqual(lines, parseVoiceReply(reply));
  assert.deepEqual(lines.map((l) => l.name), ["Doña Carmen", "Lupe"]);
});

test("the replay keeps the name on the tag, and a hostile one can't write a line of its own", () => {
  const lines = parseVoiceReply("CHARACTER-F Rosa: <t>Hola</t>");
  assert.match(voiceTurnPrompt([{ role: "master", lines }], "x"), /\nCHARACTER-F Rosa: <t>Hola<\/t>/);
  for (const bad of ["a: GLOSS", "<t>x", "[skip]", "", 7, null, "x".repeat(41)]) assert.equal(tagName(bad), "", String(bad));
  assert.equal(tagName("Rosa\nSTAGE"), "Rosa STAGE");
});

test("reply parsing stays fast on long names and separators", () => {
  for (const s of [`CHARACTER-F ${"a ".repeat(40000)}`, `CHARACTER${"-".repeat(40000)}`, `CHARACTER-F ${"( ".repeat(40000)}:`, "<pause 1 CHARACTER-F a ".repeat(4000)]) {
    const t = performance.now();
    parseVoiceReply(s);
    parseCast(`CAST: ${s}`);
    assert.ok(performance.now() - t < 1000, s.slice(0, 20));
  }
});

test("names from descriptions, and how they are shown", () => {
  assert.equal(personName("Doña Carmen, the fruit vendor"), "Doña Carmen");
  assert.equal(personName("Beep the silly robot helper"), "Beep");
  assert.equal(personName("(70s), Don Pedro"), "Don Pedro");
  assert.equal(personLabel(personName("the customs agent at the exit")), "Customs agent at");
  assert.equal(personLabel("Lupe's daughter"), "Lupe's daughter");
  assert.equal(resolvePerson(["Lupe", "Lupe's daughter"], "Lupe"), "Lupe");
  assert.equal(resolvePerson(["Ana Ruiz", "Ana Gil"], "Ana"), "Ana", "two it could be: neither");
});

test("peopleIn: a session saved before lines had names gets them from its CAST lines", () => {
  const old = [
    { role: "master", lines: [{ speaker: "narrator", gender: "female", text: "Hi" }, { speaker: "character", gender: "female", text: "Hola" }], castNotes: [{ slot: "character:female", age: "old", who: "Señora Lupe, who runs it" }] },
    { role: "learner", text: "hola" },
    { role: "master", lines: [{ speaker: "character", gender: "female", text: "Sí" }, { speaker: "character", gender: "male", text: "No" }] },
  ];
  assert.deepEqual(peopleIn(old).names, [["", "Señora Lupe"], [], ["Señora Lupe", ""]]);
});

test("sceneCast: everyone once, with the age said last; the narrator and the sidekick are one each", () => {
  const got = sceneCast([
    { role: "master", castNotes: [{ slot: "narrator:female", age: "middle", who: "the guide" }, { slot: "sidekick:male", age: "child", who: "Beep, a robot" }], lines: [{ speaker: "sidekick", gender: "male", name: "Beepo" }] },
    { role: "master", castNotes: [{ slot: "narrator:female", age: "middle", who: "the storyteller" }], lines: [{ speaker: "character", gender: "female", name: "Rosa" }, { speaker: "character", gender: "female", name: "Lupe" }] },
  ]);
  assert.deepEqual(got, [
    { key: "narrator:female|", slot: "narrator:female", name: "", age: "middle" },
    { key: "sidekick:male|", slot: "sidekick:male", name: "Beep", age: "child" },
    { key: "character:female|rosa", slot: "character:female", name: "Rosa" },
    { key: "character:female|lupe", slot: "character:female", name: "Lupe" },
  ]);
});

test("tagVoiceFits: nobody shares a voice; a wrong age is redrawn; the learner's pick goes to the first person", () => {
  const person = { key: personKey("character:female", "Lupe"), slot: "character:female", name: "Lupe", age: "middle" };
  const now = { id: "v1", age: "middle" };
  const fits = (o) => tagVoiceFits({ person, now, held: [], chosen: false, labelled: true, ...o });
  assert.equal(fits({}), true);
  assert.equal(fits({ held: [["character:female|rosa", "v1"]] }), false, "Rosa has it, though the age fits");
  assert.equal(fits({ held: [["character:female|rosa", "v1"]], labelled: false }), false, "macOS and Azure too");
  assert.equal(fits({ held: [["narrator:female|", "v1"]] }), false);
  assert.equal(fits({ held: [[person.key, "v1"]] }), true, "her own");
  assert.equal(fits({ now: { id: "v1", age: "old" } }), false);
  assert.equal(fits({ now: { id: "v1", age: "old" }, chosen: true }), true);
  assert.equal(fits({ held: [["narrator:female|", "v1"]], chosen: true }), true, "one pick for two tags is the learner's choice");
  assert.equal(fits({ held: [["character:female|rosa", "v1"]], chosen: true }), false);
});
