// One writer of the library at a time, install-wide: the content agent's
// turn (chat.ts) and an editor save (editor.ts) both write under content/
// and then commit it, so two at once would race each other's files and
// commits. One holder for every admin, not one per user, for the same
// reason: there is one content/. Claimed and released synchronously (no
// await between the check and the set), so two requests can't both pass.

export type ContentWriter = "agent" | "editor";

let holder: ContentWriter | null = null;

/** Who holds the library right now, if anyone. */
export function contentWriter(): ContentWriter | null {
  return holder;
}

/** Take the library for `who`; false (nothing changed) when it is held. */
export function claimContent(who: ContentWriter): boolean {
  if (holder) return false;
  holder = who;
  return true;
}

/** Give it back; only its holder's release counts. */
export function releaseContent(who: ContentWriter): void {
  if (holder === who) holder = null;
}
