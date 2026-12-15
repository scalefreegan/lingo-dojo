// The owner's usage count (ld-yep, web/server/usage.ts, usageReport.ts,
// scripts/db/usage.ts): every paid call is one row charged to the family,
// grown-up and learner of the request that started it; install-wide work is
// shared; old rows fold into daily totals; only the owner reads the report.

import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serveApi } from "./connect-stack.mjs";
import { fakeClaude } from "./fake-claude.mjs";
import { FIXTURE } from "./helpers.mjs";
import { ADULT, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";

const scratchRepo = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-usage-repo-"));
execFileSync("git", ["init", "-q"], { cwd: scratchRepo });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-data-"));
process.env.LINGO_CONTENT_DIR = FIXTURE;
process.env.LINGO_REPO_ROOT = scratchRepo;
process.env.LINGO_DATA_DIR = dataDir;
process.env.LINGO_ENV_FILE = path.join(dataDir, "no-such.env");
process.env.DATABASE_URL = "postgres://localhost/lingo_dojo_test_usage_never_connected";
process.env.LINGO_READER_ROLE = "lingo_reader_test_usage";

const { apiPlugins } = await import("../../web/server/api.ts");
const { setDb } = await import("../../web/server/db.ts");
const { watchUsage, noteUsage, usageSettled, inUsageScope, asShared, wavSeconds } = await import("../../web/server/usage.ts");
const { configureOwner } = await import("../../web/server/owner.ts");
const { recordUsage, foldUsage, usageIn, USAGE_RAW_DAYS } = await import("../db/usage.ts");
const { readWindow, HOURLY_MAX_DAYS } = await import("../../web/server/usageReport.ts");

const DAY = 86_400_000;
const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);

const fake = fakeClaude();
const testDb = await freshDb();
const q = testDb.query;
let base, close;
before(async () => {
  fake.install();
  setDb(testDb.db);
  ({ base, close } = await serveApi(apiPlugins, { db: testDb.db }));
});
after(async () => {
  configureOwner(undefined);
  watchUsage(null);
  fake.restore();
  await close();
  await testDb.close();
  fs.rmSync(scratchRepo, { recursive: true, force: true });
});
beforeEach(async () => {
  fake.answer("No files changed.");
  await q("delete from usage_events");
  await q("delete from usage_daily");
});

let n = 0;
async function someone({ admin = false } = {}) {
  const name = `u${++n}`;
  const { user, learners } = await addUser(testDb.db, name, undefined, { admin, learners: [ADULT] });
  const c = client(base);
  await c.login(name);
  await c.pick(ADULT.name);
  return { c, name, user, learner: learners[0] };
}
const settle = async (cond) => {
  for (let i = 0; i < 100 && !(await cond()); i++) await new Promise((ok) => setTimeout(ok, 20));
};

test("a Claude run a request starts is one row: its tokens and estimated cost, charged to that family, grown-up and learner", async () => {
  const seen = [];
  watchUsage((r) => seen.push(r));
  try {
    const a = await someone({ admin: true });
    const r = await a.c.call("POST", "/api/chat", { message: "hello", mode: "adult" });
    assert.equal(r.status, 200, r.text);
    await settle(async () => (await q("select 1 from usage_events")).length > 0);
    const rows = await q("select family_id, user_id, learner_id, provider, kind, input_tokens, output_tokens, cache_tokens, cost_usd from usage_events");
    assert.equal(rows.length, 1);
    const fam = (await q("select family_id from family_members where user_id = $1", [a.user.id]))[0].family_id;
    assert.deepEqual(rows[0], { family_id: fam, user_id: a.user.id, learner_id: a.learner.id, provider: "claude", kind: "content-agent", input_tokens: 100, output_tokens: 20, cache_tokens: 7, cost_usd: 0.0125 });
    assert.equal(seen.length, 1);
  } finally {
    watchUsage(null);
  }
});

test("shared work has no family; no scope is shared too; WAV seconds come from the header", async () => {
  inUsageScope({ familyId: "00000000-0000-4000-8000-000000000001", userId: null, learnerId: null }, () => {
    asShared(() => noteUsage({ provider: "bfl", kind: "image", images: 1, costUsd: 0.008 }));
  });
  noteUsage({ provider: "azure", kind: "pronunciation", seconds: 2 });
  await settle(async () => (await q("select 1 from usage_events")).length === 2);
  const rows = await q("select family_id, provider from usage_events order by provider");
  assert.deepEqual(rows, [{ family_id: null, provider: "azure" }, { family_id: null, provider: "bfl" }]);

  const wav = Buffer.alloc(44 + 32000);
  wav.write("RIFF", 0); wav.write("WAVE", 8); wav.write("fmt ", 12); wav.writeUInt32LE(16, 16);
  wav.writeUInt32LE(32000, 28); wav.write("data", 36); wav.writeUInt32LE(32000, 40);
  assert.equal(wavSeconds(wav), 1);
  assert.equal(wavSeconds(Buffer.from("not a wav at all, not at all, no")), null);
});

test(`rows older than ${USAGE_RAW_DAYS} days fold into daily totals; the report reads both`, async () => {
  const fam = "00000000-0000-4000-8000-000000000002";
  const old = new Date(Date.now() - (USAGE_RAW_DAYS + 5) * 86_400_000);
  for (let i = 0; i < 3; i++) await recordUsage(testDb.db, { familyId: fam, userId: null, learnerId: null, provider: "elevenlabs", kind: "speech", characters: 100 }, old);
  await recordUsage(testDb.db, { familyId: null, userId: null, learnerId: null, provider: "elevenlabs", kind: "speech", characters: 5 }, old);
  await recordUsage(testDb.db, { familyId: fam, userId: null, learnerId: null, provider: "elevenlabs", kind: "speech", characters: 40 });
  assert.equal(await foldUsage(testDb.db), 4);
  assert.equal(await foldUsage(testDb.db), 0);
  const daily = await q("select family_id, calls, characters from usage_daily order by characters");
  assert.deepEqual(daily, [{ family_id: null, calls: 1, characters: 5 }, { family_id: fam, calls: 3, characters: 300 }]);
  const all = await usageIn(testDb.db, { from: null, to: utcDay(), tz: 0, by: "day" });
  assert.equal(all.reduce((s, r) => s + r.characters, 0), 345);
  assert.equal(all.reduce((s, r) => s + r.calls, 0), 5);
  assert.deepEqual([...new Set(all.map((r) => r.t))], [utcDay(old), utcDay()], "a folded day and today, as days");
  const recent = await usageIn(testDb.db, { from: utcDay(new Date(Date.now() - 6 * DAY)), to: utcDay(), tz: 0, by: "day" });
  assert.equal(recent.reduce((s, r) => s + r.characters, 0), 40);
  // The folded totals have no hours: an hourly read has the day at its
  // midnight, so a window that old never reads as nothing.
  const hours = await usageIn(testDb.db, { from: utcDay(old), to: utcDay(old), tz: 0, by: "hour" });
  assert.deepEqual(hours.map((r) => [r.t, r.characters]).sort((a, b) => a[1] - b[1]), [[`${utcDay(old)}T00`, 5], [`${utcDay(old)}T00`, 300]]);
});

test("a second fold over the same rows adds nothing: the rows summed are the rows deleted", async () => {
  const fam = "00000000-0000-4000-8000-000000000003";
  const old = new Date(Date.now() - (USAGE_RAW_DAYS + 2) * DAY);
  for (let i = 0; i < 4; i++) await recordUsage(testDb.db, { familyId: fam, userId: null, learnerId: null, provider: "claude", kind: "recap", inputTokens: 10, costUsd: 0.25 }, old);
  // Two folds asked for at once (the page's two requests): together they fold each row once.
  const folded = await Promise.all([foldUsage(testDb.db), foldUsage(testDb.db)]);
  assert.equal(folded[0] + folded[1], 4);
  assert.deepEqual(await q("select calls, input_tokens, cost_usd from usage_daily"), [{ calls: 4, input_tokens: 40, cost_usd: 1 }]);
  // A later row of that same day joins the day's total.
  await recordUsage(testDb.db, { familyId: fam, userId: null, learnerId: null, provider: "claude", kind: "recap", inputTokens: 1, costUsd: 0.5 }, old);
  assert.equal(await foldUsage(testDb.db), 1);
  assert.deepEqual(await q("select calls, input_tokens, cost_usd from usage_daily"), [{ calls: 5, input_tokens: 41, cost_usd: 1.5 }]);
});

test("days and hours are the page's own: a call late in the evening belongs to that evening, not to UTC's next day", async () => {
  const row = { familyId: null, userId: null, learnerId: null, provider: "elevenlabs", kind: "speech", characters: 10 };
  // 03:30 UTC on the 14th is 8:30 pm on the 13th in Albuquerque (UTC-7).
  await recordUsage(testDb.db, row, new Date("2026-12-14T03:30:00Z"));
  await recordUsage(testDb.db, { ...row, characters: 5 }, new Date("2026-12-14T03:59:59Z"));
  await recordUsage(testDb.db, { ...row, characters: 1 }, new Date("2026-12-14T18:00:00Z"));
  const days = (tz, from, to) => usageIn(testDb.db, { from, to, tz, by: "day" });
  assert.deepEqual((await days(0, "2026-12-13", "2026-12-14")).map((r) => [r.t, r.characters, r.calls]), [["2026-12-14", 16, 3]]);
  assert.deepEqual((await days(-420, "2026-12-13", "2026-12-14")).map((r) => [r.t, r.characters, r.calls]), [["2026-12-13", 15, 2], ["2026-12-14", 1, 1]]);
  // A window's two days are both counted, and nothing outside them.
  assert.deepEqual((await days(-420, "2026-12-13", "2026-12-13")).map((r) => r.characters), [15]);
  assert.deepEqual((await days(-420, "2026-12-14", "2026-12-14")).map((r) => r.characters), [1]);
  assert.deepEqual(await days(-420, "2026-12-15", "2026-12-20"), []);
  const hours = await usageIn(testDb.db, { from: "2026-12-13", to: "2026-12-14", tz: -420, by: "hour" });
  assert.deepEqual(hours.map((r) => [r.t, r.characters]), [["2026-12-13T20", 15], ["2026-12-14T11", 1]]);
  // East of UTC too (UTC+5:30): 03:30 UTC is 9 am.
  assert.deepEqual((await usageIn(testDb.db, { from: "2026-12-14", to: "2026-12-14", tz: 330, by: "hour" })).map((r) => r.t), ["2026-12-14T09", "2026-12-14T23"]);
});

test("the window a request may ask for", () => {
  const now = new Date("2026-12-14T03:30:00Z");
  const w = (s) => readWindow(new URLSearchParams(s), now);
  assert.deepEqual(w(""), { from: null, to: "2026-12-14", tz: 0, by: "day" }, "all time, to today");
  assert.deepEqual(w("tz=-420"), { from: null, to: "2026-12-13", tz: -420, by: "day" }, "today is the page's own day");
  assert.deepEqual(w("from=2026-12-01&to=2026-12-07&by=hour&tz=60"), { from: "2026-12-01", to: "2026-12-07", tz: 60, by: "hour" });
  const refused = (s, re) => assert.throws(() => w(s), (e) => e.status === 400 && re.test(e.message), s);
  refused("from=2026-12-01&to=2026-12-08&by=hour", new RegExp(`at most ${HOURLY_MAX_DAYS} days`));
  refused("by=hour", /at most/);
  refused("from=2026-12-09&to=2026-12-08", /after/);
  refused("from=2026-02-30", /calendar days/);
  refused("to=tomorrow", /calendar days/);
  refused("from=0002-12-14&to=2026-12-14", /days start at 2020-01-01/);
  refused("to=1999-12-31", /days start at/);
  refused("by=week", /day or hour/);
  refused("tz=abc", /tz/);
});

test("a row that can't be written never fails the call that was paid for", async () => {
  // A database that can't even be had (no DATABASE_URL in a worktree): the throw is the handle's own.
  setDb({ insert() { throw new Error("no database here"); } });
  try {
    assert.doesNotThrow(() => noteUsage({ provider: "bfl", kind: "image", images: 1 }));
    await usageSettled();
  } finally {
    setDb(testDb.db);
  }
  noteUsage({ provider: "bfl", kind: "image", images: 1 });
  await usageSettled();
  assert.equal((await q("select 1 from usage_events")).length, 1, "settled means written");
});

test("only the owner reads the report: another admin gets 404, a grown-up 403, nobody when no owner is set", async () => {
  const owner = await someone({ admin: true });
  const other = await someone({ admin: true });
  const plain = await someone();
  configureOwner(owner.name);
  try {
    await recordUsage(testDb.db, { familyId: null, userId: null, learnerId: null, provider: "claude", kind: "recap", inputTokens: 10, costUsd: 0.5 });
    const r = await owner.c.call("GET", `/api/usage?from=${utcDay(new Date(Date.now() - 29 * DAY))}&to=${utcDay()}&tz=0`);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.body.from, r.body.to, r.body.by], [utcDay(new Date(Date.now() - 29 * DAY)), utcDay(), "day"]);
    assert.equal(r.body.rows.length, 1);
    assert.equal(r.body.rows[0].costUsd, 0.5);
    assert.equal(r.body.rows[0].t, utcDay());
    const hourly = await owner.c.call("GET", `/api/usage?from=${utcDay()}&to=${utcDay()}&tz=0&by=hour`);
    assert.equal(hourly.body.rows[0].t, new Date().toISOString().slice(0, 13));
    assert.equal(r.body.elevenlabs, null, "no ElevenLabs key in tests");
    assert.ok(r.body.names.users[owner.user.id]);
    assert.equal((await owner.c.call("GET", "/api/usage?by=hour")).status, 400, "hours need a short window");
    assert.equal((await owner.c.call("GET", "/api/usage?from=yesterday")).status, 400);
    assert.equal((await owner.c.call("GET", "/api/auth/me")).body.user.usageOwner, true);
    // The setting's capitals don't matter: usernames are stored lowercased.
    configureOwner(` ${owner.name.toUpperCase()} `);
    assert.equal((await owner.c.call("GET", "/api/usage")).status, 200);
    configureOwner(owner.name);

    assert.equal((await other.c.call("GET", "/api/usage")).status, 404);
    assert.equal((await other.c.call("GET", "/api/auth/me")).body.user.usageOwner, undefined);
    assert.equal((await plain.c.call("GET", "/api/usage")).status, 403);
    configureOwner(null);
    assert.equal((await owner.c.call("GET", "/api/usage")).status, 404);
  } finally {
    configureOwner(undefined);
  }
});
