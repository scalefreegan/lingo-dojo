/* UI-only types shared between App and the tabs — not wire shapes (see
 * ../types.ts's own comment not to declare those twice), just the small
 * contracts between App's pack actions/status and the tabs that use them. */
import type { Pack } from "../types";

export type Tab =
  // Where a page load lands: the welcome screen (ld-h47.3).
  | "home"
  // The live session (and the pack's notes, save and export) on a page of
  // its own. The scene picker and Customize are Home's panels, not tabs
  // (ld-8fh): HomePanel.
  | "go" | "library" | "practice" | "pictures" | "readings" | "feedback" | "usage" | "progress"
  // A kids learner's sticker book (ld-j09.2).
  | "stickers";

/** Which of Home's panels is open under its cards: the scene picker,
 *  Customize, or neither. One at a time. */
export type HomePanel = "scene" | "customize" | null;

/** The Go tab's session as the page's buttons need it: not begun (or
 *  closed), going, or over with its recap showing. */
export type SceneStatus = "idle" | "live" | "ended";

/** What Copy does for a random scene: the preview has no scene, so the
 *  server draws one for the copied prompt (ld-mdz). */
export const RANDOM_COPY_HINT = "Copy draws a scene for this prompt (not the one Start will draw) and says which";

export type SaveOutcome = { ok: true; id: string } | { ok: false; conflict: string } | { ok: false; error: string };

/** The one-line outcome of the last pack action, shown on the Go tab. */
export type PackStatus = { tone: "ok" | "err"; text: string };

/** Each resolves to whether it succeeded, so an inline form (rename) knows
 *  whether to close. */
export interface PackActions {
  onLoad: (p: Pack) => void;
  onClone: (p: Pack) => void;
  onMove: (id: string, folder: string) => Promise<boolean>;
  onRename: (id: string, title: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  onCreateFolder: (name: string) => Promise<boolean>;
  onDeleteFolder: (name: string) => Promise<boolean>;
}

/** Whether a session in `session`'s target language (after the pack's
 *  overrides) is in the active language profile's (`profile`): only then
 *  does ☆ Star in its transcript belong in this language's phrase bank (a
 *  pack can move the target language). A blank side can't disagree. The
 *  server makes the same check, by ISO language, for what a turn captures
 *  (scripts/phrases.mjs sameLanguage). */
export function inBankLanguage(profile: unknown, session: unknown): boolean {
  const p = String(profile ?? "").trim().toLowerCase();
  const s = String(session ?? "").trim().toLowerCase();
  return !p || !s || p === s;
}
