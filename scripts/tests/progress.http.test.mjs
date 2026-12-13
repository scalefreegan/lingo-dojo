// The Progress page over HTTP (docs/DATA.md §Progress and belts, ld-j09.1):
// GET /api/progress (no session 401, a stale page 409, a bad tz 400, the
// reply's shape and counts), the household listing the account's learners,
// kids too, with numbers only and never another account's, and the locale
// every language profile now carries for its flag. On the real plugin with
// an in-process PGlite. Every name here is made up.
//   node --test scripts/tests/progress.http.test.mjs

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serveApi } from "./connect-stack.mjs";
import { copyFixture } from "./helpers.mjs";
import { ADULT, KID, addUser, client, tab } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";

const root = copyFixture();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-data-"));
process.env.LINGO_CONTENT_DIR = root;
process.env.LINGO_DATA_DIR = dataDir;
process.env.LINGO_EXPORTS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-exports-"));
process.env.LINGO_ENV_FILE = path.join(dataDir, "no-such.env");
for (const k of ["ELEVENLABS_API_KEY", "AZURE_SPEECH_KEY", "AZURE_SPEECH_REGION"]) delete process.env[k];

const { apiPlugins } = await import("../../web/server/api.ts");

const testDb = await freshDb();
const q = testDb.query;
let base, close;
before(async () => {
  ({ base, close } = await serveApi(apiPlugins, { db: testDb.db }));
});
after(async () => {
  await close();
  await testDb.close();
});

let n = 0;
/** A new account with these learners, logged in, the first one picked. */
async function account(learners = [ADULT]) {
  const name = `user${++n}`;
  const made = await addUser(testDb.db, name, undefined, { learners });
  const c = client(base);
  await c.login(name);
  await c.pick(learners[0].name);
  return { c, ...made };
}

const progress = (c, tz = "0") => c.call("GET", `/api/progress?tz=${encodeURIComponent(tz)}`);

test("no session is a 401; a page showing another learner or language is 409 stale_learner; only GET", async () => {
  assert.equal((await client(base).call("GET", "/api/progress")).status, 401);
  const { c } = await account();
  const spanish = c.languageId;
  await c.addLanguage({ target_language: "German", level: "A1" });
  const old = tab(base, c);
  old.languageId = spanish;
  const r = await progress(old);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "stale_learner");
  assert.equal((await progress(c)).status, 200);
  assert.equal((await c.call("POST", "/api/progress", {})).status, 405);
  assert.equal((await c.call("GET", "/api/progress/x")).status, 404);
});

/** Every conversation without a turn gets a learner line: a session counts
 *  only when the learner said something. */
const SAID = `insert into turns (conversation_id, learner_id, language_profile_id, idx, role, text)
  select c.id, c.learner_id, c.language_profile_id, 0, 'learner', 'hola' from conversations c
  where not exists (select 1 from turns t where t.conversation_id = c.id)`;

test("a kids learner is refused: no streak for kids, and the page is a grown-up's", async () => {
  const { c } = await account([KID, ADULT]);
  const r = await progress(c);
  assert.equal(r.status, 403);
  assert.deepEqual(Object.keys(r.body), ["error"]);
});

test("a tz that isn't whole minutes within ±14 h is a 400; none is UTC", async () => {
  const { c } = await account();
  for (const bad of ["abc", "1.5", "900", "-841"]) assert.equal((await progress(c, bad)).status, 400, bad);
  assert.equal((await c.call("GET", "/api/progress")).status, 200);
  assert.equal((await progress(c, "-420")).status, 200);
});

test("the reply: per language with its locale and belt, the streak, totals, 12 weeks of days", async () => {
  const { c, learners } = await account();
  const sam = learners[0];
  const empty = (await progress(c)).body;
  assert.deepEqual(empty.streak, { current: 0, longest: 0 });
  assert.deepEqual(empty.totals, { known: 0, sessions: 0, minutes: 0, answers: 0 });
  assert.equal(empty.activeAnswers, 5);
  const [es0] = empty.languages;
  assert.deepEqual(
    { ...es0, id: undefined },
    {
      id: undefined, target_language: "Spanish", target_variant: "Mexican Spanish", locale: "es-MX", level: "A2",
      words: { all: 0, known: 0, learning: 0 }, belt: { id: "white", name: "White", min: 0 }, next: { id: "yellow", name: "Yellow", min: 10 }, toNext: 10,
      sessions: 0, minutes: 0, answers: 0, lastActive: null,
    },
  );
  assert.ok(empty.days.length >= 78 && empty.days.length <= 84, `${empty.days.length} days`);
  assert.ok(empty.days.every((d) => d.level === 0));

  // Twelve phrases well known, a session finished an hour ago, and one yesterday.
  for (let i = 0; i < 12; i++) {
    const [p] = await q(
      `insert into phrases (learner_id, language_profile_id, lang, text, norm, source) values ($1, $2, 'es', $3, $3, 'manual') returning id`,
      [sam.id, sam.language.id, `palabra${i}`],
    );
    await q(`insert into cards (phrase_id, learner_id, language_profile_id, skill, state, reps, stability) values ($1, $2, $3, 'recognize', 2, 3, 30)`, [p.id, sam.id, sam.language.id]);
  }
  const conv = (startedAgo, minutes) =>
    q(
      `insert into conversations (learner_id, language_profile_id, pack_snapshot, title, mode, target_language, started_at, ended_at, extraction_status)
       values ($1, $2, '{}', 'Market', 'adult', 'Spanish', now() - $3::interval, now() - $3::interval + $4::interval, 'done')`,
      [sam.id, sam.language.id, startedAgo, `${minutes} minutes`],
    ).then(() => q(SAID));
  await conv("1 hour", 10);
  await conv("25 hours", 5);
  const r = (await progress(c)).body;
  const [es] = r.languages;
  assert.deepEqual([es.words.known, es.belt.id, es.next.id, es.toNext, es.sessions, es.minutes], [12, "yellow", "orange", 13, 2, 15]);
  assert.deepEqual(r.totals, { known: 12, sessions: 2, minutes: 15, answers: 0 });
  assert.ok(r.streak.current >= 1 && r.streak.current <= 2, JSON.stringify(r.streak));
  assert.ok(r.days.at(-1).level === 2 || r.days.at(-2).level === 2);
  assert.equal(r.household[0].current, true);
  assert.equal(r.household[0].streak, r.streak.current);
});

test("the household: the account's live learners, kids too, numbers only; never another account's", async () => {
  const { c, learners } = await account([ADULT, KID]);
  const [, pip] = learners;
  await addUser(testDb.db, `other${++n}`, undefined, { learners: [{ ...ADULT, name: "Kit" }] });
  // An archived learner of this account isn't listed.
  await q(`insert into learners (family_id, name, mode) select family_id, 'Gone', 'adult' from learners where id = $1`, [pip.id]);
  await q(`update learners set archived_at = now() where name = 'Gone'`);
  await q(
    `insert into conversations (learner_id, language_profile_id, pack_snapshot, title, mode, target_language, ended_at, extraction_status)
     values ($1, $2, '{}', 'Zoo', 'kids', 'German', now(), 'done')`,
    [pip.id, pip.language.id],
  );
  await q(SAID);

  const r = (await progress(c)).body;
  assert.deepEqual(r.household.map((h) => [h.name, h.mode, h.current]), [["Sam", "adult", true], ["Pip", "kids", false]]);
  const kid = r.household[1];
  assert.deepEqual(Object.keys(kid).sort(), ["current", "id", "languages", "mode", "name", "streak"]);
  assert.deepEqual(kid.languages.map((l) => ({ ...l, id: undefined })), [
    { id: undefined, target_language: "German", target_variant: "Standard German (Germany)", locale: "de-DE", known: 0, sessions: 1, answers: 0 },
  ]);
  assert.equal(kid.streak, 1);
  // The adult's own page is the adult's: the kid's session isn't in its totals.
  assert.equal(r.totals.sessions, 0);
  assert.ok(!JSON.stringify(r).includes("Kit"));
  assert.ok(!JSON.stringify(r).includes("Zoo"), "no titles or text");
});

test("every language profile carries its locale, for the flag (and History's rows theirs)", async () => {
  const { c } = await account();
  await c.addLanguage({ target_language: "Mandarin Chinese", target_variant: "Taiwan Mandarin", level: "A1" });
  const me = (await c.call("GET", "/api/auth/me")).body;
  assert.deepEqual(me.learner.languages.map((l) => [l.target_language, l.locale]), [["Spanish", "es-MX"], ["Mandarin Chinese", "zh-TW"]]);
  assert.equal(me.language.locale, "zh-TW");
  // A language the locale table doesn't know: no locale, so no flag.
  assert.equal((await c.addLanguage({ target_language: "Klingon", level: "A1" })).locale, "");
});
