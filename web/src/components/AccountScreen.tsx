import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, createFirstAccount, login, signUp } from "../api";
import type { MeReply } from "../types";
import GoogleButton from "./GoogleButton";
import { Mochi } from "./Mascots";
import { Button, Card, inputClass } from "./ui";

/* The screens before a session exists: the login form, with Google's button
 * when Google sign-in is on and "Create an account" (open sign-up, ld-f85.2:
 * the tailnet is the gate); and, only while there are no accounts at all,
 * "Create the first account", which makes the admin with the seed
 * (docs/DATA.md §Auth). A new account owns a new family of its own. */
export default function AccountScreen({ kind, googleClientId, onDone }: { kind: "login" | "first-run"; googleClientId?: string; onDone: (me: MeReply) => void }) {
  const first = kind === "first-run";
  // Login's own sign-up form: a username and the password twice, like the first run's.
  const [signingUp, setSigningUp] = useState(false);
  const making = first || signingUp;
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A failed Google try used its nonce: a new key draws a fresh button.
  const [googleTry, setGoogleTry] = useState(0);
  // The server's nonce lasts 10 minutes: a page left open redraws the
  // button (and asks for a fresh one) 9 minutes after each draw, the timer
  // starting again with every redraw (a failed try's included), so the
  // button never holds a nonce the server has let go.
  useEffect(() => {
    if (!googleClientId) return;
    const t = setTimeout(() => setGoogleTry((n) => n + 1), 9 * 60 * 1000);
    return () => clearTimeout(t);
  }, [googleClientId, googleTry]);
  const googleError = useCallback((why: string, tried: boolean) => {
    setError(why);
    if (tried) setGoogleTry((n) => n + 1);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (making && password !== again) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onDone(first ? await createFirstAccount(username, password) : signingUp ? await signUp(username, password) : await login(username, password));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="flex w-full max-w-sm flex-col gap-4 p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <Mochi size={64} mood={first ? "happy" : "idle"} />
          <h1 className="font-[family-name:var(--font-display)] text-xl font-semibold text-fg">{first ? "Create the first account" : "Lingo Dojo"}</h1>
          {first ? (
            <p className="text-sm text-fg-2">
              No one has an account yet. This one is the admin: it can use the content agent, and it starts with the learners, voice settings and agent chat this
              copy of Lingo Dojo has now. Add other people later with <code className="font-mono text-xs">npm run user -- add</code>.
            </p>
          ) : signingUp ? (
            <p className="text-sm text-fg-2">A new account for your family. Add who's practising after.</p>
          ) : (
            <p className="text-sm text-fg-2">Log in to practise.</p>
          )}
        </div>
        {!first && !signingUp && googleClientId && (
          <>
            <GoogleButton key={googleTry} clientId={googleClientId} onDone={onDone} onError={googleError} />
            <p className="flex items-center gap-2 text-xs text-fg-3" aria-hidden="true">
              <span className="h-px flex-1 bg-line" />
              or
              <span className="h-px flex-1 bg-line" />
            </p>
          </>
        )}
        <form className="flex flex-col gap-3" onSubmit={(e) => void submit(e)} data-testid={first ? "first-run-form" : signingUp ? "signup-form" : "login-form"}>
          <label className="flex flex-col gap-1 text-sm text-fg-2">
            Username
            <input
              className={inputClass}
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-fg-2">
            Password
            <input
              className={inputClass}
              name="password"
              type="password"
              autoComplete={making ? "new-password" : "current-password"}
              required
              minLength={making ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {making && (
            <label className="flex flex-col gap-1 text-sm text-fg-2">
              Password again
              <input
                className={inputClass}
                name="password-again"
                type="password"
                autoComplete="new-password"
                required
                value={again}
                onChange={(e) => setAgain(e.target.value)}
              />
            </label>
          )}
          {error && (
            <p className="text-sm text-err" role="alert" data-testid="account-error">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" className="justify-center" disabled={busy}>
            {busy ? (making ? "Creating…" : "Logging in…") : making ? "Create account" : "Log in"}
          </Button>
        </form>
        {!first && (
          <button
            type="button"
            className="text-sm text-fg-2 underline underline-offset-2 hover:text-fg"
            data-testid="signup-toggle"
            onClick={() => {
              setSigningUp((v) => !v);
              setError(null);
              setAgain("");
            }}
          >
            {signingUp ? "I have an account: log in" : "New here? Create an account"}
          </button>
        )}
      </Card>
    </main>
  );
}
