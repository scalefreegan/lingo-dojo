// Family invites and management (ld-f85.3, web/server/family.ts,
// scripts/db/families.ts): an owner invites by a link; a new account made
// with it (sign-up or Google) joins; a signed-in grown-up joins only out of
// a family that is theirs alone with no learner; owners rename, cancel and
// take grown-ups out, who get a family of their own again.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { serveApi } from "./connect-stack.mjs";
import { copyFixture } from "./helpers.mjs";
import { ADULT, KID, PASSWORD, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";
import { agentMessages, familyInvites, familyMembers, families, languageProfiles, users } from "../db/schema.ts";
import { appendAgentMessage } from "../db/accounts.ts";
import { MAX_OPEN_INVITES } from "../db/families.ts";

const root = copyFixture();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-data-"));
process.env.LINGO_CONTENT_DIR = root;
process.env.LINGO_DATA_DIR = dataDir;
process.env.LINGO_ENV_FILE = path.join(dataDir, "no-such.env");

const { apiPlugins } = await import("../../web/server/api.ts");
const { setDb } = await import("../../web/server/db.ts");
const { resetLoginThrottle } = await import("../../web/server/auth.ts");
const { configureGoogle } = await import("../../web/server/google.ts");

const CLIENT_ID = "1234567890-testclient.apps.googleusercontent.com";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const KEYS = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "k", alg: "RS256", use: "sig" }] });

let base, close, db;
const dbs = [];
async function fresh() {
  const t = await freshDb();
  dbs.push(t);
  setDb(t.db);
  db = t.db;
  resetLoginThrottle();
  configureGoogle({ clientId: CLIENT_ID, keys: KEYS });
  return t;
}
before(async () => ({ base, close } = await serveApi(apiPlugins, { db: (await fresh()).db })));
after(async () => {
  configureGoogle(undefined);
  await close();
  for (const t of dbs) await t.close();
});

const post = (url, body, cookie = "") =>
  fetch(`${base}${url}`, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
const cookieOf = (res, name) => {
  for (const c of res.headers.getSetCookie()) {
    const m = new RegExp(`^${name}=([^;]*)`).exec(c);
    if (m) return m[1];
  }
  return null;
};
const familyIdOf = async (username) => {
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.username, username));
  const [m] = await db.select().from(familyMembers).where(eq(familyMembers.userId, u.id));
  return m?.familyId;
};
async function owner(name = "robin", learners = [ADULT]) {
  await addUser(db, name, undefined, { learners });
  const c = client(base);
  await c.login(name);
  return c;
}
async function invite(c) {
  const r = await c.call("POST", "/api/family/invites");
  assert.equal(r.status, 201, r.text);
  return r.body.token;
}

test("the owner sees the family, renames it and makes invites; a sign-up with one joins that family", async () => {
  await fresh();
  const robin = await owner();
  const f = await robin.call("GET", "/api/family");
  assert.equal(f.status, 200);
  assert.deepEqual([f.body.name, f.body.role, f.body.members.map((m) => [m.username, m.role, m.you])], ["robin", "owner", [["robin", "owner", true]]]);
  assert.equal((await robin.call("PUT", "/api/family", { name: "  del   rey crew " })).body.name, "del rey crew");
  assert.equal((await robin.call("PUT", "/api/family", { name: "   " })).status, 400);

  const token = await invite(robin);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  const [row] = await db.select().from(familyInvites);
  assert.notEqual(row.tokenHash, token, "only the hash is kept");
  assert.equal((await robin.call("GET", "/api/family")).body.invites.length, 1);

  const peek = await post("/api/auth/invite", { token });
  assert.equal(peek.status, 200);
  assert.deepEqual(await peek.json(), { family: "del rey crew" });
  assert.equal((await post("/api/auth/invite", { token: "x".repeat(43) })).status, 404);

  const r = await post("/api/auth/signup", { username: "kim", password: PASSWORD, invite: token });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.equal(body.invite, "joined");
  assert.deepEqual(body.family, { name: "del rey crew", role: "grownup" });
  assert.deepEqual(body.learners.map((l) => l.name), [ADULT.name], "sees the family's learners");
  assert.equal(await familyIdOf("kim"), await familyIdOf("robin"));
  assert.equal((await db.select().from(families)).length, 1, "the new account's own family is gone");
  // Used once.
  assert.equal((await post("/api/auth/invite", { token })).status, 404);
  const late = await (await post("/api/auth/signup", { username: "lee", password: PASSWORD, invite: token })).json();
  assert.equal(late.invite, "gone");
  assert.equal(late.family.role, "owner", "a dead invite leaves the new account its own family");
});

test("a new Google account with an invite joins; a grown-up sees the family but can't manage it", async () => {
  await fresh();
  const robin = await owner();
  const token = await invite(robin);
  const n = await fetch(`${base}/api/auth/google/nonce`);
  const nonce = (await n.json()).nonce;
  const credential = await new SignJWT({ sub: "g-9", email: "gwen@example.com", email_verified: true, nonce })
    .setProtectedHeader({ alg: "RS256", kid: "k" })
    .setAudience(CLIENT_ID)
    .setIssuer("https://accounts.google.com")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
  const r = await post("/api/auth/google", { credential, invite: token }, `ld_gnonce=${cookieOf(n, "ld_gnonce")}`);
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.deepEqual([body.invite, body.family.role], ["joined", "grownup"]);
  const gwen = client(base, { cookie: `ld_session=${cookieOf(r, "ld_session")}` });
  const f = await gwen.call("GET", "/api/family");
  assert.deepEqual(f.body.members.map((m) => m.username), ["robin", "gwen"]);
  assert.deepEqual(f.body.invites, [], "invites are the owner's to see");
  assert.equal((await gwen.call("POST", "/api/family/invites")).status, 403);
  assert.equal((await gwen.call("PUT", "/api/family", { name: "mine" })).status, 403);
});

test("a signed-in grown-up joins only out of a family that is theirs alone with no learner", async () => {
  await fresh();
  const robin = await owner();
  // Sam has a learner: joining would leave it behind.
  const sam = await owner("sam", [{ ...ADULT, name: "Sam" }]);
  assert.equal((await sam.call("POST", "/api/family/join", { token: await invite(robin) })).status, 409);
  // Pat has none: joins, and the old empty family goes.
  await addUser(db, "pat");
  const pat = client(base);
  await pat.login("pat");
  const patOld = await familyIdOf("pat");
  const token = await invite(robin);
  const j = await pat.call("POST", "/api/family/join", { token });
  assert.equal(j.status, 200, j.text);
  assert.equal(j.body.family.role, "grownup");
  assert.equal(await familyIdOf("pat"), await familyIdOf("robin"));
  assert.equal((await db.select().from(families).where(eq(families.id, patOld))).length, 0);
  assert.equal((await pat.call("POST", "/api/family/join", { token })).status, 404, "used");
  assert.equal((await pat.call("POST", "/api/family/join", { token: "nope" })).status, 404);
});

test("the owner cancels invites and takes a grown-up out, who gets an empty family of their own; at most MAX_OPEN_INVITES wait", async () => {
  await fresh();
  const robin = await owner("robin", [KID]);
  const tokens = [];
  for (let i = 0; i < MAX_OPEN_INVITES; i++) tokens.push(await invite(robin));
  assert.equal((await robin.call("POST", "/api/family/invites")).status, 409);
  const [first] = (await robin.call("GET", "/api/family")).body.invites;
  assert.equal((await robin.call("DELETE", `/api/family/invites/${first.id}`)).status, 200);
  assert.equal((await robin.call("DELETE", `/api/family/invites/${first.id}`)).status, 404);

  const join = await (await post("/api/auth/signup", { username: "kim", password: PASSWORD, invite: tokens[1] })).json();
  assert.equal(join.invite, "joined");
  const kim = client(base);
  await kim.login("kim");
  const kimId = (await robin.call("GET", "/api/family")).body.members.find((m) => m.username === "kim").userId;
  const robinId = (await robin.call("GET", "/api/family")).body.members.find((m) => m.username === "robin").userId;
  assert.equal((await robin.call("DELETE", `/api/family/members/${robinId}`)).status, 404, "never the owner");
  assert.equal((await kim.call("DELETE", `/api/family/members/${robinId}`)).status, 403, "only the owner");
  assert.equal((await robin.call("DELETE", `/api/family/members/${kimId}`)).status, 200);
  assert.equal((await kim.call("GET", "/api/auth/me")).body.user, null, "kim's sessions ended");
  await kim.login("kim");
  const me = (await kim.call("GET", "/api/auth/me")).body;
  assert.deepEqual([me.family.role, me.learners.length], ["owner", 0]);
  assert.equal(await familyIdOf("kim"), kimId, "their own family again");
});

test("two joins of one account at once: one joins, the other is refused, never a 500", async () => {
  await fresh();
  const robin = await owner();
  const sky = await owner("sky", []);
  const [a, b] = [await invite(robin), await invite(sky)];
  await addUser(db, "pat");
  const pat = client(base);
  await pat.login("pat");
  const [r1, r2] = await Promise.all([pat.call("POST", "/api/family/join", { token: a }), pat.call("POST", "/api/family/join", { token: b })]);
  assert.ok([r1, r2].some((r) => r.status === 200), `${r1.status} ${r2.status}`);
  assert.ok([r1, r2].every((r) => r.status !== 500), `${r1.status} ${r2.status}`);
  assert.equal((await db.select().from(familyMembers).where(eq(familyMembers.userId, (await db.select().from(users).where(eq(users.username, "pat")))[0].id))).length, 1);
});

test("a grown-up taken out loses the agent messages that read the family's learners; others stay", async () => {
  await fresh();
  const robin = await owner();
  const token = await invite(robin);
  const kim = (await (await post("/api/auth/signup", { username: "kim", password: PASSWORD, invite: token })).json()).user;
  const [{ id: profile }] = await db.select({ id: languageProfiles.id }).from(languageProfiles);
  await appendAgentMessage(db, kim.id, { role: "assistant", text: "about the family's learner" }, profile);
  await appendAgentMessage(db, kim.id, { role: "assistant", text: "no bank" });
  assert.equal((await robin.call("DELETE", `/api/family/members/${kim.id}`)).status, 200);
  const left = await db.select({ text: agentMessages.text }).from(agentMessages).where(eq(agentMessages.userId, kim.id));
  assert.deepEqual(left.map((m) => m.text), ["no bank"]);
});

test("two grown-ups joining each other's families at once: never a 500 (one lock order)", async () => {
  await fresh();
  await addUser(db, "robin");
  await addUser(db, "u1");
  await addUser(db, "u2");
  const u1 = client(base);
  await u1.login("u1");
  const u2 = client(base);
  await u2.login("u2");
  for (let i = 0; i < 5; i++) {
    const [i1, i2] = [await invite(u1), await invite(u2)];
    const [a, b] = await Promise.all([u1.call("POST", "/api/family/join", { token: i2 }), u2.call("POST", "/api/family/join", { token: i1 })]);
    assert.ok(a.status !== 500 && b.status !== 500, `${a.status} ${b.status}`);
    if (a.status === 200 || b.status === 200) break;
  }
});

test("an agent message that read the family's bank isn't kept once its grown-up is taken out (a run outlasting the removal)", async () => {
  await fresh();
  const robin = await owner();
  const kim = (await (await post("/api/auth/signup", { username: "kim", password: PASSWORD, invite: await invite(robin) })).json()).user;
  const [{ id: profile }] = await db.select({ id: languageProfiles.id }).from(languageProfiles);
  assert.equal((await robin.call("DELETE", `/api/family/members/${kim.id}`)).status, 200);
  await appendAgentMessage(db, kim.id, { role: "assistant", text: "the run's late reply" }, profile);
  await appendAgentMessage(db, kim.id, { role: "assistant", text: "no bank" });
  assert.deepEqual((await db.select({ text: agentMessages.text }).from(agentMessages).where(eq(agentMessages.userId, kim.id))).map((m) => m.text), ["no bank"]);
});

test("family writes are refused while a kids learner is on; a full family is 'full', and the invite stays open", async () => {
  await fresh();
  const robin = await owner("robin", [KID]);
  await robin.pick(KID.name);
  assert.equal((await robin.call("POST", "/api/family/invites")).status, 403);
  assert.equal((await robin.call("GET", "/api/family")).status, 200, "seeing it is fine");

  const ok = await owner("ok", []);
  const token = await invite(ok);
  const [{ familyId }] = await db.select({ familyId: familyMembers.familyId }).from(familyMembers).innerJoin(users, eq(users.id, familyMembers.userId)).where(eq(users.username, "ok"));
  for (let i = 0; i < 7; i++) {
    const { user } = await addUser(db, `g${i}`);
    await db.update(familyMembers).set({ familyId, role: "grownup" }).where(eq(familyMembers.userId, user.id));
  }
  const r = await (await post("/api/auth/signup", { username: "ninth", password: PASSWORD, invite: token })).json();
  assert.equal(r.invite, "full");
  assert.equal((await post("/api/auth/invite", { token })).status, 200, "still open");
});
