// Send feedback (ld-4zj, docs/DATA.md §Feedback): a grown-up's note, stored
// for an admin to read on the menu's Feedback page. Nothing leaves the
// machine (no email, no issue tracker: the repo is public).
//
//   POST /api/feedback                      {text, page}: a note (any signed-in grown-up)
//   GET  /api/feedback/admin?all=1          the notes, newest first (admin)
//   POST /api/feedback/admin/<id>/done      {done}: mark done or open again (admin)

import { execFileSync } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { FEEDBACK_MAIL_DAILY, FEEDBACK_MAX, FeedbackLimitError, addFeedback, feedbackLastDay, listFeedback, markFeedback } from "../../scripts/db/feedback.ts";
import { isUuid } from "../../scripts/db/accounts.ts";
import type { FeedbackListReply, FeedbackRequest } from "../shared/wire.ts";
import type { Ctx } from "./auth.ts";
import { rawDb } from "./db.ts";
import { mailFeedback } from "./feedbackMail.ts";
import { HttpError, methodNotAllowed, readJsonBody, sendJson, subPath } from "./sse.ts";

/** Text Postgres stores: no NUL, no lone surrogate (both refused). */
function storable(s: string): string {
  // A lone half of a surrogate pair becomes U+FFFD (String#toWellFormed,
  // spelled out: the server's TypeScript lib predates it).
  return s.replaceAll("\0", "").replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD");
}
/** The same for every string in a JSON value, keys included. */
function storableJson(v: unknown): unknown {
  if (typeof v === "string") return storable(v);
  if (Array.isArray(v)) return v.map(storableJson);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [storable(k), storableJson(x)]));
  return v;
}

/** Postgres's codes for text or JSON it won't store. */
const UNSTORABLE = new Set(["22P02", "22P05", "22021"]);
const pgCode = (e: unknown): string => {
  const x = e as { code?: unknown; cause?: { code?: unknown } } | null;
  return String(x?.code ?? x?.cause?.code ?? "");
};

/** The largest snapshot kept, as JSON. */
const CONTEXT_MAX = 12 << 10;

let commit: string | undefined;
/** The checkout's commit, read once (git), "" when it can't be. */
function serverCommit(): string {
  if (commit === undefined) {
    try {
      commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      commit = "";
    }
  }
  return commit;
}

/** /api/feedback (auth "user"). */
export async function handleFeedback(req: IncomingMessage, res: ServerResponse, ctx: Ctx): Promise<void> {
  if (subPath(req)) return sendJson(res, 404, { error: "no such route" });
  if (req.method !== "POST") return methodNotAllowed(res, "POST");
  // A kids learner on the screen: a child's note isn't a grown-up's (the
  // page doesn't offer it then either).
  if (ctx.learner?.mode === "kids") throw new HttpError(403, "Switch to a grown-up's learner to send feedback.");
  const body = (await readJsonBody<unknown>(req, 32 << 10)) as Partial<FeedbackRequest> | null;
  const text = typeof body?.text === "string" ? storable(body.text).trim() : "";
  if (!text) throw new HttpError(400, "Write something first.");
  if (text.length > FEEDBACK_MAX) throw new HttpError(400, `At most ${FEEDBACK_MAX} characters, please.`);
  const page = typeof body?.page === "string" ? body.page.slice(0, 40).replace(/[^a-z0-9-]/gi, "") : "";
  // The page's snapshot, if the sender left it attached: an object, at most
  // CONTEXT_MAX as JSON (else dropped, never refused), with the server's own
  // version added (the page can't know which code answered it).
  const sent = body?.context;
  const context =
    sent && typeof sent === "object" && !Array.isArray(sent) && JSON.stringify(sent).length <= CONTEXT_MAX
      ? { ...(storableJson(sent) as Record<string, unknown>), server: { commit: serverCommit(), node: process.version, at: new Date().toISOString() } }
      : null;
  const note = { userId: ctx.user.id, username: ctx.user.username, text, page, context };
  let kept = context;
  try {
    try {
      await addFeedback(rawDb(), note);
    } catch (e) {
      // Only Postgres refusing the snapshot's text (bad JSON or encoding)
      // sends the note without it; any other failure is the request's.
      if (!context || !UNSTORABLE.has(pgCode(e))) throw e;
      console.warn("[lingo-dojo] feedback: state not storable, kept the note without it:", pgCode(e));
      await addFeedback(rawDb(), { ...note, context: null });
      kept = null;
    }
  } catch (e) {
    if (e instanceof FeedbackLimitError) throw new HttpError(429, e.message);
    throw e;
  }
  sendJson(res, 201, { sent: true });
  // Stored: now the owner's email, if set up (never waited, never a
  // failure), while the install's day is under FEEDBACK_MAIL_DAILY (this
  // note counted; two at once may both pass at the edge, a note or so over).
  void feedbackLastDay(rawDb())
    .then((n) => {
      if (n <= FEEDBACK_MAIL_DAILY) return mailFeedback({ username: ctx.user.username, page, text, context: kept, at: new Date() });
      if (n === FEEDBACK_MAIL_DAILY + 1) console.warn(`[lingo-dojo] feedback: over ${FEEDBACK_MAIL_DAILY} notes in a day, no more emails until it falls; all are on the Feedback page.`);
    })
    .catch((e: unknown) => console.warn("[lingo-dojo] feedback: email skipped:", String((e as Error)?.message ?? e).slice(0, 200)));
}

/** /api/feedback/admin (auth "admin"). */
export async function handleFeedbackAdmin(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const [id, what, ...rest] = subPath(req).split("/");
  if (!id) {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    const all = new URL(req.url ?? "/", "http://localhost").searchParams.get("all") === "1";
    const rows = await listFeedback(rawDb(), { all });
    return sendJson(res, 200, {
      notes: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), doneAt: r.doneAt ? r.doneAt.toISOString() : null })),
    } satisfies FeedbackListReply);
  }
  if (what !== "done" || rest.length) return sendJson(res, 404, { error: "no such route" });
  if (req.method !== "POST") return methodNotAllowed(res, "POST");
  const done = ((await readJsonBody<unknown>(req, 1024)) as { done?: unknown } | null)?.done !== false;
  if (!isUuid(id) || !(await markFeedback(rawDb(), id, done))) throw new HttpError(404, "no such note");
  sendJson(res, 200, { done });
}
