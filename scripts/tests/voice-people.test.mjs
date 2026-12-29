// The people of a scene (ld-fb94; docs/VOICE.md §The cast, "People and
// names"): a name on each speaker tag, from the model's text to the label and
// the voice. Two women in one scene used to be one "Character · woman".
//   node --test scripts/tests/voice-people.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCast, parseGlosses, parseVoiceReply, replyStream, speechVoices, tagName, voiceSystemPrompt, voiceTurnPrompt } from "../voice.mjs";
import { guestsIn, heardIn, heldKey, unmetIn, unsharedVoice, whoIsWho, peopleIn, peopleNow, personKey, personLabel, personName, resolvePerson, sceneCast, tagVoiceFits } from "../../web/shared/voice-cast.ts";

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
  assert.equal(personLabel(personName("the customs agent at the exit")), "Customs agent");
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

test("near-miss tags: never read aloud, and a stage direction is nobody", () => {
  const people = () => ({ "character:female": ["Lupe", "Rosa"] });
  const one = (tag, p = people()) => who(`CHARACTER-M Beto: <t>Sí</t>\n${tag} <t>Hola</t>`, { people: p })[1];
  for (const tag of ["CHARACTER-F Rosa (the vendor):", "CHARACTER-F Rosa (whispering):", "CHARACTER-F (old) Rosa:", "CHARACTER-F Rosa, laughing:", "CHARACTER-F, old, Rosa:", "**CHARACTER-F** Rosa:", "**CHARACTER-F** **Rosa**:", "CHARACTER-F **Rosa**:", "CHARACTER-F *Rosa*:", "CHARACTER-F [Rosa]:", 'CHARACTER-F "Rosa":', "CHARACTER-F “Rosa”:", "CHARACTER-F _Rosa_:", "CHARACTER-F Rosa：", "CHARACTER-F Rosa", "CHARACTER-F",
    "CHARACTER-F (whispering):", "CHARACTER-F, softly:", "CHARACTER-F whispering:", "CHARACTER-F (old):"]) {
    assert.deepEqual(one(tag), ["character", "female", "Rosa", "Hola"], tag);
  }
  assert.deepEqual(one("CHARACTER-F (laughing):", {}), ["character", "female", null, "Hola"]);
  // Someone new, named or only described.
  assert.deepEqual(one("CHARACTER-F 2nd customer:"), ["character", "female", "2nd customer", "Hola"]);
  assert.deepEqual(one("CHARACTER-F the cashier:"), ["character", "female", "the cashier", "Hola"]);
  assert.deepEqual(one("CHARACTER-F ’Aisha:"), ["character", "female", "Aisha", "Hola"]);
  const long = one(`CHARACTER-F ${"Ana".repeat(20)}:`);
  assert.equal(long[2].length, 40);
  assert.equal(long[3], "Hola");
});

test("speech that looks like a tag keeps its words", () => {
  for (const said of ["Helper verbs: <t>haber</t>", "- Helper word: <t>haber</t>", "Character counts here: <t>haber</t>", "Characters: <t>haber</t>"]) {
    assert.match(who(`NARRATOR-F: Two tips.\n${said}`).map((l) => l[3]).join(" "), new RegExp(said.replace(/^- /, "").split(":")[0]), said);
  }
  assert.deepEqual(who("NARRATOR-F Now you try it: <t>uno</t>"), [["narrator", "female", null, "Now you try it: uno"]]);
  assert.deepEqual(who("CHARACTER-F ¡Mira! Esto: <t>uno</t>")[0].slice(0, 3), ["character", "female", null]);
});

test("resolvePerson: a short form or a title is the same person, a longer name is another", () => {
  assert.equal(resolvePerson(["Doña Carmen"], "Carmen"), "Doña Carmen");
  assert.equal(resolvePerson(["Doña Carmen"], "Dona Carmen"), "Doña Carmen");
  assert.equal(resolvePerson(["Carmen"], "Doña Carmen"), "Carmen");
  assert.equal(resolvePerson(["María"], "María José"), "María José");
  assert.deepEqual(who("CHARACTER-M Officer: <t>a</t>\nCHARACTER-M Officer Li: <t>b</t>\nCHARACTER-M Officer Wang: <t>c</t>").map((l) => l[2]), ["Officer", "Officer Li", "Officer Wang"]);
  assert.equal(personKey("character:female", "Doña Carmen"), personKey("character:female", "Dona Carmen"));
});

test("a CAST line with a short name is the person already here, in the parser and on the page", () => {
  const cast = (age, w) => ({ slot: "character:female", age, who: w });
  const session = [
    { role: "master", castNotes: [cast("old", "Doña Carmen, the vendor")], lines: [{ speaker: "character", gender: "female", name: "Doña Carmen" }] },
    { role: "master", castNotes: [cast("old", "Carmen, the vendor")], lines: [{ speaker: "character", gender: "female" }] },
  ];
  assert.deepEqual(sceneCast(session).map((p) => p.key), [personKey("character:female", "Doña Carmen")]);
  assert.deepEqual([...peopleNow(session)], [personKey("character:female", "Doña Carmen")]);
  const { people } = peopleIn(session.slice(0, 1));
  assert.equal(who("CAST: CHARACTER-F old, Carmen, the vendor\nCHARACTER-F: <t>Hola</t>", { people })[0][2], "Doña Carmen");
  // Someone the CAST line didn't name is not the person before.
  assert.equal(who("CAST: CHARACTER-F young\nCHARACTER-F: <t>Hola</t>", { people })[0][2], null);
  assert.equal(who("CAST: CHARACTER-F young, 3rd customer\nCHARACTER-F: <t>Hola</t>", { people })[0][2], "3rd customer");
});

test("peopleNow is the last entry's people only; heldKey reads an older version's keys", () => {
  const line = (name) => ({ speaker: "character", gender: "female", name });
  assert.deepEqual([...peopleNow([{ role: "master", lines: [line("Rosa")] }, { role: "master", lines: [line("Lupe")] }])], ["character:female|lupe"]);
  assert.equal(peopleNow([{ role: "learner" }]).size, 0);
  assert.equal(heldKey("sidekick:male|beep the silly robot"), "sidekick:male|");
  assert.equal(heldKey("character:female|doña carmen"), personKey("character:female", "Doña Carmen"));
});

test("names cut where the description starts", () => {
  for (const [from, to] of [["Rosa — the vendor", "Rosa"], ["Rosa - a vendor", "Rosa"], ["Rosa from the bakery", "Rosa"], ["the mother of the bride", "the mother of the bride"], ["“Rosa”, a vendor", "Rosa"], ["Nguyen An Binh", "Nguyen An Binh"], ["Jean-Luc", "Jean-Luc"]]) assert.equal(personName(from), to);
});

test("a fallback that is the refused voice itself leaves the learner's voice to retry in", () => {
  assert.equal(speechVoices({ set: { "character:female": "MINE" }, speaker: "character", gender: "female", cast: "ACC", fallback: "ACC" }).retry, "MINE");
});

test("a name not told yet: the ? is the line's `unmet`, only in a scene that asks", () => {
  const met = (text, unmet = new Set(), people) => parseVoiceReply(text, "adult", { unmet, people }).map((l) => [l.name, !!l.unmet, l.text]);
  for (const tag of ["CHARACTER-F Rosa?:", "**CHARACTER-F Rosa?:**", "CHARACTER-F (Rosa?):", "CHARACTER-F Rosa? (a guest):", "CHARACTER-F Rosa？："]) assert.deepEqual(met(`${tag} <t>Hola</t>`), [["Rosa", true, "Hola"]], tag);
  assert.deepEqual(who("CHARACTER-F Rosa?: <t>Hola</t>")[0][2], "Rosa");
  assert.equal(parseVoiceReply("CHARACTER-F Rosa?: <t>Hola</t>")[0].unmet, undefined);
  // A bare tag keeps what its person was, from this reply or before it.
  assert.deepEqual(met("CHARACTER-F Rosa?: <t>a</t>\nCHARACTER-F: <t>b</t>\nCHARACTER-F Rosa: <t>c</t>\nCHARACTER-F: <t>d</t>").map((l) => l[1]), [true, true, false, false]);
  assert.deepEqual(met("CHARACTER-F: <t>a</t>", new Set(["character:female|rosa"]), { "character:female": ["Rosa"] }), [["Rosa", true, "a"]]);
  // The replay keeps the mark.
  assert.match(voiceTurnPrompt([{ role: "master", lines: parseVoiceReply("CHARACTER-F Rosa?: <t>Hola</t>", "adult", { unmet: new Set() }) }], "x"), /\nCHARACTER-F Rosa\?: <t>Hola/);
  assert.match(voiceSystemPrompt("x", "adult", { names: "ask" }), /Rosa\?:/);
  assert.equal(voiceSystemPrompt("x", "adult", { names: "" }), voiceSystemPrompt("x"));
});

test("Guest until the name is told, then the name everywhere; each person their own look", () => {
  const line = (name, text, unmet = true, gender = "female") => ({ speaker: "character", gender, name, text, ...(unmet ? { unmet } : {}) });
  const turn = (...lines) => ({ role: "master", lines });
  const nar = { speaker: "narrator", gender: "female", text: "Two guests." };
  const start = [turn(nar, line("Rosa", "Hola"), line("Beto", "Buenas", true, "male"), line("Lupe", "Pásale", false))];
  assert.deepEqual(whoIsWho(start)[0], [{ label: "", look: 0 }, { label: "Guest", look: 0 }, { label: "Guest 2", look: 1 }, { label: "Lupe", look: 2 }]);
  // Said aloud, though the tag still has its mark; the learner's own guess doesn't tell.
  const labels = (entries) => whoIsWho(entries).flat().map((w) => w.label);
  assert.deepEqual(labels([...start, { role: "learner", text: "¿Rosa?" }]).slice(1, 3), ["Guest", "Guest 2"]);
  assert.deepEqual(labels([...start, turn(line("Rosa", "Me llamo Rosa."))]), ["", "Rosa", "Guest 2", "Lupe", "Rosa"]);
  assert.deepEqual(labels([...start, turn(line("Beto", "Hola", false, "male"))]), ["", "Guest", "Beto", "Lupe", "Beto"]);
  // A title isn't the name, and a common word isn't either.
  assert.equal(unmetIn([turn(line("Doña Luz", "La luz, doña. Doña Ana."))]).size, 1);
  assert.equal(unmetIn([turn(line("Rosa", "Hola", false))]).size, 0);
});

test("the ? mark survives a slip in the tag, and only a named tag without it tells the name", () => {
  const met = (text, people) => parseVoiceReply(text, "adult", { unmet: new Set(), people }).map((l) => [l.name, !!l.unmet, l.text]);
  for (const tag of ["CHARACTER-F Rosa?, laughing:", "CHARACTER-F Rosa? whispering:", "CHARACTER-F Rosa? – a guest:", "CHARACTER-F Rosa?, a guest:", "CHARACTER-F Rosa??:", "CHARACTER-F [Rosa?]:", "CHARACTER-F **Rosa?**:", "CHARACTER-F Rosa?"]) assert.deepEqual(met(`${tag} <t>Hola</t>`), [["Rosa", true, "Hola"]], tag);
  // Speech before a colon is still speech.
  assert.match(met("CHARACTER-F ¿Qué? Mira: <t>uno</t>")[0][2], /¿Qué\? Mira/);
  assert.deepEqual(met("CAST: CHARACTER-F young, Rosa, a guest\nCHARACTER-F: <t>a</t>\nCHARACTER-F Rosa: <t>b</t>"), [["Rosa", true, "a"], ["Rosa", false, "b"]]);
});

test("a name is told only by hearing it said, since they came in", () => {
  const line = (name, text, unmet = true) => ({ speaker: "character", gender: "female", name, text, ...(unmet ? { unmet } : {}) });
  const turn = (...lines) => ({ role: "master", lines });
  const say = (text) => ({ speaker: "narrator", gender: "female", text });
  const guests = (...entries) => [...guestsIn(entries).keys()].map((k) => k.split("|")[1]);
  assert.deepEqual(guests(turn(say("Say: me llamo Ana.")), turn(line("Ana", "Hola"))), ["ana"], "the warm-up's Ana is not her");
  assert.deepEqual(guests(turn(line("Luz", "Luz roja, ¿no?"))), ["luz"]);
  assert.deepEqual(guests(turn(line("Will", "Hi"), say("Will you go over?"))), ["will"]);
  assert.deepEqual(guests(turn(line("Jose", "Hola, soy José."))), []);
  assert.deepEqual(guests(turn(line("Rosa", "This is Rosa's house."))), []);
  assert.deepEqual(guests(turn(line("李梅", "我叫李梅。"))), []);
  const two = [line("María", "Hola"), line("María José", "Hola")];
  assert.deepEqual(guests(turn(...two, line("María José", "Soy María José."))), ["maria"]);
  assert.deepEqual(guests(turn(...two, line("María", "Soy María."))), ["maria jose"]);
  assert.deepEqual(guests(turn(...two, line("María", "Soy la vecina."))), ["maria", "maria jose"]);
  // Cast but not yet heard: not in the header, whose name may be a secret.
  const cast = { ...turn(say("Look who's here.")), castNotes: [{ slot: "character:female", age: "young", who: "Rosa, a guest" }] };
  assert.equal(heardIn([cast]).has("character:female|rosa"), false);
  assert.equal(heardIn([cast, turn(line("Rosa", "Hola"))]).has("character:female|rosa"), true);
});

test("unsharedVoice: a pool that ran out gives a tag's idle voice before one in use", () => {
  const [a, b, c] = ["a", "b", "c"].map((id) => ({ id }));
  assert.equal(unsharedVoice(c, ["a"], [a, b]), c);
  assert.equal(unsharedVoice(a, ["a"], [a, b]), b);
  assert.equal(unsharedVoice(a, ["a", "b"], [a, undefined, b]), a, "none left: shared");
});
