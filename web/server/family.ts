// A family's grown-ups and invites (ld-f85.3, docs/DATA.md §Auth
// "Families"). Every grown-up sees the family; only its owner renames it,
// invites, cancels an invite or takes a grown-up out.
//
//   GET    /api/family                   {name, role, members, invites (owner only)}
//   PUT    /api/family                   {name}: rename (owner)
//   POST   /api/family/invites           a new invite; its token is in the reply, once (owner)
//   DELETE /api/family/invites/<id>      cancel an open invite (owner)
//   DELETE /api/family/members/<userId>  take a grown-up out (owner; never the owner)
//   POST   /api/family/join              {token}: the signed-in grown-up joins (their own
//                                        family must be theirs alone, with no learner)
//   POST   /api/auth/invite              {token}: which family an invite is for (public)
//
// A token travels in a body, never in an address: addresses are logged.

import type { IncomingMessage, ServerResponse } from "node:http";
import { acceptInvite, addInvite, hashInviteToken, newInviteToken, cancelInvite, cleanFamilyName, familyName, inviteFor, InviteLimitError, membersOf, openInvites, removeMember, renameFamily, type JoinResult } from "../../scripts/db/families.ts";
import type { FamilyReply, InvitePeek, MadeInvite } from "../shared/wire.ts";
import { authUserOf, meReply, startSession, throttleAttempt, throttleSucceed, type Ctx } from "./auth.ts";
import { clientAddress } from "../../scripts/auth.mjs";
import { findUserByUsername, isUuid } from "../../scripts/db/accounts.ts";
import { rawDb } from "./db.ts";
import { HttpError, methodNotAllowed, readJsonBody, sendJson, subPath } from "./sse.ts";

/** An invite token as the link carries it: 32 random bytes, base64url. */
export const INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const GONE = "That invite has been used, cancelled or has run out. Ask for a new one.";

/** The token from a body, or null when it isn't one. */
export function inviteToken(raw: unknown): string | null {
  return typeof raw === "string" && INVITE_TOKEN_RE.test(raw) ? raw : null;
}

/** What a refused join says. */
export function joinRefusal(r: JoinResult): HttpError | null {
  if (!("refused" in r)) return null;
  switch (r.refused) {
    case "gone":
      return new HttpError(404, GONE, "invite_gone");
    case "full":
      return new HttpError(409, "That family has as many grown-ups as it can have.");
    case "has_learners":
      return new HttpError(409, "Your account has its own learners. Joining would leave them behind, so it can't join another family.");
    case "has_grownups":
      return new HttpError(409, "Other grown-ups share your family. Joining would leave them behind, so it can't join another family.");
  }
}

/** /api/auth/invite (public): the family an invite is for, before signing in. */
export async function handleInvitePeek(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (subPath(req)) return sendJson(res, 404, { error: "no such route" });
  if (req.method !== "POST") return methodNotAllowed(res, "POST");
  // Guessing tokens is hopeless (256 bits), but it costs a query: the
  // login throttle by address, and a good look clears it.
  const key = `invite:${clientAddress(req.headers, req.socket.remoteAddress)}`;
  throttleAttempt(res, key);
  const token = inviteToken(((await readJsonBody<unknown>(req, 1024)) as { token?: unknown } | null)?.token);
  const invite = token ? await inviteFor(rawDb(), hashInviteToken(token)) : null;
  if (!invite) throw new HttpError(404, GONE, "invite_gone");
  throttleSucceed(key);
  sendJson(res, 200, { family: invite.name } satisfies InvitePeek);
}

/** /api/family, behind a session. */
export async function handleFamily(req: IncomingMessage, res: ServerResponse, ctx: Ctx): Promise<void> {
  const db = rawDb();
  const familyId = ctx.family.id;
  const owner = ctx.family.role === "owner";
  const [what, id, ...rest] = subPath(req).split("/");
  if (rest.length) return sendJson(res, 404, { error: "no such route" });
  const ownerOnly = () => {
    if (!owner) throw new HttpError(403, "Only the family's owner can do that.");
    // Not while a kids learner is on (the menu hides it; the route agrees):
    // inviting and taking grown-ups out are a grown-up's.
    if (ctx.learner?.mode === "kids") throw new HttpError(403, "Switch to a grown-up's learner to manage the family.");
  };

  if (!what) {
    if (req.method === "GET") {
      const reply: FamilyReply = {
        name: (await familyName(db, familyId)) ?? "",
        role: ctx.family.role,
        members: (await membersOf(db, familyId)).map((m) => ({ ...m, you: m.userId === ctx.user.id })),
        invites: owner ? (await openInvites(db, familyId)).map((i) => ({ id: i.id, createdAt: i.createdAt.toISOString(), expiresAt: i.expiresAt.toISOString() })) : [],
      };
      return sendJson(res, 200, reply);
    }
    if (req.method === "PUT") {
      ownerOnly();
      const name = cleanFamilyName(((await readJsonBody<unknown>(req, 4096)) as { name?: unknown } | null)?.name);
      if (!name) throw new HttpError(400, "Give the family a name.");
      await renameFamily(db, familyId, name);
      return sendJson(res, 200, { name });
    }
    return methodNotAllowed(res, "GET, PUT");
  }

  if (what === "invites" && id === undefined) {
    if (req.method !== "POST") return methodNotAllowed(res, "POST");
    ownerOnly();
    const { token, hash } = newInviteToken();
    try {
      const made = await addInvite(db, { familyId, tokenHash: hash, createdBy: ctx.user.id });
      return sendJson(res, 201, { id: made.id, createdAt: made.createdAt.toISOString(), expiresAt: made.expiresAt.toISOString(), token } satisfies MadeInvite);
    } catch (e) {
      if (e instanceof InviteLimitError) throw new HttpError(409, e.message);
      throw e;
    }
  }
  if (what === "invites") {
    if (req.method !== "DELETE") return methodNotAllowed(res, "DELETE");
    ownerOnly();
    if (!isUuid(id) || !(await cancelInvite(db, familyId, id))) throw new HttpError(404, "no such invite");
    return sendJson(res, 200, { cancelled: true });
  }
  if (what === "members" && id !== undefined) {
    if (req.method !== "DELETE") return methodNotAllowed(res, "DELETE");
    ownerOnly();
    if (!isUuid(id) || !(await removeMember(db, familyId, id))) throw new HttpError(404, "no such grown-up in this family");
    return sendJson(res, 200, { removed: true });
  }
  if (what === "join" && id === undefined) {
    if (req.method !== "POST") return methodNotAllowed(res, "POST");
    const token = inviteToken(((await readJsonBody<unknown>(req, 1024)) as { token?: unknown } | null)?.token);
    if (!token) throw new HttpError(404, GONE, "invite_gone");
    const result = await acceptInvite(db, { tokenHash: hashInviteToken(token), userId: ctx.user.id });
    const refused = joinRefusal(result);
    if (refused) throw refused;
    // Joining ended this account's sessions (a session names its family).
    const user = await findUserByUsername(db, ctx.user.username);
    if (!user) throw new HttpError(401, "log in again");
    const next = await startSession(req, res, authUserOf(user));
    return sendJson(res, 200, await meReply(next));
  }
  return sendJson(res, 404, { error: "no such route" });
}

/**
 * A new account made with an invite held (sign-up or Google): it joins that
 * family instead of keeping the one createUser made. A dead invite leaves
 * the account in its own family; the reply's `invite` says which.
 */
export async function joinNewAccount(userId: string, raw: unknown): Promise<"joined" | "gone" | "full" | "failed" | undefined> {
  const token = inviteToken(raw);
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (!token) return "gone";
  // The account exists already: a failed join must not fail the sign-up
  // (a retry would find the name taken). It keeps its own family.
  try {
    const r = await acceptInvite(rawDb(), { tokenHash: hashInviteToken(token), userId });
    if ("joined" in r || "already" in r) return "joined";
    return r.refused === "full" ? "full" : "gone";
  } catch (e) {
    console.warn("[lingo-dojo] invite: joining a new account failed:", String((e as Error)?.message || e));
    return "failed";
  }
}
