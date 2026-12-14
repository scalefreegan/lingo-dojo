import fs from "node:fs";
import { normalizeUsername } from "../../scripts/auth.mjs";
import { envFile, parseEnv } from "../../scripts/voice.mjs";

/* The install's owner (ld-yep): the one account that sees the usage
 * dashboard, named by LINGO_USAGE_OWNER (the shell's, else .env.local's) and
 * an admin too. Not "any admin": another admin made later doesn't see it.
 * Unset: nobody does. Read at most every 30 seconds (a page asks per
 * request), so an edit to .env.local needs no restart. */

const FRESH_MS = 30_000;
let cached: { at: number; name: string | null } | null = null;
let forced: string | null | undefined;

/** Tests: this owner (null: none); undefined goes back to the environment. */
export function configureOwner(name: string | null | undefined): void {
  forced = name == null ? name : normalizeUsername(name) || null;
  cached = null;
}

export function usageOwnerName(): string | null {
  if (forced !== undefined) return forced;
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.name;
  let v = process.env.LINGO_USAGE_OWNER;
  if (v === undefined) {
    try {
      v = parseEnv(fs.readFileSync(envFile(), "utf8")).LINGO_USAGE_OWNER;
    } catch {
      v = undefined;
    }
  }
  // As accounts store usernames (trimmed, lowercased), so LINGO_USAGE_OWNER=Aaron
  // names the account aaron instead of silently naming nobody.
  const name = normalizeUsername(v ?? "") || null;
  cached = { at: Date.now(), name };
  return name;
}

/** This user is the owner: an admin named by LINGO_USAGE_OWNER. */
export function isUsageOwner(user: { username: string; isAdmin: boolean }): boolean {
  const owner = usageOwnerName();
  return !!owner && user.isAdmin && user.username === owner;
}
