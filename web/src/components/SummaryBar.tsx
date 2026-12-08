import { useMemo } from "react";
import { Mochi } from "./Mascots";
import type { AssembleResult, ContentReply, PackInput } from "../types";
import { changedSlots, type Draft } from "../draft";
import { useCopyPrompt } from "../useCopyPrompt";
import { Button } from "./ui";
import { RANDOM_COPY_HINT, type Tab } from "./shared";

/* The sticky strip below the top bar, visible on every tab: where the pack
 * stands (scene, units, what's changed, length, warnings) and the one thing
 * you'll do most — copy the prompt — without switching to Go first. The
 * facts wrap (a long scene title takes a line of its own and ellipsizes at
 * the edge); Copy sits outside the wrap so it never drops below them. */
export default function SummaryBar({
  content,
  draft,
  pack,
  sceneTitle,
  poolSize = null,
  blocked = null,
  result,
  pending,
  onTab,
  onStart,
  live = false,
  onGo = false,
}: {
  content: ContentReply;
  draft: Draft;
  pack: PackInput;
  sceneTitle: string;
  /** A random scene's pool size (null when the scene isn't random). */
  poolSize?: number | null;
  /** Why the session can't start (an empty random pool), or null. */
  blocked?: string | null;
  result: AssembleResult | null;
  pending: boolean;
  onTab: (t: Tab) => void;
  /** Start the scene: the Go tab, with the session started (or, while one
   *  is going, just the Go tab). */
  onStart: () => void;
  /** A session is going on the Go tab. */
  live?: boolean;
  /** The Go tab is the one showing. */
  onGo?: boolean;
}) {
  const changedCount = useMemo(() => changedSlots(content, draft).size, [content, draft]);
  const warningsCount = result?.warnings.length ?? 0;
  const markdown = result?.markdown ?? "";
  const { status: copyStatus, copy, note, busy } = useCopyPrompt(content.mode, pack, markdown, poolSize != null);

  return (
    <div className="sticky top-12 z-20 flex items-center gap-3 border-b border-line bg-panel px-4 py-2 text-sm sm:pr-10">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
        <span className="max-w-full truncate font-medium text-fg sm:max-w-[40%]" data-testid="summary-scene">
          {sceneTitle || "No scene"}
          {poolSize != null && (
            <span className={`font-normal ${poolSize ? "text-fg-3" : "text-err"}`} data-testid="summary-pool">
              {" "}· {poolSize ? `${poolSize} in pool` : "empty pool"}
            </span>
          )}
        </span>
        <span className="text-fg-3">
          {pack.units.length} unit{pack.units.length === 1 ? "" : "s"}
        </span>
        {changedCount > 0 && <span className="hidden text-fg-3 sm:inline">{changedCount} changed from defaults</span>}
        <span className="text-fg-3 tabular-nums">
          {result ? `${result.stats.words.toLocaleString()} words` : "…"}
          {pending && " · updating"}
        </span>
        {note && (
          <span className="max-w-full truncate text-fg-3" role="status" data-testid="copy-note">
            {note}
          </span>
        )}
        {warningsCount > 0 && (
          <button type="button" className="text-warn hover:underline" onClick={() => onTab("go")}>
            {warningsCount} warning{warningsCount === 1 ? "" : "s"}
          </button>
        )}
      </div>
      {/* Starting the scene is the main action; copying the prompt for
          another voice app is the alternative, an icon. */}
      <button
        type="button"
        className="shrink-0 rounded-md px-2 py-1 text-base text-fg-3 hover:bg-raised hover:text-fg-2 disabled:opacity-40"
        onClick={copy}
        // A random scene has no scene in the preview: Copy has the server
        // draw one (an empty pool can't).
        disabled={!markdown || busy || (poolSize != null && (poolSize === 0 || !!blocked))}
        aria-label={copyStatus === "copied" ? "Prompt copied" : copyStatus === "failed" ? "Copy failed" : "Copy prompt"}
        title={poolSize != null ? RANDOM_COPY_HINT : "Copy the prompt, to paste into ChatGPT or Claude voice instead"}
      >
        {copyStatus === "copied" ? "✓" : copyStatus === "failed" ? "!" : "⧉"}
      </button>
      {/* One press starts it. While a scene is going the button leads back
          to it instead, and on the Go tab itself there is nothing to press. */}
      {live ? (
        !onGo && (
          <Button variant="primary" className="shrink-0" onClick={onStart} data-testid="summary-start">
            <Mochi size={20} /> <span className="sm:hidden">Back</span>
            <span className="max-sm:hidden">Back to the scene</span>
          </Button>
        )
      ) : (
        <Button variant="primary" className="shrink-0" onClick={onStart} disabled={!markdown || !!blocked} title={blocked ?? undefined} data-testid="summary-start">
          <Mochi size={20} /> <span className="sm:hidden">Start</span>
          <span className="max-sm:hidden">Start the scene</span>
        </Button>
      )}
    </div>
  );
}
