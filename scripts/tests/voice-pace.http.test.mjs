// The pace mark end to end over HTTP (ld-9gz, docs/VOICE.md §Pace): a
// reply's <slow> part comes back on its segment, is stored with the turn,
// and is put back in the next turn's prompt; /api/voice/speak asks the
// provider for its slow setting for a slow piece and for nothing otherwise,
// tells the browser to slow the playback where the voice can't, and refuses
// any pace that isn't one of the two words; the character card's sound
// stays at the normal pace. The real plugin on an in-process PGlite, a
// stand-in `claude`, ElevenLabs and Azure stubbed in fetch and recording
// what they were asked: nothing here reaches a provider. Every name is
// made up.
//   node --test scripts/tests/voice-pace.http.test.mjs

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serveApi } from "./connect-stack.mjs";
import { fakeClaude } from "./fake-claude.mjs";
import { copyFixture } from "./helpers.mjs";
import { ADULT, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";

const root = copyFixture();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-pace-"));
process.env.LINGO_CONTENT_DIR = root;
process.env.LINGO_DATA_DIR = dataDir;
delete process.env.LINGO_AUDIO_DIR;
process.env.LINGO_ENV_FILE = path.join(dataDir, "test.env");
fs.writeFileSync(process.env.LINGO_ENV_FILE, "ELEVENLABS_API_KEY=test-key\nAZURE_SPEECH_KEY=az-key\nAZURE_SPEECH_REGION=eastus\n");
for (const k of ["ELEVENLABS_API_KEY", "AZURE_SPEECH_KEY", "AZURE_SPEECH_REGION"]) delete process.env[k];

/* Both speech providers, stubbed: each call's body is kept as it was sent.
 * ElevenLabs also answers the free read of a voice's stored settings
 * (counted; `settingsStatus` other than 200 makes it fail). */
const eleven = [];
let elevenMode = "ok";
const azure = [];
const settingsReads = [];
let settingsStatus = 200;
const STORED = { stability: 1, similarity_boost: 1, style: 0.99, use_speaker_boost: true, speed: 1 };
const KEPT = { stability: 1, similarity_boost: 1, style: 0.99, use_speaker_boost: true };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (url.hostname === "api.elevenlabs.io" && url.pathname.startsWith("/v1/text-to-speech/")) {
    eleven.push({ raw: init.body, body: JSON.parse(init.body) });
    if (elevenMode === "refuse") return new Response(JSON.stringify({ detail: { message: "no" } }), { status: 500 });
    // Sent, and no answer until the caller gives up.
    if (elevenMode === "hang") return new Promise((_, no) => init.signal.addEventListener("abort", () => no(init.signal.reason)));
    return new Response("MP3", { status: 200, headers: { "Content-Type": "audio/mpeg" } });
  }
  const read = url.hostname === "api.elevenlabs.io" && url.pathname.match(/^\/v1\/voices\/([^/]+)\/settings$/);
  if (read) {
    assert.equal(init.method, "GET");
    settingsReads.push(decodeURIComponent(read[1]));
    return new Response(JSON.stringify(settingsStatus === 200 ? STORED : { detail: { message: "nope" } }), { status: settingsStatus, headers: { "Content-Type": "application/json" } });
  }
  if (url.hostname === "eastus.tts.speech.microsoft.com") {
    azure.push(String(init.body));
    return new Response("MP3", { status: 200, headers: { "Content-Type": "audio/mpeg" } });
  }
  if (url.hostname === "api.elevenlabs.io" || url.hostname.endsWith(".microsoft.com")) return new Response("{}", { status: 404 });
  return realFetch(input, init);
};

const { apiPlugins } = await import("../../web/server/api.ts");
const { sayArgs, clearVoiceLists } = await import("../../web/server/voice.ts");
const { PLAYBACK_RATE_HEADER } = await import("../../web/shared/wire.ts");
const { watchUsage } = await import("../../web/server/usage.ts");
const { SAY_SLOW_WPM, SLOW_RATE } = await import("../voice.mjs");

const fake = fakeClaude();
const testDb = await freshDb();
let base, close;
before(async () => {
  fake.install();
  ({ base, close } = await serveApi(apiPlugins, { db: testDb.db }));
});
after(async () => {
  globalThis.fetch = realFetch;
  fake.restore();
  await close();
  await testDb.close();
});

let n = 0;
async function someone(settings) {
  const name = `user${++n}`;
  await addUser(testDb.db, name, undefined, { learners: [ADULT] });
  const c = client(base);
  await c.login(name);
  await c.pick(ADULT.name);
  const r = await c.call("PUT", "/api/voice/settings", settings);
  assert.equal(r.status, 200, r.text);
  return c;
}
const ELEVEN_VOICES = { elevenlabs: { "es-MX": { "narrator:female": "voice-f" }, "zh-TW": { "narrator:female": "voice-f" } } };
const say = (who, extra = {}) => who.call("POST", "/api/voice/speak", { speaker: "narrator", gender: "female", text: "por favor", locale: "es-MX", ...extra });

test("speak, ElevenLabs on a model with speed control: a slow piece is sent the voice's stored settings with the speed, a normal one the request it always was", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: ELEVEN_VOICES });
  eleven.length = 0;
  clearVoiceLists();
  settingsReads.length = 0;
  const normal = await say(sam);
  assert.equal(normal.status, 200, normal.text);
  const absent = await say(sam, { pace: "normal" });
  const slow = await say(sam, { pace: "slow" });
  assert.equal(slow.status, 200, slow.text);
  assert.equal(eleven.length, 3);
  assert.equal(eleven[0].body.voice_settings, undefined);
  assert.equal(eleven[1].raw, eleven[0].raw, "pace: normal is the same request as no pace");
  // The stored settings come back with it: a speed alone would reset them.
  assert.deepEqual(eleven[2].body.voice_settings, { ...KEPT, speed: SLOW_RATE });
  assert.deepEqual(settingsReads, ["voice-f"], "read once, and only for the slow piece");
  assert.deepEqual({ ...eleven[2].body, voice_settings: undefined }, { ...eleven[0].body, voice_settings: undefined }, "nothing else changes");
  // The provider slowed it: the browser is told nothing.
  for (const r of [normal, absent, slow]) assert.equal(r.headers.get(PLAYBACK_RATE_HEADER), null);
});

test("usage: speech is counted when the provider answered, and when the call was given up on after it was sent; never when it refused (ld-yep)", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: ELEVEN_VOICES });
  const seen = [];
  watchUsage((r) => r.kind === "speech" && seen.push([r.provider, r.characters]));
  try {
    assert.equal((await say(sam, { text: "uno dos" })).status, 200);
    assert.deepEqual(seen, [["elevenlabs", 7]]);
    elevenMode = "refuse";
    assert.equal((await say(sam, { text: "tres" })).status, 502);
    assert.deepEqual(seen, [["elevenlabs", 7]], "a refusal isn't billed");
    // Stop pressed while ElevenLabs is making the clip: it was sent, so it counts.
    elevenMode = "hang";
    const sent = eleven.length;
    const ctrl = new AbortController();
    const gone = sam.call("POST", "/api/voice/speak", { speaker: "narrator", gender: "female", text: "cuatro", locale: "es-MX" }, {}, { signal: ctrl.signal }).catch(() => null);
    for (let i = 0; i < 200 && eleven.length === sent; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(eleven.length, sent + 1, "the call reached the provider");
    ctrl.abort();
    await gone;
    for (let i = 0; i < 200 && seen.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(seen, [["elevenlabs", 7], ["elevenlabs", 6]]);
  } finally {
    elevenMode = "ok";
    watchUsage(null);
  }
});

test("speak, ElevenLabs: a voice's stored settings are read once and kept; another voice is its own read", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: { elevenlabs: { "es-MX": { "narrator:female": "voice-f", "narrator:male": "voice-m" } } } });
  clearVoiceLists();
  settingsReads.length = 0;
  eleven.length = 0;
  // Five slow pieces at once and one after: one read.
  const many = await Promise.all(Array.from({ length: 5 }, (_, i) => say(sam, { pace: "slow", text: `uno ${i}` })));
  assert.ok(many.every((r) => r.status === 200 || r.status === 429), many.map((r) => r.status).join());
  assert.equal((await say(sam, { pace: "slow", text: "dos" })).status, 200);
  assert.deepEqual(settingsReads, ["voice-f"]);
  assert.ok(eleven.length >= 2 && eleven.every((c) => c.body.voice_settings?.stability === 1 && c.body.voice_settings.speed === SLOW_RATE));
  // Another account's line in the same voice shares the read (one ElevenLabs account).
  const robin = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: ELEVEN_VOICES });
  assert.equal((await say(robin, { pace: "slow" })).status, 200);
  assert.deepEqual(settingsReads, ["voice-f"]);
  assert.equal((await say(sam, { pace: "slow", gender: "male" })).status, 200);
  assert.deepEqual(settingsReads, ["voice-f", "voice-m"]);
});

test("speak, ElevenLabs: when the stored settings can't be read, no partial voice_settings is sent; the clip is made at normal speed and the browser slows it", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: ELEVEN_VOICES });
  clearVoiceLists();
  settingsReads.length = 0;
  eleven.length = 0;
  settingsStatus = 500;
  try {
    const normal = await say(sam);
    const slow = await say(sam, { pace: "slow" });
    const again = await say(sam, { pace: "slow" });
    assert.deepEqual([normal.status, slow.status, again.status], [200, 200, 200]);
    assert.equal(eleven[1].raw, eleven[0].raw, "the normal request: no voice_settings at all");
    assert.equal(eleven[2].raw, eleven[0].raw);
    assert.equal(normal.headers.get(PLAYBACK_RATE_HEADER), null);
    assert.equal(slow.headers.get(PLAYBACK_RATE_HEADER), String(SLOW_RATE));
    assert.equal(again.headers.get(PLAYBACK_RATE_HEADER), String(SLOW_RATE));
    assert.equal(settingsReads.length, 1, "a failed read is kept a while too, not retried per clip");
  } finally {
    settingsStatus = 200;
    clearVoiceLists();
  }
  // Once it can be read again, the provider slows it.
  const ok = await say(sam, { pace: "slow" });
  assert.equal(ok.headers.get(PLAYBACK_RATE_HEADER), null);
  assert.deepEqual(eleven.at(-1).body.voice_settings, { ...KEPT, speed: SLOW_RATE });
});

test("speak, ElevenLabs v4 (no speed control): nothing is sent to the provider, and the reply tells the browser to play the clip slower", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_v4", voices: ELEVEN_VOICES });
  eleven.length = 0;
  clearVoiceLists();
  settingsReads.length = 0;
  const normal = await say(sam);
  const slow = await say(sam, { pace: "slow" });
  assert.deepEqual([normal.status, slow.status], [200, 200]);
  assert.equal(eleven[1].raw, eleven[0].raw, "the same request: v4 is never sent a speed");
  assert.deepEqual(settingsReads, [], "no stored-settings read for a model that takes no speed");
  assert.equal(normal.headers.get(PLAYBACK_RATE_HEADER), null);
  assert.equal(slow.headers.get(PLAYBACK_RATE_HEADER), String(SLOW_RATE));
});

test("speak, Azure: <prosody rate> for a slow piece only; an HD voice gets none and the browser slows it", async () => {
  const sam = await someone({ tts: "azure", voices: { azure: { "es-MX": { "narrator:female": "es-MX-DaliaNeural" } } } });
  azure.length = 0;
  const normal = await say(sam);
  assert.equal(normal.status, 200, normal.text);
  const slow = await say(sam, { pace: "slow" });
  assert.ok(!azure[0].includes("prosody"));
  assert.match(azure[1], /<voice name="es-MX-DaliaNeural"><prosody rate="0\.8">por favor<\/prosody><\/voice>/);
  assert.equal(slow.headers.get(PLAYBACK_RATE_HEADER), null);
  const hd = await someone({ tts: "azure", voices: { azure: { "es-MX": { "narrator:female": "es-MX-Dalia:DragonHDLatestNeural" } } } });
  azure.length = 0;
  const hdSlow = await say(hd, { pace: "slow" });
  assert.equal(hdSlow.status, 200, hdSlow.text);
  assert.ok(!azure[0].includes("prosody"));
  assert.equal(hdSlow.headers.get(PLAYBACK_RATE_HEADER), String(SLOW_RATE));
});

test("speak, macOS: a slow piece is `say -r` at the fixed rate; a normal one passes no rate", () => {
  assert.deepEqual(sayArgs("Paulina", "/tmp/x.wav", SLOW_RATE).slice(0, 4), ["-v", "Paulina", "-r", String(SAY_SLOW_WPM)]);
  assert.ok(!sayArgs("Paulina", "/tmp/x.wav").includes("-r"));
  assert.ok(!sayArgs("Paulina", "/tmp/x.wav", 1).includes("-r"));
  assert.ok(!sayArgs("", "/tmp/x.wav").includes("-v"));
});

test("speak: a pace that isn't one of the two words is a 400 before any provider call (a raw number is never trusted)", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: ELEVEN_VOICES });
  eleven.length = 0;
  for (const pace of [0.1, 0.8, 5, "0.5", "fast", "SLOW", true, { speed: 0.1 }]) {
    const r = await say(sam, { pace });
    assert.equal(r.status, 400, JSON.stringify(pace));
    assert.match(r.body.error, /pace must be normal or slow/);
  }
  assert.equal(eleven.length, 0);
});

test("the character card's sound is natural unless the tone check asks for its careful model: a session's slow pace is a 400 there, before any call", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: ELEVEN_VOICES });
  eleven.length = 0;
  const slow = await sam.call("POST", "/api/voice/sound", { text: "杭", locale: "zh-TW", pace: "slow" });
  assert.equal(slow.status, 400, slow.text);
  assert.equal(eleven.length, 0);
  const r = await sam.call("POST", "/api/voice/sound", { text: "杭", locale: "zh-TW" });
  assert.equal(r.status, 200, r.text);
  assert.equal(eleven.length, 1);
  assert.equal(eleven[0].body.voice_settings, undefined);
  assert.equal(r.headers.get(PLAYBACK_RATE_HEADER), null);
});

test("a turn: the slow part is on the reply's segment, in the stored turn, and back in the next turn's prompt", async () => {
  const sam = await someone({ tts: "elevenlabs", voices: ELEVEN_VOICES });
  const pack = { title: "", created: "", scenario: "market", quick_scenario: "", units: [], overrides: { minutes: 10 }, notes: "" };
  const made = await sam.call("POST", "/api/conversations", { mode: "adult", pack, title: "At the market" });
  assert.equal(made.status, 201, made.text);
  const id = made.body.conversation.id;
  fake.answer("NARRATOR-F: One more time, slowly: <slow><t>por favor</t></slow>. Now you.\nGLOSS: por favor = please");
  const r0 = await sam.call("POST", "/api/voice/turn", { mode: "adult", pack, history: [], message: "", elapsedMs: 0, conversationId: id });
  assert.equal(r0.status, 200, r0.text);
  const want = [{ lang: "native", text: "One more time, slowly:" }, { lang: "target", text: "por favor.", slow: true }, { lang: "native", text: "Now you." }];
  assert.deepEqual(r0.body.lines[0].segments, want);
  assert.equal(r0.body.lines[0].text, "One more time, slowly: por favor. Now you.");
  const [row] = await testDb.query("select lines from turns where conversation_id = $1 and role = 'master' order by idx", [id]);
  assert.deepEqual(row.lines[0].segments, want, "stored as it was spoken");
  // The browser replays its history; a slow flag that isn't `true` is dropped.
  const history = [{ role: "master", lines: r0.body.lines, glosses: r0.body.glosses }];
  const r1 = await sam.call("POST", "/api/voice/turn", { mode: "adult", pack, history, message: "[direct] slow down", elapsedMs: 0, conversationId: id });
  assert.equal(r1.status, 200, r1.text);
  const prompt = fake.lastArgs().join("\n");
  assert.match(prompt, /NARRATOR-F: One more time, slowly: <slow><t>por favor\.<\/t><\/slow> Now you\./);
  // The system prompt carries the rule that makes the mark mean something.
  assert.match(prompt, /only the text inside it is spoken slower/);
});

/* ------------------------- the careful model (ld-ne0.27) ------------------------- */

const sound = (who, extra = {}) => who.call("POST", "/api/voice/sound", { text: "你好", locale: "zh-TW", ...extra });

test("careful model, ElevenLabs with speed control: its own file, at 0.7 with the voice's stored settings; the natural sound is untouched; each is said once", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: ELEVEN_VOICES });
  const at = eleven.length;
  const careful = await sound(sam, { pace: "careful" });
  assert.equal(careful.status, 200, careful.text);
  assert.deepEqual(eleven.at(-1).body.voice_settings, { ...KEPT, speed: 0.7 });
  const natural = await sound(sam);
  assert.equal(natural.status, 200, natural.text);
  assert.equal(eleven.at(-1).body.voice_settings, undefined, "the natural sound is the request it always was");
  assert.equal(eleven.length, at + 2);
  await sound(sam, { pace: "careful" });
  await sound(sam, { pace: "natural" });
  assert.equal(eleven.length, at + 2, "both from the cache after that");
});

test("careful model where the voice can't slow down (Eleven v4): the natural clip, one file, never stretched", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_v4", voices: ELEVEN_VOICES });
  const at = eleven.length;
  const careful = await sound(sam, { pace: "careful" });
  assert.equal(careful.status, 200, careful.text);
  assert.equal(careful.headers.get(PLAYBACK_RATE_HEADER), null);
  assert.equal(eleven.at(-1).body.voice_settings, undefined);
  assert.equal((await sound(sam)).status, 200);
  assert.equal(eleven.length, at + 1, "the natural sound is the same file");
});

test("careful model whose stored settings can't be read: kept as the natural clip, never as the careful one, so the next careful play asks again", async () => {
  // A voice whose stored settings no earlier test has read (they are held in memory).
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: { elevenlabs: { "zh-TW": { "narrator:female": "voice-unread" } } } });
  settingsStatus = 500;
  try {
    const at = eleven.length;
    assert.equal((await sound(sam, { text: "谢谢", pace: "careful" })).status, 200);
    assert.equal(eleven.at(-1).body.voice_settings, undefined, "no speed without the stored settings");
    assert.equal((await sound(sam, { text: "谢谢" })).status, 200);
    assert.equal(eleven.length, at + 1, "the natural sound is the clip just made");
    assert.equal((await sound(sam, { text: "谢谢", pace: "careful" })).status, 200);
    assert.equal(eleven.length, at + 1, "a careful replay meanwhile is the natural file, no call thrown away");
    settingsStatus = 200;
    clearVoiceLists(); // the failed read is held a while; the next play after that asks again
    assert.equal((await sound(sam, { text: "谢谢", pace: "careful" })).status, 200);
    assert.equal(eleven.length, at + 2);
    assert.deepEqual(eleven.at(-1).body.voice_settings, { ...KEPT, speed: 0.7 });
  } finally {
    settingsStatus = 200;
  }
});

test("careful model, Azure: <prosody rate=0.7>; a pace that isn't careful or natural is a 400 on the sound and the phrase audio, before any call", async () => {
  const sam = await someone({ tts: "azure", voices: { azure: { "zh-TW": { "narrator:female": "zh-TW-HsiaoChenNeural" } } } });
  assert.equal((await sound(sam, { pace: "careful" })).status, 200);
  assert.match(azure.at(-1), /<prosody rate="0.7">你好<\/prosody>/);
  const calls = azure.length + eleven.length;
  for (const pace of ["slow", "fast", 0.7, "CAREFUL"]) assert.equal((await sound(sam, { pace })).status, 400, String(pace));
  const r = await sam.call("GET", "/api/practice/audio/00000000-0000-4000-8000-000000000000?pace=fast");
  assert.equal(r.status, 400, r.text);
  assert.equal(azure.length + eleven.length, calls);
});

test("careful model, macOS: `say -r` at the careful rate, below the slow one", async () => {
  const { CAREFUL_RATE, SAY_CAREFUL_WPM } = await import("../voice.mjs");
  assert.ok(SAY_CAREFUL_WPM < SAY_SLOW_WPM);
  assert.deepEqual(sayArgs("Tingting", "/tmp/x.wav", CAREFUL_RATE).slice(0, 4), ["-v", "Tingting", "-r", String(SAY_CAREFUL_WPM)]);
  assert.deepEqual(sayArgs("Tingting", "/tmp/x.wav", SLOW_RATE).slice(0, 4), ["-v", "Tingting", "-r", String(SAY_SLOW_WPM)]);
});

test("careful model that comes back at natural speed, asked twice at once (Compare beside the model button): both get the natural clip, one call, no error (PR #123 review)", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: { elevenlabs: { "zh-TW": { "narrator:female": "voice-unread-2" } } } });
  settingsStatus = 500;
  try {
    const at = eleven.length;
    const [a, b] = await Promise.all([sound(sam, { text: "再见", pace: "careful" }), sound(sam, { text: "再见", pace: "careful" })]);
    assert.deepEqual([a.status, b.status], [200, 200], `${a.text} ${b.text}`);
    assert.equal(a.text, b.text);
    assert.equal(eleven.length, at + 1);
  } finally {
    settingsStatus = 200;
    clearVoiceLists();
  }
});

/* ------------------------- a phrase said again (ld-o7tv) ------------------------- */

const phrase = (who, extra = {}) => who.call("POST", "/api/voice/phrase", { text: "你好嗎", locale: "zh-TW", ...extra });

test("a phrase said again: paid for once, then from the cache; Slow is the voice's own, or the page's to stretch", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: ELEVEN_VOICES });
  let at = eleven.length;
  for (let i = 0; i < 2; i++) assert.equal((await phrase(sam)).status, 200);
  assert.equal(eleven.length, at + 1);
  const slow = await phrase(sam, { pace: "careful" });
  assert.equal(slow.headers.get(PLAYBACK_RATE_HEADER), null, "said slowly already");
  assert.equal(eleven.at(-1).body.voice_settings.speed, 0.7);
  const v4 = await someone({ tts: "elevenlabs", elevenModel: "eleven_v4", voices: ELEVEN_VOICES });
  at = eleven.length;
  assert.equal((await phrase(v4)).headers.get(PLAYBACK_RATE_HEADER), null);
  assert.equal((await phrase(v4, { pace: "careful" })).headers.get(PLAYBACK_RATE_HEADER), "0.7", "the same clip, slowed by the page");
  assert.equal(eleven.length, at + 1);
});

test("a phrase: a closing note in brackets isn't said; nothing to say, too long, a bad locale or pace is a 400 before any call; no session, a 401", async () => {
  const sam = await someone({ tts: "elevenlabs", elevenModel: "eleven_flash_v2_5", voices: ELEVEN_VOICES });
  assert.equal((await phrase(sam, { text: "找錢 (el cambio)" })).status, 200);
  assert.equal(eleven.at(-1).body.text, "找錢");
  const at = eleven.length;
  for (const bad of [{ text: "" }, { text: "?!" }, { text: "好".repeat(201) }, { text: 7 }, { locale: "../x" }, { pace: "slow" }]) assert.equal((await phrase(sam, bad)).status, 400, JSON.stringify(bad));
  assert.equal(eleven.length, at);
  assert.equal((await client(base).call("POST", "/api/voice/phrase", { text: "你好", locale: "zh-TW" })).status, 401);
});

test("an Arabic turn: the prompt asks for the Roman spelling, and it comes back with the phrase", async () => {
  const name = "roman-ar";
  await addUser(testDb.db, name, undefined, { learners: [{ ...ADULT, targetLanguage: "Arabic", targetVariant: "Modern Standard Arabic" }] });
  const who = client(base);
  await who.login(name);
  await who.pick(ADULT.name);
  const pack = { title: "", created: "", scenario: "market", quick_scenario: "", units: [], overrides: { minutes: 10 }, notes: "" };
  const made = await who.call("POST", "/api/conversations", { mode: "adult", pack, title: "Market" });
  fake.answer("NARRATOR-F: Hello is <t>مرحبا</t>.\nGLOSS: مرحبا [marḥaban] = hello | قهوة [قهوة] = coffee");
  const r = await who.call("POST", "/api/voice/turn", { mode: "adult", pack, history: [], message: "", elapsedMs: 0, conversationId: made.body.conversation.id });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.body.glosses, [{ term: "مرحبا", meaning: "hello", reading: "marḥaban" }, { term: "قهوة", meaning: "coffee" }]);
  assert.match(fake.lastArgs().join("\n"), /Roman spelling in square brackets/);
  const [row] = await testDb.query("select reading from phrases where text = 'مرحبا'");
  assert.equal(row.reading, "marḥaban", "the phrase bank keeps it");
});
