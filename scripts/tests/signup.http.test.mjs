// Open sign-up and Google sign-in (ld-f85.2) over HTTP on PGlite. Google's
// keys are a key pair made here (configureGoogle): no token ever reaches
// Google and nothing leaves the machine. Every name is made up.
//   node --test scripts/tests/signup.http.test.mjs

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { serveApi } from "./connect-stack.mjs";
import { copyFixture } from "./helpers.mjs";
import { KID, PASSWORD, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";
import { NO_PASSWORD, usernameFromEmail, verifyPassword } from "../auth.mjs";
import { createLearner, disableUser } from "../db/accounts.ts";
import { propose } from "../db/sharedReadings.ts";
import { familyMembers, userIdentities, users } from "../db/schema.ts";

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
const jwk = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "RS256", use: "sig" };
const KEYS = createLocalJWKSet({ keys: [jwk] });

let base, close;
const dbs = [];
async function freshRoutes() {
  const t = await freshDb();
  dbs.push(t);
  setDb(t.db);
  resetLoginThrottle();
  configureGoogle({ clientId: CLIENT_ID, keys: KEYS });
  return t;
}
before(async () => ({ base, close } = await serveApi(apiPlugins, { db: (await freshRoutes()).db })));
after(async () => {
  configureGoogle(undefined);
  await close();
  for (const t of dbs) await t.close();
});

/** An ID token as Google would sign it, with `over` replacing claims. */
async function idToken(over = {}, key = privateKey) {
  const claims = { sub: "g-111", email: "Ada.Lovelace+x@example.com", email_verified: true, aud: CLIENT_ID, iss: "https://accounts.google.com", ...over };
  const { aud, iss, ...rest } = claims;
  return new SignJWT(rest).setProtectedHeader({ alg: "RS256", kid: "test-key" }).setAudience(aud).setIssuer(iss).setIssuedAt().setExpirationTime(over.exp ?? "5m").sign(key);
}

const cookieOf = (res, name) => {
  for (const c of res.headers.getSetCookie()) {
    const m = new RegExp(`^${name}=([^;]*)`).exec(c);
    if (m) return m[1];
  }
  return null;
};

/** The page's flow: a nonce (and its cookie), then the token. `nonce`
 *  replaces the one signed into the token. Returns the reply and a client
 *  signed in with the session it set. */
async function googleSignIn(claims = {}, { nonce, sendCookie = true } = {}) {
  const n = await fetch(`${base}/api/auth/google/nonce`);
  assert.equal(n.status, 200);
  const given = (await n.json()).nonce;
  const cookie = cookieOf(n, "ld_gnonce");
  assert.equal(cookie, given, "the cookie holds the nonce the page is given");
  const credential = await idToken({ nonce: nonce ?? given, ...claims });
  const res = await fetch(`${base}/api/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(sendCookie ? { Cookie: `ld_gnonce=${cookie}` } : {}) },
    body: JSON.stringify({ credential }),
  });
  const body = await res.json();
  const session = cookieOf(res, "ld_session");
  return { status: res.status, body, c: client(base, { cookie: session ? `ld_session=${session}` : "" }) };
}

const post = (url, body) => fetch(`${base}${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/* --------------------------------- sign-up -------------------------------- */

test("sign-up: anyone may make an account, which owns a new family and is signed in; a taken name and a weak password are refused", async () => {
  const { db } = await freshRoutes();
  // Not before the first run: the first account is the admin, made on the Mac.
  assert.equal((await post("/api/auth/signup", { username: "early", password: PASSWORD })).status, 409);
  await addUser(db, "robin");

  const res = await post("/api/auth/signup", { username: "Lee", password: PASSWORD });
  assert.equal(res.status, 200);
  const me = await res.json();
  assert.equal(me.user.username, "lee", "lowercased");
  assert.equal(me.user.isAdmin, false);
  assert.deepEqual(me.learners, [], "a new family has no learners yet");
  const [lee] = await db.select().from(users).where(eq(users.username, "lee"));
  const [member] = await db.select().from(familyMembers).where(eq(familyMembers.userId, lee.id));
  assert.deepEqual([member.familyId, member.role], [lee.id, "owner"], "its own family, with its id");
  const c = client(base, { cookie: `ld_session=${cookieOf(res, "ld_session")}` });
  assert.equal((await c.call("GET", "/api/auth/me")).body.user.username, "lee", "signed in");

  assert.equal((await post("/api/auth/signup", { username: "robin", password: PASSWORD })).status, 409, "taken");
  assert.equal((await post("/api/auth/signup", { username: "kim", password: "short" })).status, 400);
  assert.equal((await post("/api/auth/signup", { username: "no spaces", password: PASSWORD })).status, 400);
});

/* ------------------------------ Google sign-in ----------------------------- */

test("Google off: no client id on /me and both routes are 404", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  configureGoogle({ clientId: null });
  try {
    const me = await (await fetch(`${base}/api/auth/me`)).json();
    assert.equal(me.googleClientId, undefined);
    assert.equal((await fetch(`${base}/api/auth/google/nonce`)).status, 404);
    assert.equal((await post("/api/auth/google", { credential: "x" })).status, 404);
  } finally {
    configureGoogle({ clientId: CLIENT_ID, keys: KEYS });
  }
});

test("Google: a new account signs up (named from the email, no password, its own family); the same account signs in again as the same user", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  await addUser(db, "ada.lovelacex", PASSWORD); // the name the email would give: the new one gets -2

  const me = (await (await fetch(`${base}/api/auth/me`)).json());
  assert.equal(me.googleClientId, CLIENT_ID, "the page is told the client id while signed out");

  const first = await googleSignIn();
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.user.username, "ada.lovelacex-2");
  assert.equal(first.body.user.isAdmin, false);
  assert.equal((await first.c.call("GET", "/api/auth/me")).body.user.username, "ada.lovelacex-2", "signed in");
  const [user] = await db.select().from(users).where(eq(users.username, "ada.lovelacex-2"));
  assert.equal(user.passwordHash, NO_PASSWORD);
  assert.equal(await verifyPassword("", user.passwordHash), false, "no password signs in to it");
  const [identity] = await db.select().from(userIdentities).where(eq(userIdentities.userId, user.id));
  assert.deepEqual([identity.provider, identity.subject, identity.email], ["google", "g-111", "Ada.Lovelace+x@example.com"]);
  const [member] = await db.select().from(familyMembers).where(eq(familyMembers.userId, user.id));
  assert.equal(member.familyId, user.id);

  // Again, even with another email on the account: the same user, by `sub`.
  const again = await googleSignIn({ email: "new.address@example.com" });
  assert.equal(again.status, 200);
  assert.equal(again.body.user.id, user.id);
  assert.equal((await db.select().from(users)).length, 3, "no second user");
});

test("Google refuses a token that isn't this browser's, this app's, Google's, current or verified, and a disabled account", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  const refused = async (label, claims, opts) => {
    resetLoginThrottle();
    const r = await googleSignIn(claims, opts);
    assert.equal(r.status, 401, `${label}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.error, "Google didn't sign you in. Try again.", `${label}: one reply for every refusal`);
  };
  await refused("another browser's nonce", {}, { nonce: "someone-elses" });
  await refused("no nonce cookie", {}, { sendCookie: false });
  await refused("another app's token", { aud: "999-other.apps.googleusercontent.com" });
  await refused("another issuer", { iss: "https://evil.example" });
  await refused("unverified email", { email_verified: false });
  await refused("expired", { exp: Math.floor(Date.now() / 1000) - 3600 });
  const { privateKey: stranger } = await generateKeyPair("RS256");
  {
    resetLoginThrottle();
    const n = await fetch(`${base}/api/auth/google/nonce`);
    const nonce = (await n.json()).nonce;
    const res = await fetch(`${base}/api/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `ld_gnonce=${nonce}` },
      body: JSON.stringify({ credential: await idToken({ nonce }, stranger) }),
    });
    assert.equal(res.status, 401, "signed with a key that isn't Google's");
  }
  assert.equal((await db.select().from(userIdentities)).length, 0, "no refusal made an account");

  resetLoginThrottle();
  const ok = await googleSignIn({ sub: "g-222", email: "lee@example.com" });
  assert.equal(ok.status, 200);
  await disableUser(db, ok.body.user.username);
  await refused("disabled", { sub: "g-222", email: "lee@example.com" });
});

test("Google: a try clears the nonce cookie and sets the session", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  const n = await fetch(`${base}/api/auth/google/nonce`);
  const nonce = (await n.json()).nonce;
  const credential = await idToken({ nonce, sub: "g-333" });
  const send = () =>
    fetch(`${base}/api/auth/google`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: `ld_gnonce=${nonce}` }, body: JSON.stringify({ credential }) });
  const first = await send();
  assert.equal(first.status, 200);
  assert.match(first.headers.getSetCookie().join("\n"), /ld_gnonce=;.*Max-Age=0/, "the nonce cookie is cleared");
  assert.equal(first.headers.getSetCookie().filter((c) => c.startsWith("ld_session=")).length, 1, "and the session cookie set");
});

test("usernameFromEmail keeps a valid username", () => {
  assert.equal(usernameFromEmail("Ada.Lovelace+x@example.com"), "ada.lovelacex");
  assert.equal(usernameFromEmail("José.Núñez@example.com"), "jose.nunez");
  assert.equal(usernameFromEmail("__x__@example.com"), "x");
  assert.equal(usernameFromEmail("王@example.com"), "grown-up");
  assert.equal(usernameFromEmail("a".repeat(60) + "@x.com").length, 28);
});

/* ------------------------------ review fixes ------------------------------ */

test("Google and sign-up both wait for the first run", async () => {
  await freshRoutes();
  assert.equal((await fetch(`${base}/api/auth/google/nonce`)).status, 409);
  assert.equal((await post("/api/auth/google", { credential: "x" })).status, 409);
  assert.equal((await post("/api/auth/signup", { username: "early", password: PASSWORD })).status, 409);
});

test("sign-up: at most SIGNUPS_PER_DAY accounts a day from one address, made or not", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  const { SIGNUPS_PER_DAY } = await import("../../web/server/auth.ts");
  for (let i = 0; i < SIGNUPS_PER_DAY; i++) assert.equal((await post("/api/auth/signup", { username: `kid${i}`, password: PASSWORD })).status, 200);
  const r = await post("/api/auth/signup", { username: "one-more", password: PASSWORD });
  assert.equal(r.status, 429);
  assert.ok(r.headers.get("retry-after"));
});

test("an account Google made has no password until it sets one; the PIN says so", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  const g = await googleSignIn({ sub: "g-444", email: "kim@example.com" });
  assert.equal(g.status, 200);
  assert.equal(g.body.user.passwordless, true);
  // The PIN routes act for a kids learner: one of the new family's.
  await createLearner(db, g.body.user.id, KID);
  await g.c.pick("Pip");
  const pin = await g.c.call("POST", "/api/stickers/pin", { password: "anything", pin: "1234" });
  assert.equal(pin.status, 403);
  assert.match(pin.body.error, /no password yet/);

  assert.equal((await g.c.call("POST", "/api/auth/password", { password: "short" })).status, 400);
  // The session alone is no proof (a child on the grown-up's browser).
  assert.equal((await g.c.call("POST", "/api/auth/password", { password: PASSWORD })).status, 403);
  assert.equal((await g.c.call("GET", "/api/auth/me")).body.googleClientId, CLIENT_ID, "the page can draw the button");
  const proof = async (claims) => {
    const n = await fetch(`${base}/api/auth/google/nonce`);
    const nonce = (await n.json()).nonce;
    return { credential: await idToken({ nonce, ...claims }), cookie: `ld_gnonce=${cookieOf(n, "ld_gnonce")}` };
  };
  const withProof = async (claims) => {
    const { credential, cookie } = await proof(claims);
    const r = await fetch(`${base}/api/auth/password`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: `${g.c.jar.cookie}; ${cookie}` }, body: JSON.stringify({ password: PASSWORD, credential }) });
    return { status: r.status, body: await r.json(), session: cookieOf(r, "ld_session") };
  };
  assert.equal((await withProof({ sub: "g-other", email: "other@example.com" })).status, 403, "another Google account is no proof");
  const ok = await withProof({ sub: "g-444", email: "kim@example.com" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  g.c.jar.cookie = `ld_session=${ok.session}`;
  const set = ok;
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal(set.body.user.passwordless, undefined);
  assert.equal((await g.c.call("GET", "/api/auth/me")).body.user.username, "kim", "still signed in (a new session)");
  assert.equal((await g.c.call("POST", "/api/auth/password", { password: PASSWORD })).status, 409, "only once");
  const login = await post("/api/auth/login", { username: "kim", password: PASSWORD });
  assert.equal(login.status, 200, "the password now signs in too");
  assert.equal((await post("/api/auth/login", { username: "robin", password: PASSWORD })).status, 200);
  assert.equal((await db.select().from(users).where(eq(users.username, "robin")))[0].passwordHash === NO_PASSWORD, false);
});

/* --------------------------- second review's fixes -------------------------- */

test("Google sign-ups count on the same day's cap as password sign-ups; a known Google account still signs in", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  const { SIGNUPS_PER_DAY } = await import("../../web/server/auth.ts");
  assert.equal((await googleSignIn({ sub: "g-first", email: "first@example.com" })).status, 200);
  for (let i = 1; i < SIGNUPS_PER_DAY; i++) assert.equal((await post("/api/auth/signup", { username: `pw${i}`, password: PASSWORD })).status, 200);
  assert.equal((await googleSignIn({ sub: "g-new", email: "new@example.com" })).status, 429, "a new Google account over the cap");
  assert.equal((await googleSignIn({ sub: "g-first", email: "first@example.com" })).status, 200, "signing in again makes nothing");
});

test("the browser keeps a few nonces: an older tab's button still works, and a try uses up only its own", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  const a = await fetch(`${base}/api/auth/google/nonce`);
  const nA = (await a.json()).nonce;
  const b = await fetch(`${base}/api/auth/google/nonce`, { headers: { Cookie: `ld_gnonce=${cookieOf(a, "ld_gnonce")}` } });
  const nB = (await b.json()).nonce;
  const jar = cookieOf(b, "ld_gnonce");
  assert.deepEqual(jar.split("."), [nA, nB]);
  const tryWith = (nonce, cookie) =>
    idToken({ nonce, sub: "g-tabs", email: "tabs@example.com" }).then((credential) =>
      fetch(`${base}/api/auth/google`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: `ld_gnonce=${cookie}` }, body: JSON.stringify({ credential }) }),
    );
  const first = await tryWith(nA, jar);
  assert.equal(first.status, 200, "the first tab's nonce");
  const left = cookieOf(first, "ld_gnonce");
  assert.equal(left, nB, "only the used one is taken out");
  assert.equal((await tryWith(nA, left)).status, 401, "used up");
  assert.equal((await tryWith(nB, left)).status, 200, "the second tab's still works");
});

test("a self-made account's vote never switches a shared reading on; an admin-made one's does", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  const made = async (username) => (await post("/api/auth/signup", { username, password: PASSWORD })).json();
  const x1 = (await made("x1")).user.id;
  const x2 = (await made("x2")).user.id;
  const yixiu = { word: "一宿", key: "一宿", reading: "yī xiǔ", scope: "all" };
  assert.equal(await propose(db, yixiu, "user", x1), "suggested");
  assert.equal(await propose(db, yixiu, "user", x2), "suggested", "two self-made accounts are not enough");
  const robin = (await db.select().from(users).where(eq(users.username, "robin")))[0].id;
  assert.equal(await propose(db, yixiu, "user", robin), "suggested", "one admin-made vote alone");
  const sky = await addUser(db, "sky");
  assert.equal(await propose(db, yixiu, "user", sky.user.id), "active", "two admin-made accounts");
});

test("a wrong password for an account Google made costs the same scrypt as any other (no timing tell)", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  assert.equal((await googleSignIn({ sub: "g-time", email: "timed@example.com" })).status, 200);
  const time = async (username) => {
    const t = performance.now();
    assert.equal((await post("/api/auth/login", { username, password: "wrong-password-1" })).status, 401);
    return performance.now() - t;
  };
  await time("nobody-here"); // the dummy hash made once
  const missing = await time("nobody-else");
  const google = await time("timed");
  assert.ok(google > missing / 3, `a Google account's refusal took ${google.toFixed(1)} ms, a missing user's ${missing.toFixed(1)} ms`);
});

test("a self-made account can vote for a reading on the list but never add one", async () => {
  const { db } = await freshRoutes();
  await addUser(db, "robin");
  const x1 = (await (await post("/api/auth/signup", { username: "x1", password: PASSWORD })).json()).user.id;
  const count = async () => (await db.execute(sql`select count(*)::int as n from shared_readings`)).rows[0].n;
  const word = { word: "一宿", key: "一宿", reading: "yī xiǔ", scope: "all" };
  assert.equal(await propose(db, word, "user", x1), "suggested");
  assert.equal(await count(), 0, "no row added");
  const robin = (await db.select().from(users).where(eq(users.username, "robin")))[0].id;
  assert.equal(await propose(db, word, "user", robin), "suggested");
  assert.equal(await count(), 1);
  assert.equal(await propose(db, word, "user", x1), "suggested", "a vote on the row is fine");
  assert.equal((await db.execute(sql`select count(*)::int as n from shared_reading_votes`)).rows[0].n, 2);
});
