import { useEffect, useRef, useState } from "react";
import FeedbackForm from "./FeedbackForm";
import type { LanguageInfo, Mode } from "../types";

/* The top bar's bug (ld-feedback-bar): every grown-up's way to send a note,
 * one press from any page (never shown with a kids learner on; the server
 * refuses one too). The form opens in a panel under the bar, a sheet on a
 * phone, like the account menu's; an unsent draft is kept in the tab
 * (FeedbackForm), so closing the panel loses nothing. */
export default function FeedbackButton({ page, mode, language, newAccount }: { page: string; mode: Mode; language: LanguageInfo; newAccount: boolean }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    // From sm up: a 320px phone's bar has no room for it beside the tabs and
    // the bubble; there the account sheet offers Send feedback.
    <div className="relative hidden h-full items-center sm:flex">
      <button
        ref={button}
        type="button"
        aria-label="Send feedback or report a problem"
        title="Send feedback or report a problem"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${open ? "bg-panel text-accent" : "text-fg-3 hover:text-fg"}`}
        data-testid="bar-feedback"
      >
        <BugIcon />
      </button>
      {open && (
        <>
          <button type="button" aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-40 cursor-default max-sm:bg-black/40" onClick={close} />
          <div
            role="dialog"
            aria-label="Send feedback"
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col gap-3 overflow-y-auto rounded-t-xl border border-line bg-panel p-4 shadow-lg sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:bottom-auto sm:mt-1 sm:max-h-[calc(100vh-4rem)] sm:w-[22rem] sm:rounded-xl sm:shadow-md"
            data-testid="feedback-panel"
          >
            <h2 className="font-[family-name:var(--font-display)] text-base font-semibold text-fg">Send feedback</h2>
            <FeedbackForm page={page} mode={mode} language={language} newAccount={newAccount} onDone={close} />
          </div>
        </>
      )}
    </div>
  );
}

/** A plain line bug, drawn inline like the app's other icons. */
function BugIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="7" y="8" width="10" height="13" rx="5" />
      <path d="M9 8a3 3 0 0 1 6 0" />
      <path d="M12 12v9" />
      <path d="M3 13h4M17 13h4M4 7l3 2.5M20 7l-3 2.5M4 20l3-2.5M20 20l-3-2.5" />
    </svg>
  );
}
