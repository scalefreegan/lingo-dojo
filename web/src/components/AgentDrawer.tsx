import { useEffect, useRef } from "react";
import type { Mode } from "../types";
import ChatPanel from "./ChatPanel";
import { Button } from "./ui";

/* The embedded agent chat, docked to the right edge: a side panel on a
 * desktop, the whole screen on a phone (max-w-md is wider than the phone).
 * It sits above the sticky top bar (z-40 > the bar's z-30), otherwise the
 * bar covers this header and its close button. The drawer is hidden rather
 * than unmounted when closed, so a run in progress (and the transcript the
 * panel holds) survives toggling it. `onContentChanged` is App's
 * reloadContent — the same function the header's "Reload content" button
 * calls — so a unit the agent just added appears in its slot at once. The
 * agent is told which library (`mode`) the user is looking at. It is
 * opened from the account menu's Library tools (Content agent); the tab
 * that used to sit on the page's right edge, over whatever was there, is
 * gone. */
export default function AgentDrawer({ mode, open, onClose, onContentChanged }: { mode: Mode; open: boolean; onClose: () => void; onContentChanged: () => Promise<void> | void }) {
  const tree = mode === "kids" ? "content/kids/" : "content/";
  const asideRef = useRef<HTMLElement>(null);
  // Opened from the account menu, whose button is gone once it closes: take
  // focus into the chat box, else keyboard users start at the page's top.
  useEffect(() => {
    if (open) (asideRef.current?.querySelector<HTMLElement>("textarea") ?? asideRef.current)?.focus();
  }, [open]);
  return (
    <>
      <aside
        ref={asideRef}
        tabIndex={-1}
        id="agent-drawer"
        aria-label="Agent"
        hidden={!open}
        className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-line bg-panel shadow-xl"
      >
        <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-4">
          <h2 className="font-medium text-fg">Agent</h2>
          <span className="min-w-0 flex-1 truncate text-sm text-fg-3 sm:text-xs">edits {tree} · every change is a commit</span>
          <Button variant="ghost" aria-label="Close agent panel" className="min-w-10 shrink-0 justify-center px-2 text-lg leading-none" onClick={onClose}>
            ×
          </Button>
        </header>
        <ChatPanel mode={mode} onContentChanged={onContentChanged} />
      </aside>
    </>
  );
}
