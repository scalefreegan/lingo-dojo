// Kids stickers and the grown-up PIN end to end over HTTP
// (web/server/stickers.ts, web/server/pin.ts, scripts/db/stickers.ts,
// scripts/db/pins.ts; docs/DATA.md §Stickers and the grown-up PIN): who
// earns (kids only), a session's stickers once per conversation and only
// when the child spoke, a finish credited only with answers no finish has
// passed, a replayed finish, the day's cap, placing once, another learner's
// stickers, the ledger kept when a sticker is taken away, the pictures a
// sticker may show, and every way the PIN is refused. The real plugin on an
// in-process PGlite with a stand-in `claude` first on PATH (the recap an
// end starts); no model or provider is reached. Every name is made up.
//   node --test scripts/tests/stickers.http.test.mjs

import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serveApi } from "./connect-stack.mjs";
import { fakeClaude } from "./fake-claude.mjs";
import { copyFixture } from "./helpers.mjs";
import { ADULT, KID, PASSWORD, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";

const root = copyFixture();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-data-"));
const imagesDir = path.join(dataDir, "images");
process.env.LINGO_CONTENT_DIR = root;
process.env.LINGO_DATA_DIR = dataDir;
process.env.LINGO_ENV_FILE = path.join(dataDir, "no-such.env");
for (const k of ["ELEVENLABS_API_KEY", "AZURE_SPEECH_KEY", "AZURE_SPEECH_REGION", "OPENAI_API_KEY", "BFL_API_KEY", "LINGO_IMAGE_PROVIDER", "LINGO_IMAGES_DIR"]) delete process.env[k];
// A shared stock picture for grown-ups only, and a plain one.
fs.writeFileSync(
  path.join(root, "pictures.yaml"),
  ["categories:", "  Animals:", "    - { id: dog, description: a friendly brown dog, words: [dog] }", "  Drinks:", "    - { id: stout, description: a pint of stout, words: [stout], adults: true }", ""].join("\n"),
);

const { apiPlugins } = await import("../../web/server/api.ts");
const { settleStickers } = await import("../../web/server/stickers.ts");
const { resetPinThrottle } = await import("../../web/server/pin.ts");
const { settlePictureFills, resetPictureMemory } = await import("../../web/server/pictures.ts");
const { settleExtractions } = await import("../../web/server/extraction.ts");
const { settlePoolWords } = await import("../../web/server/picturePool.ts");
const { PICTURE_THEME, pictureKey, stockKey } = await import("../pictures.mjs");
const { writePicture, writeStockPicture } = await import("../picture-store.mjs");
const { earnForSession, stickerBook } = await import("../db/stickers.ts");
for (const id of ["dog", "stout"]) writeStockPicture(PICTURE_THEME.id, id, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), "image/jpeg", { dir: imagesDir });

const fake = fakeClaude();
const testDb = await freshDb();
const q = testDb.query;
let base, close;
// Every line the server logs, to show the PIN never reaches one.
const logged = [];
const realLog = { log: console.log, warn: console.warn, error: console.error };
before(async () => {
  fake.install();
  for (const k of Object.keys(realLog)) console[k] = (...a) => (logged.push(a.map(String).join(" ")), realLog[k](...a));
  ({ base, close } = await serveApi(apiPlugins, { db: testDb.db }));
});
after(async () => {
  await settle();
  Object.assign(console, realLog);
  fake.restore();
  await close();
  await testDb.close();
});
beforeEach(() => {
  resetPinThrottle();
  resetPictureMemory();
});
async function settle() {
  await settleStickers();
  await settleExtractions();
  await settlePictureFills();
  await settlePoolWords();
}

let n = 0;
/** A logged-in account with these learners, the first one picked. */
async function someone(learners = [KID]) {
  const name = `user${++n}`;
  const made = await addUser(testDb.db, name, undefined, { learners });
  const c = client(base);
  await c.login(name);
  await c.pick(learners[0].name);
  c.username = name;
  c.userId = made.user.id;
  return c;
}

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

/** Words added by hand; each with a ready picture of its own unless `stock`
 *  names a concept (then that shared picture). */
async function words(who, list) {
  const ids = {};
  const [lp] = await q("select id, learner_id from language_profiles where id = $1", [who.languageId]);
  for (const w of list) {
    const [text, stock] = Array.isArray(w) ? w : [w, null];
    const meaning = `m-${text}`;
    const r = await who.call("POST", "/api/phrases", { text, meaning, starred: false });
    assert.equal(r.status, 201, r.text);
    ids[text] = r.body.phrase.id;
    const file = stock ? stockKey(PICTURE_THEME.id, stock) : crypto.randomBytes(32).toString("hex");
    if (!stock) writePicture(file, PNG, "image/png", { dir: imagesDir });
    await q(
      `insert into phrase_pictures (phrase_id, learner_id, language_profile_id, phrase_key, status, description, file, content_type, theme, stock_id)
       values ($1, $2, $3, $4, 'ready', 'a picture', $5, $6, $7, $8)`,
      [ids[text], lp.learner_id, lp.id, pictureKey({ text, meaning }), file, stock ? "image/jpeg" : "image/png", PICTURE_THEME.id, stock],
    );
  }
  return ids;
}

/** A conversation of this learner's language with `lines` said by the child
 *  and the words `seen` glossed in it, ended through the route. */
async function session(who, lines, seen = [], mode = "kids") {
  const [lp] = await q("select id, learner_id from language_profiles where id = $1", [who.languageId]);
  const [c] = await q(
    `insert into conversations (learner_id, language_profile_id, pack_snapshot, title, mode, target_language) values ($1, $2, '{}', 'Park', $3, 'German') returning id`,
    [lp.learner_id, lp.id, mode],
  );
  let idx = 0;
  for (const text of lines) {
    await q(`insert into turns (conversation_id, learner_id, language_profile_id, idx, role, text) values ($1, $2, $3, $4, 'master', 'Hallo!')`, [c.id, lp.learner_id, lp.id, idx++]);
    await q(`insert into turns (conversation_id, learner_id, language_profile_id, idx, role, text) values ($1, $2, $3, $4, 'learner', $5)`, [c.id, lp.learner_id, lp.id, idx++, text]);
  }
  for (const phraseId of seen) {
    await q(`insert into phrase_sightings (phrase_id, learner_id, language_profile_id, conversation_id, source) values ($1, $2, $3, $4, 'gloss')`, [phraseId, lp.learner_id, lp.id, c.id]);
  }
  const e = await who.call("POST", `/api/conversations/${c.id}/end`);
  assert.equal(e.status, 200, e.text);
  await settle();
  return c.id;
}

/** A word game played through: every round answered (its first picture). */
async function playGame(who) {
  const s = await who.call("POST", "/api/game/start", {});
  assert.equal(s.status, 200, s.text);
  let answered = 0;
  for (const r of s.body.rounds) {
    const a = await who.call("POST", "/api/game/answer", { phraseId: r.phraseId, version: r.version, revision: r.revision, submitId: crypto.randomUUID(), pictureId: r.choices[0].id });
    assert.equal(a.status, 200, a.text);
    answered++;
  }
  await settle();
  return answered;
}

// The page's zone is the server's here, so a session's end (the server's
// zone) and a finish count in the same day whatever the hour.
const finish = (who, rounds, submitId = crypto.randomUUID()) => who.call("POST", "/api/game/finish", { submitId, rounds, tz: -new Date().getTimezoneOffset() });
const lessons = (who) => q("select kind, earned, rounds, day::text as day from sticker_lessons where learner_id = $1 order by created_at", [who.learnerId]);
const WORDS = ["der Hund", "die Katze", "der Ball", "das Haus", "der Baum"];

test("an adult learner earns nothing and sees an empty book; every other sticker route is a 403", async () => {
  const sam = await someone([ADULT]);
  const book = await sam.call("GET", "/api/stickers");
  assert.equal(book.status, 200);
  assert.deepEqual(book.body, { kids: false, stickers: [], piles: { waiting: 0, build: 0, jar: 0 }, pin: { set: false, lockedFor: 0 }, goal: null, shelf: [] });
  for (const [m, url, body] of [
    ["POST", "/api/game/finish", { submitId: "abcdefgh12", rounds: 8 }],
    ["GET", "/api/stickers/pin"],
    ["POST", "/api/stickers/pin", { password: PASSWORD, pin: "1234" }],
    ["POST", `/api/stickers/${crypto.randomUUID()}/place`, { where: "jar" }],
    ["GET", "/api/stickers/grownup"],
  ]) {
    assert.equal((await sam.call(m, url, body)).status, 403, `${m} ${url}`);
  }
  // An adult session where they spoke plenty earns nothing either.
  await words(sam, ["el perro"]);
  await session(sam, ["hola", "sí", "gracias", "adiós"], [], "adult");
  assert.deepEqual(await lessons(sam), []);
});

test("a kids session the child spoke in earns three stickers, its own words first, once per conversation", async () => {
  const pip = await someone();
  const ids = await words(pip, WORDS);
  const cid = await session(pip, ["hallo", "ja", "Hund!"], [ids["der Ball"], ids["das Haus"]]);
  const r = await pip.call("GET", `/api/stickers/session/${cid}`);
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.stickers.length, 3);
  assert.deepEqual(r.body.stickers.slice(0, 2).map((s) => s.word), ["der Ball", "das Haus"], "the session's own words first");
  assert.ok(r.body.stickers.every((s) => s.pile === "waiting" && s.picture && s.hear && s.lang === "de-DE"));
  assert.equal(r.body.capped, false);
  assert.deepEqual(r.body.today, { lessons: 1, cap: 3, full: false });
  // Ending again changes nothing; counting it again (the hook twice) replays.
  assert.equal((await pip.call("POST", `/api/conversations/${cid}/end`)).status, 200);
  await settle();
  const again = await earnForSession(testDb.db, pip.learnerId, { conversationId: cid, turns: 3, spoke: true, day: "2026-11-29", drafts: [] });
  assert.equal(again.replayed, true);
  assert.equal(again.stickers.length, 3);
  assert.equal((await lessons(pip)).length, 1);
  const book = (await pip.call("GET", "/api/stickers")).body;
  assert.equal(book.stickers.length, 3);
  assert.deepEqual(book.piles, { waiting: 3, build: 0, jar: 0 });
  // Its picture is served, with its own URL; another ref is a 404.
  const s = book.stickers[0];
  const pic = await pip.call("GET", `/api/stickers/${s.id}/picture/${s.picture}`);
  assert.equal(pic.status, 200);
  assert.match(pic.headers.get("cache-control"), /immutable/);
  assert.equal((await pip.call("GET", `/api/stickers/${s.id}/picture/${"0".repeat(64)}`)).status, 404);
});

test("a session the background count missed is counted when its stickers are asked for, on the day it ended", async () => {
  const pip = await someone();
  await words(pip, WORDS);
  const cid = await session(pip, ["hallo", "ja", "Hund!"]);
  // As after a restart between End and the count: ended, no lesson.
  await q(`delete from stickers where learner_id = $1`, [pip.learnerId]);
  await q(`delete from sticker_lessons where learner_id = $1`, [pip.learnerId]);
  // Just ended: the background count may still be on its way.
  assert.equal((await pip.call("GET", `/api/stickers/session/${cid}`)).body.pending, true);
  // Ended long ago (any session from before stickers existed): never
  // counted by being asked about, however often.
  await q(`update conversations set ended_at = now() - interval '2 days' where id = $1`, [cid]);
  const old = (await pip.call("GET", `/api/stickers/session/${cid}`)).body;
  assert.deepEqual([old.stickers.length, old.none, old.pending], [0, true, undefined]);
  assert.equal((await lessons(pip)).length, 0);
  assert.equal((await pip.call("GET", "/api/stickers")).body.stickers.length, 0);
  // Ended within the day: counted now, on the day it ended.
  await q(`update conversations set ended_at = now() - interval '5 hours' where id = $1`, [cid]);
  const r = (await pip.call("GET", `/api/stickers/session/${cid}`)).body;
  assert.equal(r.stickers.length, 3);
  assert.equal(r.pending, undefined);
  assert.ok(r.stickers.every((s) => s.pile === "waiting"));
  const [lesson] = await lessons(pip);
  const [{ day }] = await q(`select to_char(ended_at + make_interval(mins => $2) - interval '4 hours', 'YYYY-MM-DD') as day from conversations where id = $1`, [cid, -new Date().getTimezoneOffset()]);
  assert.equal(String(lesson.day).slice(0, 10), day, "the day it ended, by the server's clock and the 4 a.m. rollover");
  assert.equal((await lessons(pip)).length, 1);
  assert.equal((await pip.call("GET", `/api/stickers/session/${cid}`)).body.stickers.length, 3, "asked again: the same three");
  assert.equal((await lessons(pip)).length, 1);
});

test("a session where the child said too little earns nothing; one with no pictures earns plain stars", async () => {
  const pip = await someone();
  const quiet = await session(pip, ["hallo", ""]);
  const r = (await pip.call("GET", `/api/stickers/session/${quiet}`)).body;
  assert.deepEqual([r.stickers.length, r.none, r.capped], [0, true, false]);
  // No word has a picture a child may see (the only one is grown-ups only).
  await words(pip, [["das Bier", "stout"]]);
  const spoke = await session(pip, ["eins", "zwei", "drei"]);
  const s = (await pip.call("GET", `/api/stickers/session/${spoke}`)).body;
  assert.equal(s.stickers.length, 3);
  assert.ok(s.stickers.every((x) => x.word === null && x.picture === null), "stars, never the adults-only picture");
});

test("a finish needs a game's answers that no finish passed; a resend replays; the next needs new answers", async () => {
  const pip = await someone();
  await words(pip, WORDS);
  assert.equal((await finish(pip, 8)).status, 409, "no answers at all");
  const answered = await playGame(pip);
  assert.equal(answered, 5);
  assert.equal((await finish(pip, 8)).status, 409, "the page claims more rounds than were answered");
  const submitId = crypto.randomUUID();
  const a = await finish(pip, answered, submitId);
  assert.equal(a.status, 200, a.text);
  assert.equal(a.body.stickers.length, 2);
  assert.ok(a.body.stickers.every((s) => s.word && s.source === "game"));
  const b = await finish(pip, answered, submitId);
  assert.equal(b.status, 200);
  assert.equal(b.body.replayed, true);
  assert.deepEqual(b.body.stickers.map((s) => s.id), a.body.stickers.map((s) => s.id), "the same stickers, none new");
  assert.equal((await finish(pip, answered)).status, 409, "the same answers can't earn twice");
  assert.equal((await finish(pip, 1)).status, 409, "nor with a smaller claim");
  assert.equal((await q("select count(*)::int n from stickers where learner_id = $1", [pip.learnerId]))[0].n, 2);
  assert.equal((await lessons(pip)).length, 1, "a refused finish stores nothing");
});

test("the day's cap: three lessons earn, the fourth earns nothing and says so kindly", async () => {
  const pip = await someone();
  const ids = await words(pip, WORDS);
  for (let i = 0; i < 3; i++) await session(pip, ["a", "b", "c"], [ids["der Hund"]]);
  const answered = await playGame(pip);
  const r = await finish(pip, answered);
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.body.stickers.length, r.body.capped], [0, true]);
  assert.deepEqual(r.body.today, { lessons: 3, cap: 3, full: true });
  const fifth = await session(pip, ["x", "y", "z"]);
  const s = (await pip.call("GET", `/api/stickers/session/${fifth}`)).body;
  assert.deepEqual([s.stickers.length, s.capped], [0, true]);
  assert.deepEqual((await lessons(pip)).map((l) => l.earned), [3, 3, 3, 0, 0]);
  assert.equal((await pip.call("GET", "/api/stickers")).body.stickers.length, 9);
});

test("the child places a sticker once; another learner, of this account or another, never sees or places it", async () => {
  const pip = await someone([KID, { ...KID, name: "Wren" }]);
  await words(pip, WORDS);
  const cid = await session(pip, ["a", "b", "c"]);
  const [s1, s2] = (await pip.call("GET", `/api/stickers/session/${cid}`)).body.stickers;
  const p = await pip.call("POST", `/api/stickers/${s1.id}/place`, { where: "build" });
  assert.equal(p.status, 200, p.text);
  assert.equal(p.body.sticker.pile, "build");
  assert.deepEqual(p.body.piles, { waiting: 2, build: 1, jar: 0 });
  assert.equal((await pip.call("POST", `/api/stickers/${s1.id}/place`, { where: "jar" })).status, 409, "placing again is a grown-up's move");
  assert.equal((await pip.call("POST", `/api/stickers/${s2.id}/place`, { where: "shelf" })).status, 400);
  // Another account's kids learner.
  const kim = await someone();
  assert.equal((await kim.call("POST", `/api/stickers/${s2.id}/place`, { where: "jar" })).status, 404);
  assert.equal((await kim.call("GET", `/api/stickers/${s1.id}/picture/${s1.picture}`)).status, 404);
  assert.deepEqual((await kim.call("GET", "/api/stickers")).body.stickers, []);
  // The same account's other kids learner.
  await pip.pick("Wren");
  assert.equal((await pip.call("POST", `/api/stickers/${s2.id}/place`, { where: "jar" })).status, 404);
  assert.deepEqual((await pip.call("GET", "/api/stickers")).body.stickers, []);
  assert.equal((await pip.call("GET", `/api/stickers/session/${cid}`)).status, 404, "another learner's conversation");
});

test("the PIN: set only with the password, never in a reply or a log; wrong, missing and locked are refused", async () => {
  const pip = await someone();
  await words(pip, WORDS);
  const pin = (p) => ({ "X-Grownup-Pin": p });
  assert.deepEqual((await pip.call("GET", "/api/stickers/pin")).body, { set: false, lockedFor: 0 });
  assert.equal((await pip.call("POST", "/api/stickers/grownup/add", { count: 1 })).body.code, "pin_unset");
  // Choosing it needs the account's password.
  const bad = await pip.call("POST", "/api/stickers/pin", { password: "not the password", pin: "4821" });
  assert.deepEqual([bad.status, bad.body.code], [403, "pin_password"]);
  assert.equal((await pip.call("POST", "/api/stickers/pin", { pin: "4821" })).status, 400);
  assert.equal((await pip.call("POST", "/api/stickers/pin", { password: PASSWORD, pin: "48a1" })).status, 400);
  const ok = await pip.call("POST", "/api/stickers/pin", { password: PASSWORD, pin: "4821" });
  assert.equal(ok.status, 200);
  assert.doesNotMatch(ok.text, /4821/);
  const [row] = await q("select pin_hash from grownup_pins where family_id = $1", [pip.userId]);
  assert.match(row.pin_hash, /^scrypt\$/);
  assert.doesNotMatch(row.pin_hash, /4821/);
  // No PIN sent: asked for, not counted. Then the right one works.
  assert.deepEqual([(await pip.call("GET", "/api/stickers/grownup")).body.code], ["pin_needed"]);
  const add = await pip.call("POST", "/api/stickers/grownup/add", { count: 2, where: "jar", note: "Helped tidy up" }, pin("4821"));
  assert.equal(add.status, 201, add.text);
  assert.equal(add.body.stickers.length, 2);
  assert.ok(add.body.stickers.every((s) => s.source === "adjust" && s.pile === "jar"));
  // Five wrong in a row lock it for a minute, the right one included.
  for (let i = 0; i < 4; i++) assert.equal((await pip.call("GET", "/api/stickers/grownup", undefined, pin("0000"))).body.code, "pin_wrong");
  const fifth = await pip.call("GET", "/api/stickers/grownup", undefined, pin("0000"));
  assert.deepEqual([fifth.status, fifth.body.code], [429, "pin_locked"]);
  assert.ok(Number(fifth.headers.get("retry-after")) > 0);
  assert.equal((await pip.call("GET", "/api/stickers/grownup", undefined, pin("4821"))).status, 429);
  assert.ok((await pip.call("GET", "/api/stickers/pin")).body.lockedFor > 0);
  // Malformed is a wrong try too; the lock is in the database, not the process.
  const [{ fails, locked_until }] = await q("select fails, locked_until from grownup_pins where family_id = $1", [pip.userId]);
  assert.equal(fails, 0);
  assert.ok(new Date(locked_until) > new Date());
  await q("update grownup_pins set locked_until = now() - interval '1 second' where family_id = $1", [pip.userId]);
  assert.equal((await pip.call("GET", "/api/stickers/grownup", undefined, pin("12345"))).body.code, "pin_wrong");
  const ledger = await pip.call("GET", "/api/stickers/grownup", undefined, pin("4821"));
  assert.equal(ledger.status, 200);
  assert.equal(ledger.body.moves[0].note, "Helped tidy up");
  assert.equal((await q("select fails from grownup_pins where family_id = $1", [pip.userId]))[0].fails, 0, "the right PIN starts the count over");
  // Changing it asks for the password again, and the old PIN stops working.
  assert.equal((await pip.call("POST", "/api/stickers/pin", { password: PASSWORD, pin: "7777" })).status, 200);
  assert.equal((await pip.call("GET", "/api/stickers/grownup", undefined, pin("4821"))).body.code, "pin_wrong");
  assert.equal((await pip.call("GET", "/api/stickers/grownup", undefined, pin("7777"))).status, 200);
  // Another account has its own PIN (none yet).
  const kim = await someone();
  assert.equal((await kim.call("GET", "/api/stickers/grownup", undefined, pin("7777"))).body.code, "pin_unset");
  assert.ok(!logged.some((l) => /4821|7777/.test(l)), "no log line names a PIN");
});

test("a grown-up moves and takes away stickers with the PIN; the ledger keeps every row", async () => {
  const pip = await someone();
  await words(pip, WORDS);
  await pip.call("POST", "/api/stickers/pin", { password: PASSWORD, pin: "2468" });
  const pin = { "X-Grownup-Pin": "2468" };
  const cid = await session(pip, ["a", "b", "c"]);
  const [s1, s2] = (await pip.call("GET", `/api/stickers/session/${cid}`)).body.stickers;
  await pip.call("POST", `/api/stickers/${s1.id}/place`, { where: "build" });
  assert.equal((await pip.call("POST", `/api/stickers/grownup/${s1.id}/move`, { where: "jar" })).status, 403, "a move needs the PIN");
  const m = await pip.call("POST", `/api/stickers/grownup/${s1.id}/move`, { where: "jar" }, pin);
  assert.equal(m.status, 200, m.text);
  assert.deepEqual(m.body.piles, { waiting: 2, build: 0, jar: 1 });
  assert.equal((await pip.call("POST", `/api/stickers/grownup/${s1.id}/move`, { where: "jar" }, pin)).status, 409, "already there");
  const rm = await pip.call("POST", `/api/stickers/grownup/${s2.id}/remove`, { note: "Added by mistake" }, pin);
  assert.equal(rm.status, 200, rm.text);
  assert.deepEqual(rm.body.piles, { waiting: 1, build: 0, jar: 1 });
  assert.equal((await pip.call("POST", `/api/stickers/grownup/${s2.id}/remove`, {}, pin)).status, 404, "gone already");
  // Nothing deleted: the row is kept as removed, and its moves are all there.
  const [row] = await q("select pile from stickers where id = $1", [s2.id]);
  assert.equal(row.pile, "removed");
  const moves = await q("select reason, from_pile, to_pile, note from sticker_moves where learner_id = $1 order by id", [pip.learnerId]);
  assert.deepEqual(moves.map((x) => x.reason), ["earned", "earned", "earned", "placed", "moved", "removed"]);
  assert.equal(moves.at(-1).note, "Added by mistake");
  assert.equal((await pip.call("GET", "/api/stickers")).body.stickers.length, 2, "the book leaves a removed sticker out");
  // stickers.pile always agrees with the ledger's sum.
  const piles = await q("select pile, count(*)::int n from stickers where learner_id = $1 group by pile", [pip.learnerId]);
  assert.deepEqual(Object.fromEntries(piles.map((p) => [p.pile, p.n])), { waiting: 1, jar: 1, removed: 1 });
  // An update or delete of the ledger is never made by the app; the db
  // layer has no such call (checked by reading its exports).
  const mod = await import("../db/stickers.ts");
  assert.ok(!Object.keys(mod).some((k) => /delete|update/i.test(k)));
});

test("a deleted word keeps its sticker's word; a removed picture shows a star; an adults-only flag set later hides a stock one", async () => {
  const pip = await someone();
  const ids = await words(pip, [...WORDS.slice(0, 2), ["der Dackel", "dog"]]);
  const cid = await session(pip, ["a", "b", "c"], [ids["der Hund"], ids["die Katze"], ids["der Dackel"]]);
  const got = (await pip.call("GET", `/api/stickers/session/${cid}`)).body.stickers;
  assert.deepEqual(got.map((s) => s.word), ["der Hund", "die Katze", "der Dackel"]);
  assert.equal((await pip.call("DELETE", `/api/phrases/${ids["der Hund"]}`)).status, 200);
  await q("update phrase_pictures set status = 'removed', file = null, content_type = null, theme = null, stock_id = null where phrase_id = $1", [ids["die Katze"]]);
  fs.writeFileSync(path.join(root, "pictures.yaml"), fs.readFileSync(path.join(root, "pictures.yaml"), "utf8").replace("words: [dog] }", "words: [dog], adults: true }"));
  const book = (await pip.call("GET", "/api/stickers")).body.stickers;
  const by = Object.fromEntries(book.map((s) => [s.word, s]));
  assert.equal(by["der Hund"].phraseId, null, "the word stays when its phrase goes");
  assert.equal(by["der Hund"].hear, false);
  assert.equal(by["die Katze"].picture, null, "a picture a grown-up removed isn't shown");
  assert.equal(by["der Dackel"].picture, null, "a stock picture now for grown-ups only isn't shown");
  assert.equal((await pip.call("GET", `/api/stickers/${got[2].id}/picture/${got[2].picture}`)).status, 404);
  const rows = await stickerBook(testDb.db, pip.learnerId);
  assert.equal(rows.length, 3);
});
