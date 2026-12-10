// PUT /api/auth/learner with a languageId (ld-hyl: a flag stamp on Who's
// practicing): the session lands on that language, not the last-used one;
// another learner's, an archived or a made-up language is a 404 and leaves
// the session where it was; a languageId that isn't a string, or with no
// learner, is a 400. Every name here is made up.
//   node --test scripts/tests/pick-language.http.test.mjs

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serveApi } from "./connect-stack.mjs";
import { copyFixture } from "./helpers.mjs";
import { ADULT, KID, PASSWORD, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";
import { archiveLanguageProfile, createLanguageProfile } from "../db/accounts.ts";

const root = copyFixture();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-pick-"));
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

test("picking a learner on a named language", async () => {
  const { user, learners } = await addUser(t.db, "robyn", PASSWORD, { learners: [{ ...ADULT, name: "Robyn" }, { ...KID, name: "Juniper" }] });
  const [robyn, juniper] = learners;
  const french = await createLanguageProfile(t.db, robyn.id, { targetLanguage: "French" });
  const arabic = await createLanguageProfile(t.db, robyn.id, { targetLanguage: "Arabic" });
  await archiveLanguageProfile(t.db, user.id, robyn.id, arabic.id);
  const c = client(base);
  await c.login("robyn");

  const pick = (body) => c.call("PUT", "/api/auth/learner", body);
  const r = await pick({ learnerId: robyn.id, languageId: french.id });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.body.learner.id, r.body.language.id], [robyn.id, french.id]);

  // Without one: the last used (French, just now).
  const again = await pick({ learnerId: robyn.id });
  assert.equal(again.body.language.id, french.id);

  // Spanish by its stamp.
  const es = await pick({ learnerId: robyn.id, languageId: robyn.language.id });
  assert.equal(es.body.language.id, robyn.language.id);

  for (const [what, body] of [
    ["another learner's language", { learnerId: robyn.id, languageId: juniper.language.id }],
    ["an archived language", { learnerId: robyn.id, languageId: arabic.id }],
    ["a made-up id", { learnerId: robyn.id, languageId: "not-a-uuid" }],
  ]) {
    const no = await pick(body);
    assert.equal(no.status, 404, what);
    const me = (await c.call("GET", "/api/auth/me")).body;
    assert.equal(me.language.id, robyn.language.id, `${what}: the session stayed where it was`);
  }
  assert.equal((await pick({ learnerId: robyn.id, languageId: 7 })).status, 400);
  assert.equal((await pick({ learnerId: null, languageId: french.id })).status, 400);
});
