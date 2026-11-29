// The library editor's routes (web/server/editor.ts, ld-6ai): read one unit
// or scenario file, save it with the version it was read at, the save
// checked by the loader and committed. Content is a temp copy of the
// fixtures inside a throwaway git repo (LINGO_CONTENT_DIR, LINGO_REPO_ROOT):
// nothing is written to the real content/ or committed to this repo.
//   node --test scripts/tests/editor.http.test.mjs

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serveApi } from "./connect-stack.mjs";
import { fakeClaude } from "./fake-claude.mjs";
import { FIXTURE, copyFixture } from "./helpers.mjs";
import { ADULT, KID, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";

const content = copyFixture();
const repo = path.dirname(content);
const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
for (const [k, v] of Object.entries({ GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.invalid" })) process.env[k] = v;
git("init", "-q");
git("config", "commit.gpgsign", "false");
git("add", "-A");
git("commit", "-q", "-m", "fixtures");
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-data-"));
process.env.LINGO_CONTENT_DIR = content;
process.env.LINGO_REPO_ROOT = repo;
process.env.LINGO_DATA_DIR = dataDir;
process.env.LINGO_ENV_FILE = path.join(dataDir, "no-such.env");

const { apiPlugins } = await import("../../web/server/api.ts");
const lock = await import("../../web/server/contentLock.ts");

const fake = fakeClaude();
const testDb = await freshDb();
let base, close;
before(async () => {
  fake.install();
  ({ base, close } = await serveApi(apiPlugins, { db: testDb.db }));
});
after(async () => {
  fake.restore();
  await close();
  await testDb.close();
  fs.rmSync(repo, { recursive: true, force: true });
  fs.rmSync(dataDir, { recursive: true, force: true });
});

let n = 0;
async function login({ admin = true, pick = true } = {}) {
  const name = `user${++n}`;
  await addUser(testDb.db, name, undefined, { admin, learners: [ADULT, KID] });
  const c = client(base);
  await c.login(name);
  // The agent's tests log in without a learner: its run then has no bank.
  if (pick) await c.pick(ADULT.name);
  return c;
}

const url = (mode, kind, id) => `/api/content-files/${mode}/${kind}/${id}`;
const read = (rel) => fs.readFileSync(path.join(content, rel), "utf8");
const head = () => git("rev-parse", "--short", "HEAD");

test("a non-admin can neither read nor save a file", async () => {
  const c = await login({ admin: false });
  const r = await c.call("GET", url("adult", "unit", "correct-gently"));
  assert.equal(r.status, 403);
  const before = read("units/correct-gently.md");
  const w = await c.call("PUT", url("adult", "unit", "correct-gently"), { text: "x", version: "y" });
  assert.equal(w.status, 403);
  assert.equal(read("units/correct-gently.md"), before);
});

test("read: the raw text and a version", async () => {
  const c = await login();
  const r = await c.call("GET", url("adult", "unit", "correct-gently"));
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.text, read("units/correct-gently.md"));
  assert.equal(r.body.path, "units/correct-gently.md");
  assert.deepEqual([r.body.mode, r.body.kind, r.body.id], ["adult", "unit", "correct-gently"]);
  assert.match(r.body.version, /^[0-9a-f]{64}$/);
  const s = await c.call("GET", url("adult", "scenario", "market"));
  assert.equal(s.status, 200);
  assert.equal(s.body.text, read("scenarios/market.md"));
  // A unit id asked for as a scenario, a missing one, an unknown kind.
  assert.equal((await c.call("GET", url("adult", "scenario", "correct-gently"))).status, 404);
  assert.equal((await c.call("GET", url("adult", "unit", "no-such-unit"))).status, 404);
  assert.equal((await c.call("GET", url("adult", "pack", "x"))).status, 400);
  assert.equal((await c.call("GET", url("teen", "unit", "x"))).status, 400);
});

test("save: the file is rewritten, committed as editor: <path>, and the library shows it", async () => {
  const c = await login();
  const { body } = await c.call("GET", url("adult", "unit", "correct-gently"));
  const text = body.text.replace("title: Gentle in-line corrections", "title: Gentle corrections, edited");
  const was = head();
  const r = await c.call("PUT", url("adult", "unit", "correct-gently"), { text, version: body.version });
  assert.equal(r.status, 200, r.text);
  assert.equal(read("units/correct-gently.md"), text);
  assert.equal(r.body.path, "units/correct-gently.md");
  assert.equal(r.body.commit.hash, head());
  assert.notEqual(head(), was);
  assert.equal(git("log", "-1", "--format=%s"), "editor: units/correct-gently.md");
  assert.deepEqual(git("show", "--name-only", "--format=", "HEAD").split("\n"), ["content/units/correct-gently.md"]);
  // No temp file left beside it.
  assert.deepEqual(fs.readdirSync(path.join(content, "units")).filter((f) => f.startsWith(".")), []);
  // The next read has the new text and the reply's version.
  const again = await c.call("GET", url("adult", "unit", "correct-gently"));
  assert.equal(again.body.version, r.body.version);
  const lib = await c.call("GET", "/api/content?mode=adult");
  assert.equal(lib.body.units.find((u) => u.id === "correct-gently").title, "Gentle corrections, edited");
  // The same text again: nothing to commit.
  const same = await c.call("PUT", url("adult", "unit", "correct-gently"), { text, version: r.body.version });
  assert.equal(same.status, 200);
  assert.deepEqual(same.body.commit, { skipped: true });
});

test("only the saved file is committed, not another hand edit under content/", async () => {
  const c = await login();
  fs.appendFileSync(path.join(content, "units", "correct-strict.md"), "\nA hand edit in progress.\n");
  const { body } = await c.call("GET", url("adult", "unit", "intro-native"));
  const r = await c.call("PUT", url("adult", "unit", "intro-native"), { text: body.text + "\nOne more line.\n", version: body.version });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(git("show", "--name-only", "--format=", "HEAD").split("\n"), ["content/units/intro-native.md"]);
  assert.match(git("status", "--porcelain"), /correct-strict\.md/);
  git("checkout", "--", "content/units/correct-strict.md");
});

test("a stale version is a 409 and nothing is written", async () => {
  const c = await login();
  const { body } = await c.call("GET", url("adult", "scenario", "plaza"));
  // Someone (the agent, a hand edit) changes it meanwhile.
  const theirs = body.text + "\nTheir change.\n";
  fs.writeFileSync(path.join(content, "scenarios", "plaza.md"), theirs);
  const was = head();
  const r = await c.call("PUT", url("adult", "scenario", "plaza"), { text: body.text + "\nMine.\n", version: body.version });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "stale_version");
  assert.match(r.body.error, /changed since you opened it/);
  assert.equal(read("scenarios/plaza.md"), theirs);
  assert.equal(head(), was);
  git("checkout", "--", "content/scenarios/plaza.md");
});

test("text the loader refuses is a 422 with its messages, and nothing is written", async () => {
  const c = await login();
  const { body } = await c.call("GET", url("adult", "unit", "warmup-vocab"));
  const was = head();
  const refused = async (text, pattern) => {
    const r = await c.call("PUT", url("adult", "unit", "warmup-vocab"), { text, version: body.version });
    assert.equal(r.status, 422, r.text);
    assert.equal(r.body.code, "invalid_content");
    assert.ok(r.body.problems.some((p) => pattern.test(p.message)), JSON.stringify(r.body.problems));
    assert.equal(read("units/warmup-vocab.md"), body.text);
    assert.equal(head(), was);
  };
  await refused(body.text.replace(/^---\n/, "---\ntitle: [unclosed\n"), /not valid YAML/);
  await refused("no frontmatter here", /missing frontmatter/);
  await refused(body.text.replace("id: warmup-vocab", "id: warmup-words"), /id must stay "warmup-vocab"/);
  await refused(body.text.replace(/^title: .*$/m, ""), /missing required key\(s\): title/);
  // A new warning is refused too: a slot the schema doesn't have.
  await refused(body.text.replace(/^slot: .*$/m, "slot: nowhere"), /slot "nowhere" is not in schema\.yaml/);
});

test("a problem the file already had doesn't block a save; a broken file can be saved fixed", async () => {
  const c = await login();
  // orphan-unit's slot is not in the schema (a warning the library has).
  const orphan = await c.call("GET", url("adult", "unit", "orphan-unit"));
  const r = await c.call("PUT", url("adult", "unit", "orphan-unit"), { text: orphan.body.text + "\nEdited.\n", version: orphan.body.version });
  assert.equal(r.status, 200, r.text);
  // broken-unit has no title: an error, so it isn't in the library, yet it opens.
  const broken = await c.call("GET", url("adult", "unit", "broken-unit"));
  assert.equal(broken.status, 200);
  const still = await c.call("PUT", url("adult", "unit", "broken-unit"), { text: broken.body.text + "\nStill no title.\n", version: broken.body.version });
  assert.equal(still.status, 422);
  const fixed = broken.body.text.replace("slot: warmup\n", "slot: warmup\ntitle: Fixed\n");
  const ok = await c.call("PUT", url("adult", "unit", "broken-unit"), { text: fixed, version: broken.body.version });
  assert.equal(ok.status, 200, ok.text);
  const lib = await c.call("GET", "/api/content?mode=adult");
  assert.ok(lib.body.units.some((u) => u.id === "broken-unit"));
});

test("ids that aren't a file's stem are refused before any read, and nothing is written", async () => {
  const c = await login();
  const listing = () => [fs.readdirSync(content, { recursive: true }).sort(), head()];
  const was = listing();
  for (const id of ["..%2Fkids%2Funits%2Fgame-echo", "..%2F..%2Fpackage", "%2E%2E", "Correct-Gently", ".correct-gently", "correct-gently.md", "a%00b", "..", "%2Fetc%2Fpasswd"]) {
    for (const [method, body] of [["GET", undefined], ["PUT", { text: "---\nid: x\n---\n", version: "x" }]]) {
      const r = await c.call(method, `/api/content-files/adult/unit/${id}`, body);
      assert.ok([400, 404].includes(r.status), `${method} ${id}: ${r.status} ${r.text}`);
    }
  }
  assert.deepEqual(listing(), was);
  // The adult tree never reaches a kids file, nor kids an adult one.
  assert.equal((await c.call("GET", url("adult", "unit", "game-echo"))).status, 404);
  assert.equal((await c.call("GET", url("kids", "unit", "correct-gently"))).status, 404);
});

test("a symlink in the units folder is not a file the editor opens", async () => {
  const c = await login();
  const link = path.join(content, "units", "linked.md");
  fs.symlinkSync(path.join(FIXTURE, "units", "correct-gently.md"), link);
  try {
    assert.equal((await c.call("GET", url("adult", "unit", "linked"))).status, 404);
    assert.equal((await c.call("PUT", url("adult", "unit", "linked"), { text: "---\nid: linked\n---\n", version: "x" })).status, 404);
  } finally {
    fs.rmSync(link);
  }
});

test("the kids tree: read and saved under kids/, committed as such", async () => {
  const c = await login();
  const { body } = await c.call("GET", url("kids", "unit", "game-echo"));
  assert.equal(body.path, "kids/units/game-echo.md");
  const text = body.text.replace("Echo game", "Echo, echo");
  const r = await c.call("PUT", url("kids", "unit", "game-echo"), { text, version: body.version });
  assert.equal(r.status, 200, r.text);
  assert.equal(read("kids/units/game-echo.md"), text);
  assert.equal(git("log", "-1", "--format=%s"), "editor: kids/units/game-echo.md");
  const lib = await c.call("GET", "/api/content?mode=kids");
  assert.equal(lib.body.units.find((u) => u.id === "game-echo").title, "Echo, echo");
  const farm = await c.call("GET", url("kids", "scenario", "farm"));
  assert.equal(farm.status, 200);
  assert.equal(farm.body.path, "kids/scenarios/farm.md");
});

test("while the content agent works, a save is a 409 content_busy, and nothing is written", async () => {
  const c = await login({ pick: false });
  // Made to differ from the fixture's copy, so its version is stale there.
  fs.appendFileSync(path.join(content, "units", "debrief-top-three.md"), "\nOnly in the temp copy.\n");
  const { body } = await c.call("GET", url("adult", "unit", "debrief-top-three"));
  // The agent's grants need a content dir inside this repo: the pristine
  // fixtures, for its run only (the stand-in never writes them, and its
  // commit goes to the throwaway repo). The save below then resolves to the
  // fixture's file, whose text differs from the version sent: even a broken
  // lock could only answer 409 stale_version there, never write.
  process.env.LINGO_CONTENT_DIR = FIXTURE;
  fake.answer("No files changed.", 1500);
  const run = c.call("POST", "/api/chat", { message: "hello", mode: "adult" });
  try {
    for (let i = 0; i < 200 && lock.contentWriter() !== "agent"; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(lock.contentWriter(), "agent");
    const r = await c.call("PUT", url("adult", "unit", "debrief-top-three"), { text: body.text + "\nMine.\n", version: body.version });
    assert.equal(r.status, 409, r.text);
    assert.equal(r.body.code, "content_busy");
    assert.match(r.body.error, /content agent is working/);
  } finally {
    const done = await run;
    assert.equal(done.status, 200, done.text);
    process.env.LINGO_CONTENT_DIR = content;
  }
  assert.equal(read("units/debrief-top-three.md"), body.text);
  // And with the agent done, the same save goes through.
  const ok = await c.call("PUT", url("adult", "unit", "debrief-top-three"), { text: body.text + "\nMine.\n", version: body.version });
  assert.equal(ok.status, 200, ok.text);
});

test("while a save holds the library, the agent refuses a turn", async () => {
  const c = await login({ pick: false });
  assert.equal(lock.claimContent("editor"), true);
  try {
    const r = await c.call("POST", "/api/chat", { message: "hello", mode: "adult" });
    assert.equal(r.status, 409);
    assert.match(r.body.error, /being saved in the editor/);
  } finally {
    lock.releaseContent("editor");
  }
  assert.equal(lock.contentWriter(), null);
});

test("a commit that fails still saves the file, says so, and leaves the library free for the next save", async () => {
  const c = await login();
  const { body } = await c.call("GET", url("adult", "unit", "correct-strict"));
  // A repo root that isn't a git repository: every git call fails.
  const notRepo = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-editor-norepo-"));
  const was = process.env.LINGO_REPO_ROOT;
  process.env.LINGO_REPO_ROOT = notRepo;
  try {
    const text = body.text + "\nSaved while git is unavailable.\n";
    const r = await c.call("PUT", url("adult", "unit", "correct-strict"), { text, version: body.version });
    assert.equal(r.status, 200, r.text);
    assert.equal(typeof r.body.commit.error, "string");
    assert.equal(read("units/correct-strict.md"), text);
    // The lock was given back: the next save is not content_busy.
    const next = await c.call("PUT", url("adult", "unit", "correct-strict"), { text: body.text, version: r.body.version });
    assert.equal(next.status, 200, next.text);
  } finally {
    process.env.LINGO_REPO_ROOT = was;
    fs.rmSync(notRepo, { recursive: true, force: true });
    git("checkout", "--", "content/units/correct-strict.md");
  }
});

test("a save that would break another file is refused, naming that file", async () => {
  const c = await login();
  // Another unit names a tag that only correct-strict has.
  fs.writeFileSync(path.join(content, "units", "tag-buddy.md"), "---\nid: tag-buddy\nslot: corrections\ntitle: Buddy\nsummary: s\nconflicts: [tag:rare-tag]\n---\nBody.\n");
  const { body: first } = await c.call("GET", url("adult", "unit", "correct-strict"));
  const tagged = first.text.replace(/^tags: .*$/m, "tags: [corrections, rare-tag]");
  assert.notEqual(tagged, first.text, "the fixture has a tags line");
  const ok = await c.call("PUT", url("adult", "unit", "correct-strict"), { text: tagged, version: first.version });
  assert.equal(ok.status, 200, ok.text);
  try {
    // Dropping the tag again would leave tag-buddy's conflicts naming nothing.
    const r = await c.call("PUT", url("adult", "unit", "correct-strict"), { text: first.text, version: ok.body.version });
    assert.equal(r.status, 422, r.text);
    assert.equal(r.body.code, "invalid_content");
    assert.ok(r.body.problems.some((p) => p.file.endsWith("tag-buddy.md") && /tag:rare-tag/.test(p.message)), JSON.stringify(r.body.problems));
    assert.equal(read("units/correct-strict.md"), tagged);
  } finally {
    fs.rmSync(path.join(content, "units", "tag-buddy.md"));
    git("reset", "-q", "--hard", "HEAD~1");
  }
});
