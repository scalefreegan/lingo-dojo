// Each language a learner practises has its own native language (ld-6uq,
// migration 0028): a new learner's first language and a language added
// later take the learner's unless the request names another; PUT
// /api/profile's native_language changes only the active language; the
// profile the assembler reads (and so the dojo master) is the language's;
// /api/auth/me lists each language's. Every name here is made up.
//   node --test scripts/tests/native-per-language.http.test.mjs

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serveApi } from "./connect-stack.mjs";
import { copyFixture } from "./helpers.mjs";
import { ADULT, PASSWORD, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";

const root = copyFixture();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-native-"));
process.env.LINGO_CONTENT_DIR = root;
process.env.LINGO_DATA_DIR = dataDir;
process.env.LINGO_ENV_FILE = path.join(dataDir, "no-such.env");

const { apiPlugins } = await import("../../web/server/api.ts");
const { setDb } = await import("../../web/server/db.ts");

let base, close, t;
before(async () => {
  t = await freshDb();
  setDb(t.db);
  ({ base, close } = await serveApi(apiPlugins, { db: t.db }));
});
after(async () => {
  await close();
  await t.close();
});

test("native language per language: defaults from the learner, named on add, changed per language, read by the profile", async () => {
  await addUser(t.db, "robyn", PASSWORD, { learners: [{ ...ADULT, name: "Robyn" }] });
  const c = client(base);
  await c.login("robyn");
  await c.pick("Robyn");

  const me0 = (await c.call("GET", "/api/auth/me")).body;
  assert.equal(me0.learner.languages[0].native_language, "English", "the first language took the learner's");

  // Added with no "from": the learner's. Added from German: German.
  const french = await c.addLanguage({ target_language: "French", level: "A1" });
  assert.equal(french.native_language, "English");
  const arabic = await c.addLanguage({ target_language: "Arabic", level: "A1", native_language: "German" });
  assert.equal(arabic.native_language, "German");

  // The active language (Arabic) is what the profile, and the dojo master, read.
  const content = (await c.call("GET", "/api/content")).body;
  assert.equal(content.profile.native_language, "German");

  // PUT /api/profile changes this language's only; the learner's default stays.
  await c.pickLanguage("French");
  const put = await c.call("PUT", "/api/profile", { native_language: "Dutch" });
  assert.equal(put.status, 200, put.text);
  const me = (await c.call("GET", "/api/auth/me")).body;
  const by = Object.fromEntries(me.learner.languages.map((g) => [g.target_language, g.native_language]));
  assert.deepEqual(by, { Spanish: "English", French: "Dutch", Arabic: "German" });
  assert.equal(me.learner.native_language, "English", "the learner's default is unchanged");

  // A learner edit still takes native_language (the default), not as a language field.
  const patch = await c.call("PATCH", `/api/learners/${c.learnerId}`, { native_language: "English" });
  assert.equal(patch.status, 200, patch.text);
  // Changing the learner's default (Edit learner, ld-qaj) changes no
  // language's; a language added afterwards starts from it.
  assert.equal((await c.call("PATCH", `/api/learners/${c.learnerId}`, { native_language: "Italian" })).status, 200);
  const after = (await c.call("GET", "/api/auth/me")).body;
  assert.equal(after.learner.native_language, "Italian");
  assert.deepEqual(Object.fromEntries(after.learner.languages.map((g) => [g.target_language, g.native_language])), { Spanish: "English", French: "Dutch", Arabic: "German" });
  const greek = await c.addLanguage({ target_language: "Greek", level: "A1" });
  assert.equal(greek.native_language, "Italian");
  // A too-long one is a 400 like any language field.
  const long = await c.call("PATCH", `/api/learners/${c.learnerId}/languages/${arabic.id}`, { native_language: "x".repeat(200) });
  assert.equal(long.status, 400);
});
