// A family's grown-ups and the invites that add them (ld-f85.3, docs/DATA.md
// §Auth "Families"). A user belongs to one family (family_members' primary
// key), so joining moves them: allowed only out of a family that is theirs
// alone and has no learner, archived ones included (nothing to lose), which
// is then deleted. Leaving or being taken out puts them back in a family of
// their own (id = their user id, as createUser's).
//
// Erasable TypeScript only: the tests import it as is.

import { createHash, randomBytes } from "node:crypto";
import { and, asc, count, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import type { Db } from "./owned.ts";
import { agentMessages, authSessions, families, familyInvites, familyMembers, languageProfiles, learners, users } from "./schema.ts";

/** A new invite token (32 random bytes, base64url: the link's) and its
 *  SHA-256, all the database keeps. */
export function newInviteToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashInviteToken(token) };
}
export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** An invite runs out this many days after it is made. */
export const INVITE_DAYS = 7;
/** Open invites one family may have at once. */
export const MAX_OPEN_INVITES = 5;
/** Grown-ups one family may have. */
export const MAX_MEMBERS = 8;
/** A family's name, tidied: one line, at most 60 characters. */
export const FAMILY_NAME_MAX = 60;

export type Role = "owner" | "grownup";
export interface Member {
  userId: string;
  username: string;
  role: Role;
}
export interface InviteRow {
  id: string;
  createdAt: Date;
  expiresAt: Date;
}

const isOpen = (now: Date) => and(isNull(familyInvites.usedAt), isNull(familyInvites.cancelledAt), gt(familyInvites.expiresAt, now));

/** The family's name, or undefined for no such family. */
export async function familyName(db: Db, familyId: string): Promise<string | undefined> {
  const [row] = await db.select({ name: families.name }).from(families).where(eq(families.id, familyId));
  return row?.name;
}

/** Rename a family (the name already tidied by cleanFamilyName). */
export async function renameFamily(db: Db, familyId: string, name: string): Promise<void> {
  await db.update(families).set({ name }).where(eq(families.id, familyId));
}

/** One line, inner spaces folded, at most FAMILY_NAME_MAX; "" when nothing is left. */
export function cleanFamilyName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, FAMILY_NAME_MAX).trim();
}

/** The family's grown-ups, the owner first, then by when they joined. */
export async function membersOf(db: Db, familyId: string): Promise<Member[]> {
  const rows = await db
    .select({ userId: familyMembers.userId, username: users.username, role: familyMembers.role, at: familyMembers.createdAt })
    .from(familyMembers)
    .innerJoin(users, eq(users.id, familyMembers.userId))
    .where(eq(familyMembers.familyId, familyId))
    .orderBy(asc(familyMembers.createdAt));
  return rows.sort((a, b) => (a.role === b.role ? 0 : a.role === "owner" ? -1 : 1)).map(({ userId, username, role }) => ({ userId, username, role }));
}

/** The family's open invites, oldest first. */
export async function openInvites(db: Db, familyId: string, now = new Date()): Promise<InviteRow[]> {
  return db
    .select({ id: familyInvites.id, createdAt: familyInvites.createdAt, expiresAt: familyInvites.expiresAt })
    .from(familyInvites)
    .where(and(eq(familyInvites.familyId, familyId), isOpen(now)))
    .orderBy(asc(familyInvites.createdAt));
}

export class InviteLimitError extends Error {
  constructor() {
    super(`There are ${MAX_OPEN_INVITES} invites waiting already. Cancel one first.`);
    this.name = "InviteLimitError";
  }
}

/** A new invite (the hash only). Refused past MAX_OPEN_INVITES open ones,
 *  counted under the family's row lock so two at once can't both pass. */
export async function addInvite(db: Db, input: { familyId: string; tokenHash: string; createdBy: string }, now = new Date()): Promise<InviteRow> {
  return db.transaction(async (tx) => {
    await tx.select({ id: families.id }).from(families).where(eq(families.id, input.familyId)).for("no key update");
    const [{ n }] = await tx.select({ n: count() }).from(familyInvites).where(and(eq(familyInvites.familyId, input.familyId), isOpen(now)));
    if (n >= MAX_OPEN_INVITES) throw new InviteLimitError();
    const [row] = await tx
      .insert(familyInvites)
      .values({ ...input, expiresAt: new Date(now.getTime() + INVITE_DAYS * 24 * 3600 * 1000) })
      .returning({ id: familyInvites.id, createdAt: familyInvites.createdAt, expiresAt: familyInvites.expiresAt });
    return row;
  });
}

/** Cancel one of the family's open invites. False when it is not theirs or not open. */
export async function cancelInvite(db: Db, familyId: string, inviteId: string, now = new Date()): Promise<boolean> {
  const rows = await db
    .update(familyInvites)
    .set({ cancelledAt: now })
    .where(and(eq(familyInvites.id, inviteId), eq(familyInvites.familyId, familyId), isOpen(now)))
    .returning({ id: familyInvites.id });
  return rows.length > 0;
}

/** The family an open invite is for (its name), or null. */
export async function inviteFor(db: Db, tokenHash: string, now = new Date()): Promise<{ familyId: string; name: string } | null> {
  const [row] = await db
    .select({ familyId: familyInvites.familyId, name: families.name })
    .from(familyInvites)
    .innerJoin(families, eq(families.id, familyInvites.familyId))
    .where(and(eq(familyInvites.tokenHash, tokenHash), isOpen(now)));
  return row ?? null;
}

export type JoinResult =
  | { joined: string }
  | { already: string }
  | { refused: "gone" | "full" | "has_learners" | "has_grownups" };

/**
 * Use an open invite: the user leaves their own family (only one that is
 * theirs alone with no learner, which is deleted with its PIN and prizes)
 * and joins the invite's as a grown-up. Their sessions end (a session names
 * its family); the caller starts a new one.
 */
export async function acceptInvite(db: Db, input: { tokenHash: string; userId: string }, now = new Date()): Promise<JoinResult> {
  return db.transaction(async (tx) => {
    // One join per user at a time (two tabs, a double press): the user's
    // row first, so the second reads the membership the first left.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).for("no key update");
    // Locks in one order for every join: the user, the families (id order),
    // then invite rows. The invite is read first without a lock only to
    // learn its family; it is locked and checked again below.
    const [seen] = await tx.select({ familyId: familyInvites.familyId }).from(familyInvites).where(and(eq(familyInvites.tokenHash, input.tokenHash), isOpen(now)));
    if (!seen) return { refused: "gone" } as const;
    // Stable while the user's row is held (removeMember takes it too).
    const [mine] = await tx.select({ familyId: familyMembers.familyId }).from(familyMembers).where(eq(familyMembers.userId, input.userId));
    if (mine?.familyId === seen.familyId) return { already: seen.familyId };
    for (const id of [seen.familyId, mine?.familyId].filter((x): x is string => !!x).sort()) {
      await tx.select({ id: families.id }).from(families).where(eq(families.id, id)).for("update");
    }
    const [invite] = await tx
      .select({ id: familyInvites.id, familyId: familyInvites.familyId })
      .from(familyInvites)
      .where(and(eq(familyInvites.tokenHash, input.tokenHash), isOpen(now)))
      .for("update");
    if (!invite || invite.familyId !== seen.familyId) return { refused: "gone" } as const;
    // The old family's open invites: deleting the family touches them.
    if (mine) await tx.select({ id: familyInvites.id }).from(familyInvites).where(and(eq(familyInvites.familyId, mine.familyId), isOpen(now))).for("update");
    const [{ n }] = await tx.select({ n: count() }).from(familyMembers).where(eq(familyMembers.familyId, invite.familyId));
    if (n >= MAX_MEMBERS) return { refused: "full" } as const;
    if (mine) {
      const [{ others }] = await tx
        .select({ others: count() })
        .from(familyMembers)
        .where(and(eq(familyMembers.familyId, mine.familyId), ne(familyMembers.userId, input.userId)));
      if (others > 0) return { refused: "has_grownups" } as const;
      const [{ kids }] = await tx.select({ kids: count() }).from(learners).where(eq(learners.familyId, mine.familyId));
      if (kids > 0) return { refused: "has_learners" } as const;
    }
    await tx.update(familyInvites).set({ usedAt: now, usedBy: input.userId }).where(eq(familyInvites.id, invite.id));
    // A session names (user, family): they go before the membership moves.
    await tx.delete(authSessions).where(eq(authSessions.userId, input.userId));
    if (mine) {
      await tx.delete(familyMembers).where(eq(familyMembers.userId, input.userId));
      // Its invites, locked above, are cancelled before the family goes.
      await tx.update(familyInvites).set({ cancelledAt: now }).where(and(eq(familyInvites.familyId, mine.familyId), isOpen(now)));
      await tx.delete(families).where(eq(families.id, mine.familyId));
    }
    await tx.insert(familyMembers).values({ userId: input.userId, familyId: invite.familyId, role: "grownup" });
    return { joined: invite.familyId };
  });
}

/**
 * Take a grown-up (not the owner) out of the family: their sessions end and
 * they get a family of their own again (id = their user id, empty). False
 * when they aren't a grown-up of this family.
 */
export async function removeMember(db: Db, familyId: string, userId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    // The user's row first, as acceptInvite takes it: a join and a removal
    // of one user never cross.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("no key update");
    const [m] = await tx
      .select({ role: familyMembers.role })
      .from(familyMembers)
      .where(and(eq(familyMembers.userId, userId), eq(familyMembers.familyId, familyId)))
      .for("update");
    if (!m || m.role !== "grownup") return false;
    await tx.delete(authSessions).where(eq(authSessions.userId, userId));
    await dropFamilyAgentHistory(tx as unknown as Db, userId, familyId);
    await tx.delete(familyMembers).where(eq(familyMembers.userId, userId));
    const [u] = await tx.select({ username: users.username }).from(users).where(eq(users.id, userId));
    // Their own family's id is free: a joiner's old family was deleted.
    await tx.insert(families).values({ id: userId, name: u?.username ?? "" }).onConflictDoNothing();
    await tx.insert(familyMembers).values({ userId, familyId: userId, role: "owner" });
    return true;
  });
}

/**
 * A grown-up leaving a family keeps no content-agent messages from runs that
 * read its learners' banks (agent_messages.bank_language_profile_id): those
 * hold the learners' phrases and transcripts. Messages with no bank stay.
 */
async function dropFamilyAgentHistory(tx: Db, userId: string, familyId: string): Promise<void> {
  const profiles = tx
    .select({ id: languageProfiles.id })
    .from(languageProfiles)
    .innerJoin(learners, eq(learners.id, languageProfiles.learnerId))
    .where(eq(learners.familyId, familyId));
  await tx.delete(agentMessages).where(and(eq(agentMessages.userId, userId), inArray(agentMessages.bankLanguageProfileId, profiles)));
}
