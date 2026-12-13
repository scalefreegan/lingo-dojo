// Notes grown-ups send from the app (ld-4zj, docs/DATA.md §Feedback). The
// only writes are the sender's insert and an admin's done mark.
//
// Erasable TypeScript only: the tests import it as is.

import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "./owned.ts";
import { feedback, users } from "./schema.ts";

/** Notes one user may send in any 24 hours. */
export const FEEDBACK_DAILY = 10;
export const FEEDBACK_MAX = 2000;

export class FeedbackLimitError extends Error {
  constructor() {
    super(`That's ${FEEDBACK_DAILY} notes today: thank you! Send more tomorrow.`);
    this.name = "FeedbackLimitError";
  }
}

/** Store a note (text already checked). Counted under the user's row lock,
 *  so two at once can't pass the day's cap. */
export async function addFeedback(
  db: Db,
  f: { userId: string; username: string; text: string; page: string; context: Record<string, unknown> | null },
  now = new Date(),
): Promise<string> {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, f.userId)).for("no key update");
    const since = new Date(now.getTime() - 24 * 3600_000);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(feedback).where(and(eq(feedback.userId, f.userId), gt(feedback.createdAt, since)));
    if (n >= FEEDBACK_DAILY) throw new FeedbackLimitError();
    const [row] = await tx.insert(feedback).values(f).returning({ id: feedback.id });
    return row.id;
  });
}

/** Every note, newest first; open ones only unless `all`. */
export async function listFeedback(db: Db, { all = false, limit = 200 } = {}) {
  return db
    .select({ id: feedback.id, username: feedback.username, text: feedback.text, page: feedback.page, context: feedback.context, createdAt: feedback.createdAt, doneAt: feedback.doneAt })
    .from(feedback)
    .where(all ? undefined : isNull(feedback.doneAt))
    .orderBy(desc(feedback.createdAt))
    .limit(limit);
}

/** Mark a note done (or open again). False when there is no such note. */
export async function markFeedback(db: Db, id: string, done: boolean, now = new Date()): Promise<boolean> {
  const rows = await db.update(feedback).set({ doneAt: done ? now : null }).where(eq(feedback.id, id)).returning({ id: feedback.id });
  return rows.length > 0;
}
