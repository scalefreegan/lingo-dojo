// Hearing a drill's words end to end (ld-b0cv; docs/VOICE.md §Hearing a
// drill's words): the turn's ASK line stays on the server; a short word
// transcribed as something else is scored against it by Azure (stubbed) and
// becomes that word on a match; otherwise the next turn's prompt says how
// far it can be trusted. Nothing reaches the network; every name is made up.
//   node --test scripts/tests/drill-hearing.http.test.mjs

import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encodeWav } from "../pronunciation.mjs";
import { HEARING_OPEN } from "../drill-hearing.mjs";
import { ASK_REMINDER } from "../voice.mjs";
import { serveApi } from "./connect-stack.mjs";
import { copyFixture } from "./helpers.mjs";
import { ADULT, KID, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";

const root = copyFixture();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-drill-hearing-"));
process.env.LINGO_CONTENT_DIR = root;
process.env.LINGO_DATA_DIR = dataDir;
delete process.env.LINGO_CLIPS_DIR;
delete process.env.LINGO_AUDIO_DIR;
process.env.LINGO_ENV_FILE = path.join(dataDir, "test.env");
const WITH_AZURE = "ELEVENLABS_API_KEY=test-key\nAZURE_SPEECH_KEY=test-azure\nAZURE_SPEECH_REGION=eastus\n";
fs.writeFileSync(process.env.LINGO_ENV_FILE, WITH_AZURE);
for (const k of ["ELEVENLABS_API_KEY", "AZURE_SPEECH_KEY", "AZURE_SPEECH_REGION"]) delete process.env[k];

/* Speech-to-text "hears" `heard`; Azure answers `azure(reference)`. */
let heard = "Eh";
let azure = null;
const azureCalls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return realFetch(input, init);
  if (url.hostname === "api.elevenlabs.io" && url.pathname === "/v1/speech-to-text") {
    return new Response(JSON.stringify({ text: heard }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url.hostname.endsWith(".stt.speech.microsoft.com")) {
    const header = JSON.parse(Buffer.from(init.headers["Pronunciation-Assessment"], "base64").toString("utf8"));
    azureCalls.push({ language: url.searchParams.get("language"), reference: header.ReferenceText });
    return azure(header.ReferenceText, init.signal);
  }
  if (url.pathname === "/speechtotext/transcriptions:transcribe") {
    return new Response(JSON.stringify({ combinedPhrases: [{ text: heard }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  throw new Error(`unexpected fetch to ${url.hostname}`);
};

/** A reply in Azure's live shape: `words` = [[word, score, errorType], …]. */
function reply(words) {
  const ticks = (ms) => Math.round(ms * 10_000);
  const Words = words.map(([w, score, error = "None"], i) => ({
    Word: w, ...(error === "Omission" ? {} : { Offset: ticks(300 + i * 300), Duration: ticks(280) }), AccuracyScore: score, ErrorType: error,
    Phonemes: [{ Phoneme: "", Offset: ticks(300 + i * 300), Duration: ticks(140), AccuracyScore: score }],
  }));
  const said = words.filter((x) => x[2] !== "Omission").map((x) => x[0]).join(" ");
  return new Response(JSON.stringify({ RecognitionStatus: "Success", NBest: [{ Display: said || ".", Lexical: said || ".", PronScore: 77.5, AccuracyScore: 80, Words }] }), { status: 200, headers: { "Content-Type": "application/json" } });
}
const MISSED = () => reply([["sí", 0, "Omission"]]);
const RIGHT = () => reply([["sí", 91]]);

/* A stand-in `claude` first on PATH: it keeps each run's arguments and
 * answers one line. */
const bin = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-drill-hearing-claude-"));
const argsFile = path.join(bin, "args.json");
const replyFile = path.join(bin, "reply.txt");
const ASKS_SI = "NARRATOR-F: How do you say yes?\nASK: sí";
/** What the stand-in answers from now on. */
const answers = (text) => fs.writeFileSync(replyFile, text);
fs.writeFileSync(
  path.join(bin, "claude"),
  `#!/usr/bin/env node\nrequire("fs").writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)));\nprocess.stdout.write(JSON.stringify({ type: "result", result: require("fs").readFileSync(${JSON.stringify(replyFile)}, "utf8") }));\n`,
  { mode: 0o755 },
);
const savedPath = process.env.PATH;
process.env.PATH = `${bin}${path.delimiter}${savedPath}`;
const prompt = () => JSON.parse(fs.readFileSync(argsFile, "utf8")).join("\n");

const { apiPlugins } = await import("../../web/server/api.ts");
const { clearLive } = await import("../../web/server/livePronunciation.ts");
const { clearAsked } = await import("../../web/server/drillHearing.ts");

const testDb = await freshDb();
let base, close;
before(async () => {
  ({ base, close } = await serveApi(apiPlugins, { db: testDb.db }));
});
after(async () => {
  globalThis.fetch = realFetch;
  process.env.PATH = savedPath;
  fs.rmSync(bin, { recursive: true, force: true });
  await close();
  await testDb.close();
});
beforeEach(() => {
  clearLive();
  clearAsked();
  fs.rmSync(argsFile, { force: true });
  fs.writeFileSync(process.env.LINGO_ENV_FILE, WITH_AZURE);
  answers(ASKS_SI);
  heard = "Eh";
  azure = MISSED;
  azureCalls.length = 0;
});

let n = 0;
async function someone(learners = [ADULT]) {
  const name = `words${++n}`;
  await addUser(testDb.db, name, undefined, { learners });
  const c = client(base);
  await c.login(name);
  await c.pick(learners[0].name);
  return c;
}

/** A second of a loud tone: a take that isn't quiet. */
const WAV = new Uint8Array(encodeWav(Float32Array.from({ length: 16_000 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / 16_000)), 16_000));

const drillFile = (dir, id) => fs.writeFileSync(path.join(dir, "scenarios", `${id}.md`), ["---", `id: ${id}`, "title: Yes and no", "summary: Drill two words.", "format: drill", "beats:", "  - Round one", "---", "Drill the words.", ""].join("\n"));
drillFile(root, "drill-yes");
const pack = (scenario) => ({ title: "", created: "", scenario, quick_scenario: "", units: [], overrides: {}, notes: "" });

async function start(who, scenario = "drill-yes", mode = "adult") {
  const r = await who.call("POST", "/api/conversations", { mode, pack: pack(scenario), title: "Drill" });
  assert.equal(r.status, 201, r.text);
  const id = r.body.conversation.id;
  const turn = async (message, extra = {}) => {
    const t = await who.call("POST", "/api/voice/turn", { mode, pack: pack(scenario), message, history: [], conversationId: id, conversationStart: 0, ...extra });
    assert.equal(t.status, 200, t.text);
    return t;
  };
  const listen = async (query = "") => {
    const t = await who.call("POST", `/api/voice/transcribe?locales=es-MX,en-US&conversation=${id}${query}`, WAV, { "Content-Type": "audio/wav" });
    assert.equal(t.status, 200, t.text);
    return t.body.text;
  };
  return { id, turn, listen };
}

test("a misheard short word becomes the word asked for when the recording matches it; the ASK line never leaves the server", async () => {
  const s = await start(await someone());
  const first = await s.turn("");
  assert.ok(!/ASK|sí/.test(first.text), first.text);
  assert.ok(prompt().includes(ASK_REMINDER));
  azure = RIGHT;
  assert.equal(await s.listen(), "sí");
  assert.deepEqual(azureCalls, [{ language: "es-MX", reference: "sí" }], "one call, against the word asked for");
  await s.turn("sí");
  assert.ok(!prompt().includes(HEARING_OPEN));
});

test("no match: the words stand and the turn is told how little they say", async () => {
  const s = await start(await someone());
  await s.turn("");
  assert.equal(await s.listen(), "Eh");
  assert.equal(azureCalls.length, 1);
  await s.turn("Eh");
  assert.match(prompt(), /You asked for "sí" and the transcript isn't written the same[^]*didn't clearly match[^]*don't call it wrong or right/);
});

test("Azure failing, or no keys: the transcription still answers, and the word is taken as said", async () => {
  const s = await start(await someone());
  await s.turn("");
  azure = () => new Response("{}", { status: 500 });
  assert.equal(await s.listen(), "Eh");
  await s.turn("Eh");
  assert.match(prompt(), /Take it that they said it/);
  fs.writeFileSync(process.env.LINGO_ENV_FILE, "ELEVENLABS_API_KEY=test-key\n");
  azureCalls.length = 0;
  assert.equal(await s.listen(), "Eh");
  assert.equal(azureCalls.length, 0);
});

test("the dial off scores nothing; buttons and requests get no block", async () => {
  const s = await start(await someone());
  await s.turn("");
  assert.equal(await s.listen("&coaching=off"), "Eh");
  assert.equal(azureCalls.length, 0);
  await s.turn("[help]");
  assert.ok(!prompt().includes(HEARING_OPEN));
});

test("only a drill, and only its own learner's conversation, is checked", async () => {
  const who = await someone();
  const scene = await start(who, "market");
  await scene.turn("");
  assert.ok(!prompt().includes(ASK_REMINDER));
  azure = RIGHT;
  assert.equal(await scene.listen(), "Eh");
  assert.ok(!azureCalls.some((c) => c.reference === "sí"));
  const drill = await start(who);
  await drill.turn("");
  const other = await someone();
  const t = await other.call("POST", `/api/voice/transcribe?locales=es-MX,en-US&conversation=${drill.id}`, WAV, { "Content-Type": "audio/wav" });
  assert.equal(t.body.text, "Eh");
});

/** Two words taught aloud, then the first asked for from its meaning. */
const TAUGHT = "NARRATOR-F: <t>sí</t>, and <t>té</t>. How do you say yes?\nGLOSS: sí = yes | té = tea\nASK: sí";

test("another word the drill taught is never turned into the one asked for, with either transcription provider", async () => {
  const who = await someone();
  azure = () => reply([["sí", 95]]);
  for (const stt of ["elevenlabs", "azure"]) {
    const set = await who.call("PUT", "/api/voice/settings", { stt });
    assert.equal(set.status, 200, set.text);
    answers(TAUGHT);
    const s = await start(who);
    await s.turn("");
    azureCalls.length = 0;
    heard = "Té, té.";
    assert.equal(await s.listen(), "Té, té.", stt);
    assert.equal(azureCalls.length, 0, stt);
    heard = "Eh";
    assert.equal(await s.listen(), "sí", `${stt}: a mishearing still is`);
  }
});

test("a typed answer, or one in digits, is never taken for a mishearing", async () => {
  const s = await start(await someone());
  await s.turn("");
  await s.turn("no");
  assert.ok(!prompt().includes(HEARING_OPEN), "typed");
  heard = "2.";
  assert.equal(await s.listen(), "2.");
  assert.equal(azureCalls.length, 0);
  await s.turn("2.");
  assert.ok(!prompt().includes(HEARING_OPEN), "digits");
});

test("a misheard phrase gets the hearing block alone, with no coaching on words nobody said", async () => {
  answers("NARRATOR-F: How do you say good day?\nASK: buenos días");
  const s = await start(await someone());
  await s.turn("");
  heard = "Buenos tíos";
  azure = () => reply([["buenos", 95], ["tíos", 5, "Mispronunciation"]]);
  assert.equal(await s.listen(), "Buenos tíos");
  const t = await s.turn("Buenos tíos");
  assert.equal(azureCalls.length, 0);
  assert.ok(prompt().includes(HEARING_OPEN) && !prompt().includes("[PRONUNCIATION CHECK]\n"));
  assert.ok(!t.text.includes('"pronunciation"'));
});

test("Azure hanging: the words go back within the limit, after one call", async () => {
  const s = await start(await someone());
  await s.turn("");
  azure = (_ref, signal) => new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason)));
  const t0 = Date.now();
  assert.equal(await s.listen(), "Eh");
  assert.ok(Date.now() - t0 < 4000);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(azureCalls.length, 1);
});

test("kids: a match counts, and a miss is cheered with no other go", async () => {
  drillFile(path.join(root, "kids"), "drill-yes");
  const s = await start(await someone([KID]), "drill-yes", "kids");
  await s.turn("");
  assert.equal(await s.listen(), "Eh");
  await s.turn("Eh");
  assert.match(prompt(), /Cheer the try[^]*never ask for it again/);
  azure = RIGHT;
  assert.equal(await s.listen(), "sí");
});
