import { useCallback, useEffect, useState } from "react";
import { ApiError, listFeedbackNotes, markFeedbackNote } from "../api";
import type { FeedbackNote } from "../types";
import { Button, Card } from "./ui";

/* The menu's Feedback page (ld-4zj), admins only: grown-ups' notes, newest
 * first, each with the app state its sender attached; mark one done. */
export default function FeedbackView() {
  const [notes, setNotes] = useState<FeedbackNote[] | null>(null);
  const [all, setAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      listFeedbackNotes(all).then(
        (r) => setNotes(r.notes),
        (e: unknown) => setError(e instanceof ApiError ? e.message : String(e)),
      ),
    [all],
  );
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3" data-testid="feedback-view">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-xl font-semibold text-fg">Feedback</h1>
        <label className="flex items-center gap-2 text-sm text-fg-2">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          Show done ones too
        </label>
      </div>
      {error && <p className="text-sm text-err">{error}</p>}
      {notes && notes.length === 0 && <p className="text-sm text-fg-3">No notes{all ? "" : " waiting"}.</p>}
      {notes?.map((n) => (
        <Card key={n.id} className="flex flex-col gap-2" data-testid="feedback-note">
          <div className="flex items-baseline justify-between gap-3 text-sm text-fg-3">
            <span>
              <span className="font-medium text-fg">{n.username}</span>
              {n.page ? ` · ${n.page}` : ""} · {new Date(n.createdAt).toLocaleString()}
              {n.doneAt ? " · done" : ""}
            </span>
            <Button
              className="shrink-0 text-xs"
              onClick={() =>
                void markFeedbackNote(n.id, !n.doneAt).then(
                  () => load(),
                  (e: unknown) => setError(e instanceof ApiError ? e.message : String(e)),
                )
              }
            >
              {n.doneAt ? "Open again" : "Done"}
            </Button>
          </div>
          <p className="text-sm whitespace-pre-wrap text-fg">{n.text}</p>
          {n.context ? (
            <details className="text-sm text-fg-3">
              <summary className="cursor-pointer">App state when sent</summary>
              <pre className="mt-1 max-h-72 overflow-auto rounded-lg bg-ground p-2 font-mono text-[11px] whitespace-pre-wrap">{JSON.stringify(n.context, null, 2)}</pre>
            </details>
          ) : (
            <p className="text-xs text-fg-3">No app state attached.</p>
          )}
        </Card>
      ))}
    </div>
  );
}
