import { randomBytes } from "node:crypto";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { NO_PASSWORD, clientAddress, isSecureRequest, parseCookies, serializeCookie, usernameFromEmail } from "../../scripts/auth.mjs";
import { createIdentityUser, findIdentityUser, hasUsers } from "../../scripts/db/accounts.ts";
import { envFile, parseEnv } from "../../scripts/voice.mjs";
import type { GoogleNonceReply, GoogleSignInRequest } from "../shared/wire.ts";
import { joinNewAccount } from "./family.ts";
import { authUserOf, meReply, signupAttempt, startSession, throttleAttempt, throttleSucceed } from "./auth.ts";
import { rawDb } from "./db.ts";
import { HttpError, methodNotAllowed, readJsonBody, sendJson, subPath } from "./sse.ts";

// Sign in with Google (ld-f85.2, docs/DATA.md §Auth "Google sign-in").
//
//   GET  /api/auth/google/nonce  public  → {nonce}; sets the ld_gnonce cookie
//   POST /api/auth/google        public  {credential} → MeReply + session cookie
//
// The page draws Google's own button (Google Identity Services, popup) with
// the client id from /api/auth/me (`googleClientId`) and a nonce from here.
// Google hands the page an ID token, a JWT it signed, which comes here: it is
// verified against Google's published keys, its issuer, its audience (our
// client id, so a token made for another site is refused), its expiry, a
// verified email, and the nonce, which must be the one this browser was
// given (the httpOnly cookie), so a token lifted from another browser can't
// be replayed here. Nothing else is read from Google, and nothing is sent
// to it but the key-set fetch.
//
// The token's `sub` (Google's stable account id) is what signs in: a known
// one is its user; an unknown one signs up (open sign-up, the tailnet being
// the gate): a new user named from the email, with no password, owning a
// new family. A disabled user is refused like a wrong password. The login
// throttle counts failures by the client's address.
//
// Both refuse (409) before the first run, like sign-up.
//
// Off when LINGO_GOOGLE_CLIENT_ID is unset (the shell's, else .env.local's):
// no button, and both routes answer 404.

const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const GOOGLE_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
/** A Google web client id: digits, a dash, letters and digits. */
const CLIENT_ID_RE = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

export const NONCE_COOKIE = "ld_gnonce";
/** Nonces a browser holds at once (two login tabs, a button redrawn), kept
 *  in the one cookie joined by "." (base64url has none); a token's must be
 *  one of them, and a try takes its own out. */
const NONCES_KEPT = 3;
const noncesOf = (req: IncomingMessage): string[] => (parseCookies(req.headers.cookie)[NONCE_COOKIE] ?? "").split(".").filter(Boolean);
/** Long enough to open the popup and choose an account. */
const NONCE_MS = 10 * 60 * 1000;

let configured: { clientId: string | null; keys?: JWTVerifyGetKey } | undefined;
let remoteKeys: JWTVerifyGetKey | null = null;

/** Tests: this client id and these keys (null client id: off); undefined
 *  goes back to the environment and Google's key set. */
export function configureGoogle(c: { clientId: string | null; keys?: JWTVerifyGetKey } | undefined): void {
  configured = c;
}

/** The Google client id, or null when Google sign-in is off. */
export function googleClientId(): string | null {
  if (configured) return configured.clientId;
  let id = process.env.LINGO_GOOGLE_CLIENT_ID;
  if (id === undefined) {
    try {
      id = parseEnv(fs.readFileSync(envFile(), "utf8")).LINGO_GOOGLE_CLIENT_ID;
    } catch {
      id = undefined;
    }
  }
  const v = (id ?? "").trim();
  return CLIENT_ID_RE.test(v) ? v : null;
}

/** Google's signing keys, fetched by jose when first needed and cached. */
function keys(): JWTVerifyGetKey {
  if (configured?.keys) return configured.keys;
  return (remoteKeys ??= createRemoteJWKSet(new URL(GOOGLE_KEYS_URL)));
}

/** What a verified token says: the account and its (verified) email. */
export interface GoogleAccount {
  subject: string;
  email: string;
}

/** Verify an ID token from the page for `nonce`, or null for any reason a
 *  sign-in is refused (forged, expired, another site's, unverified email,
 *  another browser's). Never says which: the reply is the same. */
export async function verifyGoogleToken(token: string, clientId: string, nonces: string[]): Promise<GoogleAccount | null> {
  try {
    const { payload } = await jwtVerify(token, keys(), { issuer: GOOGLE_ISSUERS, audience: clientId, algorithms: ["RS256"], clockTolerance: 30 });
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    if (payload.email_verified !== true || typeof payload.email !== "string") return null;
    if (typeof payload.nonce !== "string" || !payload.nonce || !nonces.includes(payload.nonce)) return null;
    return { subject: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

const REFUSED = "Google didn't sign you in. Try again.";

/** The nonce a token claims, read without trusting it: only to take that
 *  nonce out of the cookie once tried. "" when unreadable. */
function tokenNonce(token: string): string {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as { nonce?: unknown };
    return typeof claims.nonce === "string" ? claims.nonce : "";
  } catch {
    return "";
  }
}

/**
 * A fresh Google sign-in as `userId` (setting a Google-made account's first
 * password, auth.ts): the token verified and its nonce used up exactly as a
 * sign-in's, on the same throttle; true only when its subject is this user's
 * linked Google account.
 */
export async function googleConfirms(req: IncomingMessage, res: ServerResponse, credential: string, userId: string): Promise<boolean> {
  const clientId = googleClientId();
  if (!clientId) return false;
  const key = `google:${clientAddress(req.headers, req.socket.remoteAddress)}`;
  throttleAttempt(res, key);
  const nonces = noncesOf(req);
  const account = await verifyGoogleToken(credential, clientId, nonces);
  const tried = tokenNonce(credential);
  const used = nonces.filter((n) => n !== tried);
  res.setHeader("Set-Cookie", serializeCookie(NONCE_COOKIE, used.join("."), { maxAge: used.length ? NONCE_MS / 1000 : 0, httpOnly: true, sameSite: "Strict", secure: isSecureRequest(req.headers) }));
  const user = account ? await findIdentityUser(rawDb(), "google", account.subject) : undefined;
  if (!user || user.id !== userId) return false;
  throttleSucceed(key);
  return true;
}

/** An ID token is a few kilobytes; the body is that and its key. */
const MAX_BODY = 16 << 10;

export async function handleGoogle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const clientId = googleClientId();
  if (!clientId) return sendJson(res, 404, { error: "no such route" });
  const seg = subPath(req);
  const secure = isSecureRequest(req.headers);
  // Not before the first run: the first account is the admin, made on the
  // Mac with the seed (handleFirstRun). A Google sign-up then would be an
  // account, and the first run would never come.
  if (!(await hasUsers(rawDb()))) throw new HttpError(409, "no one has an account yet: create the first one on the Mac that runs Lingo Dojo");
  if (seg === "nonce") {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    const nonce = randomBytes(24).toString("base64url");
    const kept = [...noncesOf(req), nonce].slice(-NONCES_KEPT).join(".");
    res.setHeader("Set-Cookie", serializeCookie(NONCE_COOKIE, kept, { maxAge: NONCE_MS / 1000, httpOnly: true, sameSite: "Strict", secure }));
    res.setHeader("Cache-Control", "no-store");
    return sendJson(res, 200, { nonce } satisfies GoogleNonceReply);
  }
  if (seg) return sendJson(res, 404, { error: "no such route" });
  if (req.method !== "POST") return methodNotAllowed(res, "POST");
  const body = (await readJsonBody<unknown>(req, MAX_BODY)) as Partial<GoogleSignInRequest> | null;
  const credential = typeof body?.credential === "string" ? body.credential : "";
  if (!credential) throw new HttpError(400, "credential is required");
  const key = `google:${clientAddress(req.headers, req.socket.remoteAddress)}`;
  throttleAttempt(res, key);
  const nonces = noncesOf(req);
  const account = await verifyGoogleToken(credential, clientId, nonces);
  // The token's nonce is used up whatever happens: one token, one try. The
  // browser's others (another tab's) stay.
  const tried = tokenNonce(credential);
  const used = nonces.filter((n) => n !== tried);
  res.setHeader("Set-Cookie", serializeCookie(NONCE_COOKIE, used.join("."), { maxAge: used.length ? NONCE_MS / 1000 : 0, httpOnly: true, sameSite: "Strict", secure }));
  if (!account) throw new HttpError(401, REFUSED);
  const db = rawDb();
  let user = await findIdentityUser(db, "google", account.subject);
  let invite: Awaited<ReturnType<typeof joinNewAccount>>;
  if (!user) {
    // A new account: the same day's cap per address as password sign-up.
    signupAttempt(req, res);
    user = await createIdentityUser(db, { provider: "google", subject: account.subject, email: account.email, base: usernameFromEmail(account.email), noPassword: NO_PASSWORD });
    // Only a new account joins an invite's family by itself; one that
    // exists is asked on the page (it would move: family.ts).
    invite = await joinNewAccount(user.id, body?.invite);
  }
  if (user.disabledAt) throw new HttpError(401, REFUSED);
  throttleSucceed(key);
  const ctx = await startSession(req, res, authUserOf(user));
  sendJson(res, 200, { ...(await meReply(ctx)), ...(invite ? { invite } : {}) });
}
