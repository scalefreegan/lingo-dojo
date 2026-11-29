import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { ID_RE, MODES, REPO_ROOT, contentRoot, isMode, loadContent, modeRoot, parseFrontmatter, safeJoin } from "../../scripts/content.mjs";
import type { ContentFileKind, ContentFileReply, ContentFileSave, ContentFileSaved, ErrorReply, Mode, Problem } from "../shared/wire.ts";
import type { Ctx } from "./auth.ts";
import { commitEdit } from "./commit.ts";
import { claimContent, contentWriter, releaseContent } from "./contentLock.ts";
import { HttpError, methodNotAllowed, readJsonBody, sendJson, subPath } from "./sse.ts";

// The library editor (ld-6ai): an admin opens one unit or scenario file,
// edits its whole text (frontmatter and body) and saves; the file is
// rewritten and committed like the content agent's changes, so every save is
// one `git revert` away.
//
//   GET /api/content-files/:mode/:kind/:id   → {mode, kind, id, path, text, version}
//   PUT /api/content-files/:mode/:kind/:id   {text, version} → {path, version, commit}
//
// :mode is adult|kids (an admin edits either library, as GET /api/content
// browses either), :kind unit|scenario, :id the file's stem. Admins only
// (api.ts): the library is everyone's.
//
// The path is built here from those three alone (ID_RE, safeJoin) under
// the mode's root, and the file's real path must be exactly
// <root>/<units|scenarios>/<id>.md: no client path, no symlink out, no
// adult save landing in kids/ or the other way round. Existing files only:
// no create, delete or rename (the id in the text must stay the file's).
//
// A save is refused, with nothing written, when:
//   - the file changed since it was read (`version`, a hash of the text):
//     409 stale_version, whoever changed it (the agent, a hand edit);
//   - the agent is at work (contentLock.ts, the lock its turns hold): 409
//     content_busy. The agent likewise refuses a turn while a save holds it;
//   - the loader, run over the whole library with this file's new text in
//     place, can't load the file or reports a problem it didn't before
//     (this file's or one it causes elsewhere, a `conflicts:` target gone):
//     422 invalid_content with the loader's messages. A problem the library
//     already had is not this save's; a broken file can be saved fixed.
// The write is a temp file and a rename, so a reader never sees half a file.

const KINDS: Record<ContentFileKind, string> = { unit: "units", scenario: "scenarios" };
/** A unit is a few KB; far above any real one, far below the body cap. */
const MAX_TEXT = 200_000;

const STALE = "this file changed since you opened it (the content agent or someone else saved it); reload it and make your edit again";
const BUSY = "the content agent is working on a message; save again when it finishes";

const versionOf = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

interface Target {
  mode: Mode;
  kind: ContentFileKind;
  id: string;
  abs: string;
  /** Relative to the content root, with forward slashes: the reply's path
   *  and the commit subject. */
  rel: string;
}

/** The file a request names, or the 400/404 saying why not. */
function target(req: IncomingMessage): Target {
  const parts = subPath(req).split("/");
  if (parts.length !== 3) throw new HttpError(404, "no such route (use /api/content-files/<adult|kids>/<unit|scenario>/<id>)");
  const [mode, kind, id] = parts;
  if (!isMode(mode)) throw new HttpError(400, `unknown mode ${JSON.stringify(mode)} (one of ${MODES.join(", ")})`);
  if (!(kind in KINDS)) throw new HttpError(400, `unknown kind ${JSON.stringify(kind)} (unit or scenario)`);
  if (!ID_RE.test(id)) throw new HttpError(400, `invalid id ${JSON.stringify(id)}: use lowercase letters, digits and hyphens`);
  const root = modeRoot(mode);
  const dir = path.join(root, KINDS[kind as ContentFileKind]);
  const abs = safeJoin(dir, id, ".md");
  const missing = () => new HttpError(404, `no ${kind} ${JSON.stringify(id)} in the ${mode} library`);
  let real: string;
  try {
    if (!fs.lstatSync(abs).isFile()) throw missing();
    real = fs.realpathSync(abs);
    // Resolved on both sides, so a symlinked root (macOS /tmp) still
    // matches, while a symlinked units/ or kids/ pointing elsewhere doesn't.
    if (path.relative(fs.realpathSync(root), real) !== path.join(KINDS[kind as ContentFileKind], `${id}.md`)) throw missing();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw missing();
  }
  const rel = path.relative(contentRoot(), abs).split(path.sep).join("/");
  return { mode, kind: kind as ContentFileKind, id, abs, rel };
}

const problemKey = (p: Problem) => `${p.level}\u0000${p.file}\u0000${p.message}`;

/**
 * The loader's verdict on `text` as the file's new content: [] when it may
 * be written. Every problem the library would have that it hasn't now
 * (counted, so a second copy of an old message is new), plus any error on
 * this file even if it had it before (it would still not load).
 */
export function checkText(t: Pick<Target, "mode" | "kind" | "id" | "abs">, text: string): Problem[] {
  const parsed = parseFrontmatter(text);
  // As the loader names files: from the repo when inside it, else absolute.
  const fromRepo = path.relative(REPO_ROOT, t.abs);
  const file = fromRepo.startsWith("..") || path.isAbsolute(fromRepo) ? t.abs : fromRepo;
  if ("error" in parsed) return [{ file, level: "error", message: parsed.error }];
  if (parsed.data.id !== t.id) {
    return [{ file, level: "error", message: `id must stay "${t.id}" (the file's name); the editor doesn't rename` }];
  }
  const root = modeRoot(t.mode);
  const before = loadContent(root).problems;
  const after = loadContent(root, { replace: { abs: t.abs, text } });
  const seen = new Map<string, number>();
  for (const p of before) seen.set(problemKey(p), (seen.get(problemKey(p)) ?? 0) + 1);
  const ownPath = (p: Problem) => path.resolve(REPO_ROOT, p.file) === t.abs;
  const out: Problem[] = [];
  for (const p of after.problems) {
    const n = seen.get(problemKey(p)) ?? 0;
    if (n > 0) {
      seen.set(problemKey(p), n - 1);
      if (!(p.level === "error" && ownPath(p))) continue;
    }
    out.push(p);
  }
  // Belt and braces: whatever the messages say, the entry must load.
  const loaded = t.kind === "unit" ? after.units.some((u) => u.id === t.id) : after.scenarios.some((s) => s.id === t.id);
  if (!loaded && !out.length) out.push({ file, level: "error", message: `the ${t.kind} does not load` });
  return out;
}

/** Temp file beside it (a dot name: the loader skips it), then a rename. */
function writeAtomic(abs: string, text: string): void {
  const tmp = path.join(path.dirname(abs), `.${path.basename(abs)}.${process.pid}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmp, text, { flag: "wx", mode: fs.statSync(abs).mode & 0o777 });
    fs.renameSync(tmp, abs);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

async function save(req: IncomingMessage, res: ServerResponse, t: Target): Promise<void> {
  const body = await readJsonBody<Partial<ContentFileSave>>(req);
  if (typeof body?.text !== "string") throw new HttpError(400, "text is required");
  if (typeof body.version !== "string" || !body.version) throw new HttpError(400, "version is required (from the GET this edit started from)");
  if (body.text.length > MAX_TEXT) throw new HttpError(413, "text too long");
  const text = body.text;
  // After the one await: the claim and its check are synchronous.
  if (!claimContent("editor")) {
    throw new HttpError(409, contentWriter() === "agent" ? BUSY : "another save is in progress; save again in a moment", "content_busy");
  }
  try {
    if (versionOf(fs.readFileSync(t.abs, "utf8")) !== body.version) throw new HttpError(409, STALE, "stale_version");
    const problems = checkText(t, text);
    if (problems.length) {
      return sendJson(res, 422, {
        error: "the loader refused this text; nothing was saved",
        code: "invalid_content",
        problems,
      } satisfies ErrorReply);
    }
    // The loader runs over the whole library above, which takes a moment: a
    // hand edit saved meanwhile would be overwritten, so look once more.
    if (versionOf(fs.readFileSync(t.abs, "utf8")) !== body.version) throw new HttpError(409, STALE, "stale_version");
    writeAtomic(t.abs, text);
    const commit = await commitEdit(t.rel, t.abs);
    if ("error" in commit) console.error(`[lingo-dojo] editor: commit failed: ${commit.error}`);
    sendJson(res, 200, { path: t.rel, version: versionOf(text), commit } satisfies ContentFileSaved);
  } finally {
    releaseContent("editor");
  }
}

export async function handleContentFiles(req: IncomingMessage, res: ServerResponse, _ctx: Ctx): Promise<void> {
  const t = target(req);
  if (req.method === "GET") {
    const text = fs.readFileSync(t.abs, "utf8");
    return sendJson(res, 200, { mode: t.mode, kind: t.kind, id: t.id, path: t.rel, text, version: versionOf(text) } satisfies ContentFileReply);
  }
  if (req.method === "PUT") return save(req, res, t);
  methodNotAllowed(res, "GET, PUT");
}
