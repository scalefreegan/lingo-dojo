import type { IncomingMessage, ServerResponse } from "node:http";
import { NO_PASSWORD, createLoginThrottle, hashPassword, verifyPassword } from "../../scripts/auth.mjs";
import { findUserByUsername } from "../../scripts/db/accounts.ts";
import { checkPin, pinState, storePin } from "../../scripts/db/pins.ts";
import { PIN_RE } from "../../scripts/stickers.mjs";
import type { ErrorCode } from "../shared/wire.ts";
import type { PinState, SetPinRequest } from "../shared/stickers.ts";
import type { Ctx } from "./auth.ts";
import { rawDb } from "./db.ts";
import { HttpError, readJsonBody, sendJson } from "./sse.ts";

// The grown-up PIN (docs/DATA.md §Stickers and the grown-up PIN), copied
// from Schoolhouse Arcade's: four digits between a child and the grown-up's
// side of the sticker book (adding or taking away stickers, moving a placed
// one; step 3's prize shelf and build goal will sit behind it too). One per
// account: the kids learner plays under the grown-up's login, so the login
// alone says nothing about who is at the screen.
//
//  - Stored only as a scrypt hash with its own salt (scripts/auth.mjs
//    hashPassword, the passwords' format), in grownup_pins; never logged,
//    never in a reply.
//  - Sent on every request that needs it (the X-Grownup-Pin header) and
//    checked here each time: the browser is never told "you are a grown-up
//    now", so there is no unlocked state to leave behind for a child.
//  - Four digits is ten thousand guesses, so the guard matters more than
//    the hash: five wrong tries in a row lock it for a minute, counted in
//    the database under a lock on the row (scripts/db/pins.ts checkPin).
//    A request with no PIN at all is a question ("is one needed?"), not a
//    guess, and isn't counted.
//  - Choosing or changing it asks for the account's password, which a
//    child playing on the grown-up's login doesn't know. Wrong passwords
//    are throttled like logins (5 in 15 minutes, then 30 s), per account.
//
// Refusals are 403/409/429, never 401: a 401 means "logged out" to the page
// (api.ts sends it back to the login screen). Every sentence is fixed, and
// nothing about the PIN or the password reaches a log line.

export const PIN_HEADER = "x-grownup-pin";

const PIN_NEEDED: ErrorCode = "pin_needed";
const PIN_WRONG: ErrorCode = "pin_wrong";
const PIN_LOCKED: ErrorCode = "pin_locked";
const PIN_UNSET: ErrorCode = "pin_unset";
const PIN_PASSWORD: ErrorCode = "pin_password";

/** Wrong passwords when choosing a PIN, per account. */
const passwords = createLoginThrottle();

/** Forget the wrong passwords (tests). */
export function resetPinThrottle(): void {
  passwords.clear();
}

function locked(res: ServerResponse | null, until: Date, now: number): HttpError {
  const s = Math.max(1, Math.ceil((until.getTime() - now) / 1000));
  res?.setHeader("Retry-After", String(s));
  return new HttpError(429, `Too many wrong tries. Wait ${s} seconds.`, PIN_LOCKED);
}

/** GET /api/stickers/pin: is there a PIN, and is it locked now. */
export async function readPinState(ctx: Ctx, now = new Date()): Promise<PinState> {
  const s = await pinState(rawDb(), ctx.family.id, now);
  return { set: s.set, lockedFor: s.lockedUntil ? Math.ceil((s.lockedUntil.getTime() - now.getTime()) / 1000) : 0 };
}

/**
 * Let the request through only if it carries this account's PIN. Throws
 * 403 pin_needed (none sent), 409 pin_unset (none chosen yet), 403
 * pin_wrong, or 429 pin_locked (five wrong in a row: a minute's wait,
 * whatever is sent meanwhile).
 */
export async function requirePin(req: IncomingMessage, res: ServerResponse | null, ctx: Ctx, now = new Date()): Promise<void> {
  const sent = req.headers[PIN_HEADER];
  if (sent === undefined) {
    const s = await pinState(rawDb(), ctx.family.id, now);
    if (!s.set) throw new HttpError(409, "There is no grown-up PIN yet.", PIN_UNSET);
    throw new HttpError(403, "This needs the grown-up PIN.", PIN_NEEDED);
  }
  // Anything but four digits is a wrong try like any other (never compared).
  const pin = typeof sent === "string" && PIN_RE.test(sent) ? sent : null;
  const r = await checkPin(rawDb(), ctx.family.id, async (hash) => (pin ? verifyPassword(pin, hash) : false), now);
  if (r.ok) return;
  if (r.why === "unset") throw new HttpError(409, "There is no grown-up PIN yet.", PIN_UNSET);
  if (r.why === "locked") throw locked(res, r.until, now.getTime());
  throw new HttpError(403, "That isn't the grown-up PIN.", PIN_WRONG);
}

/**
 * POST /api/stickers/pin {password, pin}: choose the PIN, or change it. The
 * account's password either way (not the old PIN: a forgotten PIN is put
 * right the same way). The count and any lock start over.
 */
export async function setPin(req: IncomingMessage, res: ServerResponse, ctx: Ctx): Promise<void> {
  const body = (await readJsonBody<Partial<SetPinRequest>>(req, 8 << 10)) ?? {};
  const pin = typeof body.pin === "string" ? body.pin : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!PIN_RE.test(pin)) throw new HttpError(400, "A PIN is four digits.");
  if (!password) throw new HttpError(400, "Type the account's password to choose a PIN.");
  const key = `pin:${ctx.user.id}`;
  const wait = passwords.attempt(key);
  if (wait > 0) {
    const s = Math.ceil(wait / 1000);
    res.setHeader("Retry-After", String(s));
    throw new HttpError(429, `Too many wrong passwords. Wait ${s} seconds.`, PIN_LOCKED);
  }
  const user = await findUserByUsername(rawDb(), ctx.user.username);
  // An account Google made has no password to prove the grown-up with yet.
  if (user?.passwordHash === NO_PASSWORD) throw new HttpError(403, "This account has no password yet: set one in the account menu (Set a password), then choose the PIN.", PIN_PASSWORD);
  if (!user || user.id !== ctx.user.id || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError(403, "That isn't the account's password.", PIN_PASSWORD);
  }
  passwords.succeed(key);
  await storePin(rawDb(), ctx.family.id, await hashPassword(pin));
  sendJson(res, 200, { set: true, lockedFor: 0 } satisfies PinState);
}

