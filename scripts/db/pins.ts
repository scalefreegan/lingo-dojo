// The grown-up PIN's row, one per family (docs/DATA.md §Stickers and the
// grown-up PIN; the rules are web/server/pin.ts). The only code that reads
// or writes grownup_pins, through forFamily. The wrong-try count and the lock
// live in the row and change under a lock on it, so parallel guesses queue
// and a restart doesn't hand out five fresh tries.
//
// Erasable TypeScript only, like schema.ts: `node --test` imports it as is.

import { eq } from "drizzle-orm";
import { forFamily, type Db } from "./owned.ts";
import { grownupPins } from "./schema.ts";

/** Wrong tries in a row before the lock, and how long it lasts. */
export const PIN_MAX_TRIES = 5;
export const PIN_LOCK_MS = 60_000;

/** Whether this family has a PIN, and until when it is locked (null: not). */
export async function pinState(db: Db, familyId: string, now = new Date()): Promise<{ set: boolean; lockedUntil: Date | null }> {
  const [row] = await forFamily(db, familyId).list(grownupPins);
  if (!row) return { set: false, lockedUntil: null };
  return { set: true, lockedUntil: row.lockedUntil && row.lockedUntil > now ? row.lockedUntil : null };
}

/** Store a new PIN's hash (a first one or a change); the count and the lock
 *  start over. */
export async function storePin(db: Db, familyId: string, pinHash: string, now = new Date()): Promise<void> {
  await forFamily(db, familyId).upsert(grownupPins, { pinHash, fails: 0, lockedUntil: null, updatedAt: now }, { target: [], set: { pinHash, fails: 0, lockedUntil: null, updatedAt: now } });
}

export type PinCheck = { ok: true } | { ok: false; why: "unset" } | { ok: false; why: "wrong" } | { ok: false; why: "locked"; until: Date };

/**
 * Check a PIN someone sent against the family's, under a lock on its row:
 * `matches(hash)` decides (the scrypt compare, web/server/pin.ts). Right:
 * the count starts over. Wrong: one more; the PIN_MAX_TRIES-th locks it for
 * PIN_LOCK_MS and starts the count over. While locked nothing is compared.
 */
export async function checkPin(db: Db, familyId: string, matches: (hash: string) => Promise<boolean>, now = new Date()): Promise<PinCheck> {
  return db.transaction(async (tx) => {
    const mine = forFamily(tx, familyId);
    const [row] = await tx.select().from(grownupPins).where(mine.where(grownupPins)).for("update");
    if (!row) return { ok: false, why: "unset" } as const;
    if (row.lockedUntil && row.lockedUntil > now) return { ok: false, why: "locked", until: row.lockedUntil } as const;
    if (await matches(row.pinHash)) {
      if (row.fails || row.lockedUntil) await mine.update(grownupPins, { fails: 0, lockedUntil: null }, eq(grownupPins.familyId, familyId));
      return { ok: true } as const;
    }
    const fails = row.fails + 1;
    if (fails >= PIN_MAX_TRIES) {
      const until = new Date(now.getTime() + PIN_LOCK_MS);
      await mine.update(grownupPins, { fails: 0, lockedUntil: until }, eq(grownupPins.familyId, familyId));
      return { ok: false, why: "locked", until } as const;
    }
    await mine.update(grownupPins, { fails }, eq(grownupPins.familyId, familyId));
    return { ok: false, why: "wrong" } as const;
  });
}
