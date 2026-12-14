// Send feedback (ld-4zj, web/server/feedback.ts): any grown-up sends a note,
// with the app's state if kept attached; at most FEEDBACK_DAILY a day; an
// admin lists them and marks them done; never under a kids learner.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serveApi } from "./connect-stack.mjs";
import { copyFixture } from "./helpers.mjs";
import { ADULT, KID, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";
import { FEEDBACK_DAILY } from "../db/feedback.ts";

const root = copyFixture();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-data-"));
process.env.LINGO_CONTENT_DIR = root;
process.env.LINGO_DATA_DIR = dataDir;
process.env.LINGO_ENV_FILE = path.join(dataDir, "no-such.env");

const { apiPlugins } = await import("../../web/server/api.ts");
const { setDb } = await import("../../web/server/db.ts");

let base, close, testDb;
before(async () => {
  testDb = await freshDb();
  setDb(testDb.db);
  ({ base, close } = await serveApi(apiPlugins, { db: testDb.db }));
});
after(async () => {
  await close();
  await testDb.close();
});

async function who(name, opts = {}) {
  await addUser(testDb.db, name, undefined, { learners: [opts.learner ?? ADULT], admin: !!opts.admin });
  const c = client(base);
  await c.login(name);
  return c;
}

test("a grown-up sends a note with the app's state; an admin reads it and marks it done", async () => {
  const sam = await who("sam");
  const ada = await who("ada", { admin: true });
  const context = { page: "practice", browser: { userAgent: "test" }, errors: [{ at: "t", message: "boom" }] };
  assert.equal((await sam.call("POST", "/api/feedback", { text: "  the cards look odd  ", page: "practice", context })).status, 201);
  assert.equal((await sam.call("POST", "/api/feedback", { text: "no state", page: "home" })).status, 201);
  assert.equal((await sam.call("POST", "/api/feedback", { text: "   " })).status, 400);
  assert.equal((await sam.call("POST", "/api/feedback", { text: "x".repeat(2001) })).status, 400);
  // A huge snapshot is dropped, the note kept.
  assert.equal((await sam.call("POST", "/api/feedback", { text: "big", context: { blob: "y".repeat(14000) } })).status, 201);

  assert.equal((await sam.call("GET", "/api/feedback/admin")).status, 403, "an admin's to read");
  const list = await ada.call("GET", "/api/feedback/admin");
  assert.equal(list.status, 200);
  const [big, none, first] = list.body.notes;
  assert.deepEqual([first.username, first.text, first.page], ["sam", "the cards look odd", "practice"]);
  assert.equal(first.context.errors[0].message, "boom");
  assert.ok(first.context.server.at, "the server adds its own version");
  assert.equal(none.context, null);
  assert.equal(big.context, null);

  assert.equal((await ada.call("POST", `/api/feedback/admin/${first.id}/done`, { done: true })).status, 200);
  assert.equal((await ada.call("GET", "/api/feedback/admin")).body.notes.length, 2);
  assert.equal((await ada.call("GET", "/api/feedback/admin?all=1")).body.notes.length, 3);
  assert.equal((await ada.call("POST", `/api/feedback/admin/00000000-0000-4000-8000-000000000000/done`, {})).status, 404);
});

test(`at most ${FEEDBACK_DAILY} notes a day; none while a kids learner is on`, async () => {
  const lee = await who("lee");
  for (let i = 0; i < FEEDBACK_DAILY; i++) assert.equal((await lee.call("POST", "/api/feedback", { text: `n${i}` })).status, 201);
  assert.equal((await lee.call("POST", "/api/feedback", { text: "one more" })).status, 429);
  const pip = await who("pip", { learner: KID });
  await pip.pick(KID.name);
  assert.equal((await pip.call("POST", "/api/feedback", { text: "hi" })).status, 403);
});

test("a new account is marked new in /me (Home asks how it's going)", async () => {
  const kim = await who("kim");
  assert.equal((await kim.call("GET", "/api/auth/me")).body.user.newAccount, true);
});

test("a lone half of an emoji or a NUL in the note or its state is cleaned, never a 500", async () => {
  const kai = await who("kai");
  const r = await kai.call("POST", "/api/feedback", { text: "bad\u0000 char \ud83d", page: "go", context: { errors: [{ message: "half \ud83d", "k\u0000": "nul\u0000" }] } });
  assert.equal(r.status, 201, r.text);
  const ada = await who("ada2", { admin: true });
  const [n] = (await ada.call("GET", "/api/feedback/admin")).body.notes.filter((x) => x.username === "kai");
  assert.equal(n.text, "bad char �");
  assert.equal(n.context.errors[0].message, "half �");
});

test("a stored note is emailed when mail is set up; a failed email still answers 201", async () => {
  const { configureFeedbackMail, feedbackMessage } = await import("../../web/server/feedbackMail.ts");
  const sent = [];
  configureFeedbackMail({ to: "owner@example.test", send: async (m) => void sent.push(m) });
  try {
    const nia = await who("nia");
    const r = await nia.call("POST", "/api/feedback", { text: "The mic button is hard to find\nsecond line", page: "go", context: { mode: "adult" } });
    assert.equal(r.status, 201, r.text);
    for (let i = 0; i < 50 && !sent.length; i++) await new Promise((ok) => setTimeout(ok, 10));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, "owner@example.test");
    assert.match(sent[0].subject, /^Lingo Dojo feedback from nia \(go\): The mic button is hard to find…$/);
    assert.match(sent[0].text, /second line/);
    assert.match(sent[0].text, /"mode": "adult"/);
    assert.match(sent[0].text, /"commit"/);

    configureFeedbackMail({ to: "owner@example.test", send: async () => { throw Object.assign(new Error("nope"), { code: "EAUTH" }); } });
    const r2 = await nia.call("POST", "/api/feedback", { text: "again", page: "" });
    assert.equal(r2.status, 201, r2.text);
  } finally {
    configureFeedbackMail(undefined);
  }
  assert.equal(feedbackMessage({ username: "a", page: "", text: "hi", context: null, at: new Date(0) }).subject, "Lingo Dojo feedback from a: hi");
});

test("past the install's day of FEEDBACK_MAIL_DAILY notes, notes are stored but not emailed", async () => {
  const { configureFeedbackMail } = await import("../../web/server/feedbackMail.ts");
  const { FEEDBACK_MAIL_DAILY, feedbackLastDay } = await import("../db/feedback.ts");
  const { feedback } = await import("../db/schema.ts");
  const sent = [];
  configureFeedbackMail({ to: "owner@example.test", send: async (m) => void sent.push(m) });
  try {
    const have = await feedbackLastDay(testDb.db);
    const fill = Array.from({ length: Math.max(0, FEEDBACK_MAIL_DAILY - have) }, (_, i) => ({ userId: null, username: "filler", text: `f${i}` }));
    if (fill.length) await testDb.db.insert(feedback).values(fill);
    const oli = await who("oli");
    const r = await oli.call("POST", "/api/feedback", { text: "one too many", page: "home" });
    assert.equal(r.status, 201, r.text);
    await new Promise((ok) => setTimeout(ok, 200));
    assert.equal(sent.length, 0);
    assert.ok((await feedbackLastDay(testDb.db)) > FEEDBACK_MAIL_DAILY);
  } finally {
    configureFeedbackMail(undefined);
  }
});
