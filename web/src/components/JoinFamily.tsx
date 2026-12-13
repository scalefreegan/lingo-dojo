import { useState } from "react";
import { ApiError, joinFamily } from "../api";
import { dropInvite } from "../invite";
import type { MeReply } from "../types";
import { Mochi } from "./Mascots";
import { Button, Card } from "./ui";

/* A signed-in grown-up holding an invite link (ld-f85.3): join that family,
 * or let the invite go. Joining moves the account (one family each), so the
 * server allows it only out of a family that is theirs alone with no
 * learner, and says why otherwise. */
export default function JoinFamily({ family, token, me, onDone }: { family: string; token: string; me: MeReply; onDone: (me: MeReply | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = me.family?.name;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="flex w-full max-w-sm flex-col gap-4 p-6" data-testid="join-family">
        <div className="flex flex-col items-center gap-2 text-center">
          <Mochi size={64} mood="happy" />
          <h1 className="font-[family-name:var(--font-display)] text-xl font-semibold text-fg">Join {family}?</h1>
          <p className="text-sm text-fg-2">
            You're signed in as <strong className="text-fg">{me.user?.username}</strong>. Joining makes you a grown-up in {family}: you'll see its learners
            {mine ? <>, instead of your own family ({mine})</> : null}.
          </p>
        </div>
        {error && (
          <p className="text-sm text-err" role="alert">
            {error}
          </p>
        )}
        <Button
          variant="primary"
          className="justify-center"
          disabled={busy}
          data-testid="join-family-yes"
          onClick={() => {
            setBusy(true);
            setError(null);
            joinFamily(token).then(
              (m) => {
                dropInvite();
                onDone(m);
              },
              (e: unknown) => {
                setError(e instanceof ApiError ? e.message : String(e));
                setBusy(false);
              },
            );
          }}
        >
          {busy ? "Joining…" : `Join ${family}`}
        </Button>
        <button
          type="button"
          className="text-sm text-fg-2 underline underline-offset-2 hover:text-fg"
          onClick={() => {
            dropInvite();
            onDone(null);
          }}
        >
          Not now
        </button>
      </Card>
    </main>
  );
}
