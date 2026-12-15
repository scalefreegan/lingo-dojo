import { AsyncLocalStorage } from "node:async_hooks";
import { onClaudeRun } from "../../scripts/claude.mjs";
import { recordUsage, type UsageCall } from "../../scripts/db/usage.ts";
import { rawDb } from "./db.ts";

/* Paid work, counted (ld-yep, docs/DATA.md §Usage). Every request that wrap()
 * lets through runs in a usage scope naming its family, grown-up and active
 * learner; work it starts, background work included (a recap, a picture
 * run, fill-the-gap sentences), runs in that scope too, since Node carries
 * an AsyncLocalStorage store into the promises and timers made under it.
 * Install-wide work (shared pictures, pool words) runs `asShared`, outside
 * any family. Each paid call adds one row through `noteUsage`; a failure to
 * write it is a log line, never the call's.
 *
 * What is counted is what the provider bills by: a Claude run's tokens and
 * the CLI's estimated cost (API prices: an estimate, the app runs on a
 * subscription), speech characters, transcription and scoring seconds,
 * images. Never the text, audio or prompt. */

export type UsageScope = { familyId: string | null; userId: string | null; learnerId: string | null };
const SHARED: UsageScope = { familyId: null, userId: null, learnerId: null };

const scope = new AsyncLocalStorage<UsageScope>();

/** Run `fn` charged to this family, grown-up and learner (wrap() does this
 *  for every signed-in request). */
export function inUsageScope<T>(s: UsageScope, fn: () => T): T {
  return scope.run(s, fn);
}

/** Run install-wide work outside any family: it shows as shared. */
export function asShared<T>(fn: () => T): T {
  return scope.run(SHARED, fn);
}

/** The scope in force now (shared when none: a timer started at boot). */
export function currentScope(): UsageScope {
  return scope.getStore() ?? SHARED;
}

/** Tests: every row written, in order, when set. */
let watch: ((row: UsageCall & UsageScope) => void) | null = null;
export function watchUsage(fn: ((row: UsageCall & UsageScope) => void) | null): void {
  watch = fn;
}

const unrecorded = (e: unknown) => console.warn("[lingo-dojo] usage: not recorded:", String((e as Error)?.message ?? e).slice(0, 200));
/** Rows on their way to the database. */
const writing = new Set<Promise<void>>();

/** One paid call, charged to `who` (by default the scope in force now).
 *  Never throws, never waits the caller: it is called after the provider
 *  answered, so a database that can't be reached (no DATABASE_URL in a
 *  worktree, say) must not fail a call that was already paid for. */
export function noteUsage(call: UsageCall, who: UsageScope = currentScope()): void {
  const row = { ...who, ...call };
  watch?.(row);
  let write: Promise<void>;
  try {
    write = recordUsage(rawDb(), row);
  } catch (e) {
    unrecorded(e);
    return;
  }
  const done: Promise<void> = write.catch(unrecorded).finally(() => writing.delete(done));
  writing.add(done);
}

/** Every row noted so far is written (or logged as not). For a command that
 *  exits when its work is done (npm run pictures:stock); the server never
 *  waits on this. */
export async function usageSettled(): Promise<void> {
  await Promise.all([...writing]);
}

// Claude runs (scripts/claude.mjs startClaude): the scope is taken when the
// run starts, so a reply that lands later is charged to who asked.
onClaudeRun((kind: string, model: string) => {
  const who = currentScope();
  return (r: { usage: Record<string, unknown> | null; costUsd: number | null }) => {
    const u = r.usage ?? {};
    const n = (k: string) => (typeof u[k] === "number" ? (u[k] as number) : 0);
    noteUsage(
      {
        provider: "claude",
        kind,
        model,
        inputTokens: n("input_tokens"),
        outputTokens: n("output_tokens"),
        cacheTokens: n("cache_read_input_tokens") + n("cache_creation_input_tokens"),
        costUsd: r.costUsd ?? 0,
      },
      who,
    );
  };
});

/** Seconds of a WAV recording, from its header (the browser sends 16-bit
 *  PCM WAV); null for anything else. */
export function wavSeconds(audio: Uint8Array): number | null {
  if (audio.length < 44) return null;
  const v = new DataView(audio.buffer, audio.byteOffset, audio.byteLength);
  const tag = (o: number) => String.fromCharCode(audio[o], audio[o + 1], audio[o + 2], audio[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let byteRate = 0;
  for (let o = 12; o + 8 <= audio.length; ) {
    const id = tag(o);
    const size = v.getUint32(o + 4, true);
    if (id === "fmt " && o + 16 <= audio.length) byteRate = v.getUint32(o + 16, true);
    if (id === "data") return byteRate ? Math.min(size, audio.length - o - 8) / byteRate : null;
    o += 8 + size + (size % 2);
  }
  return null;
}
