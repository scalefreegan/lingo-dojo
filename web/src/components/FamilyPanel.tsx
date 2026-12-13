import { useCallback, useEffect, useState } from "react";
import { ApiError, cancelInvite, getFamily, makeInvite, removeGrownup, renameFamily } from "../api";
import { inviteLink } from "../invite";
import type { FamilyReply } from "../types";
import { Button, inputClass } from "./ui";

/* The account menu's Family section (ld-f85.3): the family's name and
 * grown-ups for everyone in it; for its owner, rename, invite links (shown
 * once: only a hash is kept), cancel, and take a grown-up out. */
export default function FamilyPanel() {
  const [family, setFamily] = useState<FamilyReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => getFamily().then(setFamily, (e: unknown) => setError(say(e))), []);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
      await load();
    } catch (e) {
      setError(say(e));
    } finally {
      setBusy(false);
    }
  };

  if (!family) return error ? <p className="text-sm text-err sm:text-xs">{error}</p> : null;
  const owner = family.role === "owner";
  return (
    <div className="flex flex-col gap-2 text-sm text-fg-2 sm:text-xs" data-testid="family-panel">
      {name === null ? (
        <p className="flex items-center justify-between gap-2">
          <span>
            <span className="font-medium text-fg">{family.name}</span>
            {owner ? " (you own it)" : ""}
          </span>
          {owner && (
            <button type="button" className="underline underline-offset-2 hover:text-fg" onClick={() => setName(family.name)} data-testid="family-rename">
              Rename
            </button>
          )}
        </p>
      ) : (
        <form
          className="flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              await renameFamily(name);
              setName(null);
            });
          }}
        >
          <input className={`${inputClass} min-w-0 flex-1`} aria-label="Family name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <Button type="submit" className="shrink-0 sm:text-xs" disabled={busy}>
            Save
          </Button>
        </form>
      )}

      <ul className="flex flex-col gap-1" aria-label="Grown-ups">
        {family.members.map((m) => (
          <li key={m.userId} className="flex items-center justify-between gap-2">
            <span>
              {m.username}
              {m.you ? " (you)" : ""}
              {m.role === "owner" ? " · owner" : ""}
            </span>
            {owner && m.role === "grownup" &&
              (removing === m.userId ? (
                <span className="flex gap-2">
                  <button type="button" className="text-err underline underline-offset-2" disabled={busy} onClick={() => void act(() => removeGrownup(m.userId)).then(() => setRemoving(null))}>
                    Take out
                  </button>
                  <button type="button" className="underline underline-offset-2" onClick={() => setRemoving(null)}>
                    Keep
                  </button>
                </span>
              ) : (
                <button type="button" className="underline underline-offset-2 hover:text-fg" onClick={() => setRemoving(m.userId)}>
                  Remove…
                </button>
              ))}
          </li>
        ))}
      </ul>

      {owner && (
        <>
          {family.invites.length > 0 && (
            <ul className="flex flex-col gap-1" aria-label="Invites waiting">
              {family.invites.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 text-fg-3">
                  <span>Invite waiting, until {new Date(i.expiresAt).toLocaleDateString()}</span>
                  <button type="button" className="underline underline-offset-2 hover:text-fg" disabled={busy} onClick={() => void act(() => cancelInvite(i.id))}>
                    Cancel
                  </button>
                </li>
              ))}
            </ul>
          )}
          {link ? (
            <div className="flex flex-col gap-1.5" data-testid="invite-link">
              <p>Send this link to the grown-up (it works once, for 7 days, and isn't shown again):</p>
              <input className={`${inputClass} font-mono text-xs`} readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
              <div className="flex gap-1.5">
                <Button
                  className="sm:text-xs"
                  onClick={() =>
                    void navigator.clipboard?.writeText(link).then(
                      () => setCopied(true),
                      () => setCopied(false),
                    )
                  }
                >
                  {copied ? "Copied" : "Copy link"}
                </Button>
                <Button className="sm:text-xs" onClick={() => setLink(null)}>
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <Button
              className="self-start sm:text-xs"
              disabled={busy}
              data-testid="family-invite"
              onClick={() =>
                void act(async () => {
                  const made = await makeInvite();
                  setCopied(false);
                  setLink(inviteLink(made.token));
                })
              }
            >
              Invite a grown-up
            </Button>
          )}
        </>
      )}
      {error && (
        <p className="text-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const say = (e: unknown) => (e instanceof ApiError ? e.message : String(e));
