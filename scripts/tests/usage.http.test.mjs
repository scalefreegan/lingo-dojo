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
const { watchUsage, noteUsage, inUsageScope, asShared, wavSeconds } = await import("../../web/server/usage.ts");
const { configureOwner } = await import("../../web/server/owner.ts");
const { recordUsage, foldUsage, usageSince, USAGE_RAW_DAYS } = await import("../db/usage.ts");
const { rangeStart } = await import("../../web/server/usageReport.ts");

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
  const all = await usageSince(testDb.db, null);
  assert.equal(all.reduce((s, r) => s + r.characters, 0), 345);
  assert.equal(all.reduce((s, r) => s + r.calls, 0), 5);
  const recent = await usageSince(testDb.db, rangeStart("7"));
  assert.equal(recent.reduce((s, r) => s + r.characters, 0), 40);
});

test("only the owner reads the report: another admin gets 404, a grown-up 403, nobody when no owner is set", async () => {
  const owner = await someone({ admin: true });
  const other = await someone({ admin: true });
  const plain = await someone();
  configureOwner(owner.name);
  try {
    await recordUsage(testDb.db, { familyId: null, userId: null, learnerId: null, provider: "claude", kind: "recap", inputTokens: 10, costUsd: 0.5 });
    const r = await owner.c.call("GET", "/api/usage?range=30");
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.range, "30");
    assert.equal(r.body.rows.length, 1);
    assert.equal(r.body.rows[0].costUsd, 0.5);
    assert.equal(r.body.elevenlabs, null, "no ElevenLabs key in tests");
    assert.ok(r.body.names.users[owner.user.id]);
    assert.equal((await owner.c.call("GET", "/api/usage?range=nonsense")).body.range, "month");
    assert.equal((await owner.c.call("GET", "/api/auth/me")).body.user.usageOwner, true);

    assert.equal((await other.c.call("GET", "/api/usage")).status, 404);
    assert.equal((await other.c.call("GET", "/api/auth/me")).body.user.usageOwner, undefined);
    assert.equal((await plain.c.call("GET", "/api/usage")).status, 403);
    configureOwner(null);
    assert.equal((await owner.c.call("GET", "/api/usage")).status, 404);
  } finally {
    configureOwner(undefined);
  }
});
