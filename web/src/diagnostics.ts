/* What the app was doing, for a feedback note (ld-4zj): the last few errors
 * in the page and failed server calls, kept in memory only (never stored by
 * themselves), and a snapshot built when the form opens, shown to the sender
 * before it goes. Only shapes: no scene text, phrases, recordings, query
 * strings (a URL's ?text= may hold a phrase) or invite tokens. */

const KEEP = 10;
const errors: { at: string; message: string }[] = [];
const calls: { at: string; method: string; path: string; status: number | "network" }[] = [];

// By code point, never half an emoji (Postgres refuses a lone surrogate);
// NULs dropped (it refuses those too).
const clip = (s: string, n = 300) => {
  const chars = Array.from(s.replaceAll("\0", ""));
  return chars.length > n ? `${chars.slice(0, n).join("")}…` : chars.join("");
};
const push = <T>(list: T[], item: T) => {
  list.push(item);
  if (list.length > KEEP) list.shift();
};

/** The feedback form's unsent draft (FeedbackForm), this tab's. */
export const FEEDBACK_DRAFT_KEY = "ld-feedback-draft";

/** Sign-out: the errors, failed calls and unsent note were that grown-up's. */
export function forgetDiagnostics(): void {
  errors.length = 0;
  calls.length = 0;
  try {
    sessionStorage.removeItem(FEEDBACK_DRAFT_KEY);
  } catch {
    /* storage blocked: nothing kept */
  }
}

const OWNER_KEY = "ld-feedback-owner";

/**
 * The page shows `userId`'s session (null: none). A draft or errors kept for
 * anyone else, this tab's last grown-up even across a reload, are forgotten;
 * the owner is remembered with the draft.
 */
export function keepDiagnosticsFor(userId: string | null): void {
  let owner: string | null = null;
  try {
    owner = sessionStorage.getItem(OWNER_KEY);
  } catch {
    /* storage blocked: no draft is kept either */
  }
  if (owner !== (userId ?? "")) {
    if (owner !== null) forgetDiagnostics();
    try {
      sessionStorage.setItem(OWNER_KEY, userId ?? "");
    } catch {
      /* storage blocked */
    }
  }
}

let installed = false;
/** Listen for the page's uncaught errors, once. */
export function installDiagnostics(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (e) => push(errors, { at: new Date().toISOString(), message: clip(String(e.message || e.error || "error")) }));
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason as { message?: unknown } | undefined;
    push(errors, { at: new Date().toISOString(), message: clip(String(r?.message ?? r ?? "rejection")) });
  });
}

/** A server call that failed (api.ts send): its method, path without the
 *  query, and status, or "network" when it never answered. */
export function noteFailedCall(method: string, url: string, status: number | "network"): void {
  const path = url.split("?")[0].replace(/\/join\/[^/]+/, "/join/…");
  push(calls, { at: new Date().toISOString(), method: (method || "GET").toUpperCase(), path: clip(path, 120), status });
}

export interface Snapshot {
  page: string;
  mode?: string;
  language?: { target: string; locale: string; level: string };
  sceneGoing?: boolean;
  newAccount?: boolean;
  browser: { userAgent: string; language: string; viewport: string; screen: string; online: boolean; standalone: boolean };
  path: string;
  errors: typeof errors;
  failedCalls: typeof calls;
}

/** The app's state now, as the form shows it. */
export function snapshot(app: Omit<Snapshot, "browser" | "path" | "errors" | "failedCalls">): Snapshot {
  return {
    ...app,
    browser: {
      userAgent: navigator.userAgent,
      language: navigator.language,
      viewport: `${window.innerWidth}×${window.innerHeight}`,
      screen: `${screen.width}×${screen.height} @${window.devicePixelRatio}x`,
      online: navigator.onLine,
      standalone: window.matchMedia?.("(display-mode: standalone)").matches ?? false,
    },
    // Path only: the hash may have held an invite token; the query a phrase.
    path: window.location.pathname,
    errors: [...errors],
    failedCalls: [...calls],
  };
}
