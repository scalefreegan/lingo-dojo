import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, STALE_LEARNER_EVENT, UNAUTHORIZED_EVENT, endConversation, getMe, getPageLearner, logout, pickLanguage, pickLearner, setBootId, setPageLearner, settleBeforeSwitch } from "./api";
import { dropLiveSessions, endLeftSession } from "./liveSession";
import { hydratePrefs } from "./prefs";
import { adoptLearnerKeys, dropModeKeys } from "./draft";
import type { MeReply } from "./types";
import App from "./App";
import AccountScreen from "./components/AccountScreen";
import LearnerPicker from "./components/LearnerPicker";
import JoinFamily from "./components/JoinFamily";
import { dropInvite, heldInvite, takeInviteFromAddress } from "./invite";
import { forgetDiagnostics } from "./diagnostics";
import { peekInvite } from "./api";

// Before anything reads the address: an invite link's token leaves it.
takeInviteFromAddress();

/* Who is using the app, before anything else (docs/DATA.md §Auth):
 *
 *   no accounts at all  → "Create the first account" (the admin)
 *   not logged in       → the login form
 *   no learner picked   → "Who's practicing?"
 *   otherwise           → the app, as that learner, in that learner's mode,
 *                         practising its active language (the top bar's
 *                         account menu changes it)
 *
 * The server holds all of it (an httpOnly cookie and the session row); this
 * only asks /api/auth/me and redraws. Any 401 from any call (the session
 * ended elsewhere) fires UNAUTHORIZED_EVENT, and any 409 `stale_learner`
 * (another tab picked someone else or another language, archived this
 * learner, or logged in as another account) fires STALE_LEARNER_EVENT; both
 * re-ask. App is keyed by the user, the learner and the language, so a
 * switch remounts it with that profile's own mode, packs, draft and tab,
 * and nothing of the previous one's state survives. */
/** A slow network delays a switch by at most this. */
const LEAVE_MS = 1500;

export default function AuthGate() {
  const [me, setMeState] = useState<MeReply | null>(null);
  // An invite link held in this tab (ld-f85.3), and the family it names:
  // asked once; a dead one is let go.
  const [invite, setInvite] = useState<{ token: string; family: string } | null>(null);
  // A new account whose invite died before it was made: it has a family of
  // its own, and is told so once.
  const [inviteGone, setInviteGone] = useState<"gone" | "full" | "failed" | null>(null);
  useEffect(() => {
    const look = () => {
      const token = heldInvite();
      if (!token) return;
      peekInvite(token).then(
        (p) => setInvite({ token, family: p.family }),
        // Only a dead invite (404) is let go: a busy server (429, 503) or a
        // dropped network keeps it for the next look (a reload, a new link).
        (e: unknown) => {
          if (e instanceof ApiError && e.status === 404) dropInvite();
        },
      );
    };
    look();
    // A link pasted into a tab that has the app open changes only the hash
    // (no reload): take it then too.
    const onHash = () => {
      takeInviteFromAddress();
      look();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const [error, setError] = useState<string | null>(null);
  // "Who's practicing?" opened from the app (to add or archive), with a way back.
  const [picking, setPicking] = useState(false);
  // A learner or language switch that failed (one another tab just
  // archived, say), shown where it was asked for: the app's bar, or the
  // picker. Cleared by the next switch or by dismissing it.
  const [switchError, setSwitchError] = useState<string | null>(null);

  /** What the page shows, and the learner and language every call says it
   *  shows (api.ts setPageLearner), changed together. The browser-stored
   *  draft, tab and filters a learner had before language profiles become
   *  its oldest language's: the profile migration 0002 made from the
   *  learner's own columns, whose draft they were (draft.ts). */
  // Whose session the page last showed: when it ends or changes however it
  // happens (Sign out, a 401, another tab), the next grown-up starts clean
  // (ld-4zj: no unsent feedback note or errors of the last one's).
  const lastUser = useRef<string | null | undefined>(undefined);
  const setMe = useCallback((m: MeReply) => {
    const id = m.user?.id ?? null;
    if (lastUser.current !== undefined && lastUser.current !== id) forgetDiagnostics();
    lastUser.current = id;
    const page = m.user && m.learner && m.language ? { learnerId: m.learner.id, languageId: m.language.id } : null;
    if (m.learner?.languages[0]) adoptLearnerKeys(m.learner.id, m.learner.languages[0].id);
    // Before the app draws: what it starts from is read from these.
    if (page && m.prefs) hydratePrefs(page, m.prefs);
    setBootId(m.boot);
    setPageLearner(page);
    setMeState(m);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setMe(await getMe());
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    }
  }, [setMe]);

  useEffect(() => {
    // Drafts, tabs and Scene filters were once kept per mode, shared by
    // whoever used this browser; they are per learner now (draft.ts).
    dropModeKeys();
    // The first ask; every later one comes from an action, a 401 or a 409.
    getMe().then(setMe, (e) => setError(e instanceof ApiError ? e.message : String(e)));
    const again = () => void refresh();
    window.addEventListener(UNAUTHORIZED_EVENT, again);
    window.addEventListener(STALE_LEARNER_EVENT, again);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, again);
      window.removeEventListener(STALE_LEARNER_EVENT, again);
    };
  }, [refresh, setMe]);

  // The kids accent belongs to a kids learner's app; the screens before it
  // are neutral.
  useEffect(() => {
    if (!me?.learner || picking) document.documentElement.dataset.mode = "adult";
  }, [me, picking]);

  /** What the page had open ends while its headers still name it: by the
   *  app itself, or, with the learner list over it, here. */
  async function leave() {
    await settleBeforeSwitch();
    const page = getPageLearner();
    if (!page) return;
    const ended = endLeftSession(page.languageId, (c) => endConversation(c.id, c.page));
    await Promise.race([ended, new Promise((r) => setTimeout(r, LEAVE_MS))]);
  }

  async function signOut() {
    // The open session's End needs the login it belongs to.
    await leave();
    dropLiveSessions();
    // The next grown-up on this tab starts clean: no unsent note, no errors
    // of this one's in a feedback snapshot (ld-4zj).
    forgetDiagnostics();
    try {
      await logout();
    } catch {
      /* already logged out: the refresh below shows the login form either way */
    }
    setPicking(false);
    await refresh();
  }

  /** Switch, after the page has ended what it had open (the voice
   *  session's conversation) while its headers still name it. A refused
   *  switch says so where it was asked and re-reads the lists, which drops
   *  a learner or language another tab archived. `stays`: the pick is who
   *  is practising already, and a session goes on. */
  async function switchTo(pick: () => Promise<MeReply>, then?: () => void, stays = false) {
    setSwitchError(null);
    await (stays ? settleBeforeSwitch() : leave());
    try {
      setMe(await pick());
      then?.();
    } catch (e) {
      setSwitchError(e instanceof ApiError ? e.message : String(e));
      await refresh();
    }
  }

  // A stamp names the language too (ld-hyl). The same learner on the same
  // language (or on whichever, from the card) stays: a session goes on.
  // The card of the learner already practising names the session's own
  // language, so the server can't land elsewhere (a last-used one another
  // tab set) under a going scene. A stay from over the app hands focus back
  // to the account bubble (closePicker), as Back does. PR #120 review.
  const choose = (id: string | null, languageId?: string) => {
    const same = id !== null && id === me?.learner?.id;
    const lang = languageId ?? (same ? me?.language?.id : undefined);
    const stays = picking && same && lang === me?.language?.id;
    return switchTo(() => pickLearner(id, lang), stays ? closePicker : () => setPicking(false), stays);
  };
  const chooseLanguage = (id: string) => switchTo(() => pickLanguage(id));

  if (error && !me) {
    return (
      <p className="p-6 text-sm text-err">
        Could not reach the server: {error}{" "}
        <button type="button" className="underline" onClick={() => void refresh()}>
          Try again
        </button>
      </p>
    );
  }
  if (!me) return <p className="p-6 text-sm text-fg-3">Loading…</p>;
  if (me.firstRun && !me.firstRunHere) {
    return (
      <p className="p-6 text-sm text-fg-2" data-testid="first-run-remote">
        No one has an account yet. Create the first account on the Mac that runs Lingo Dojo (open http://localhost:38400 there), then log in here.
      </p>
    );
  }
  if (me.firstRun) return <AccountScreen kind="first-run" onDone={setMe} />;
  if (!me.user) return <AccountScreen kind="login" googleClientId={me.googleClientId} invite={invite ?? undefined} onDone={(m) => {
    if (m.invite === "joined" || m.invite === "gone") setInvite(null);
    if (m.invite && m.invite !== "joined") setInviteGone(m.invite);
    setMe(m);
  }} />;
  if (inviteGone) {
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-line bg-panel p-6 text-center" role="alert" data-testid="invite-gone">
          <p className="text-sm text-fg-2">
            {inviteGone === "gone"
              ? "Your account is made, but the invite had been used, cancelled or had run out by then, so you have a family of your own for now. Ask for a new link to join theirs."
              : inviteGone === "full"
                ? "Your account is made, but that family already has as many grown-ups as it can, so you have a family of your own for now."
                : "Your account is made, but joining the family didn't work just then. You'll be asked to join again next."}
          </p>
          <button type="button" className="text-sm text-fg underline underline-offset-2" onClick={() => setInviteGone(null)}>
            Continue
          </button>
        </div>
      </main>
    );
  }
  // Signed in with an invite held (a password login, or Google as an
  // account that exists): ask. (One in that family already just goes on:
  // the server answers a join to one's own family as done.)
  if (invite && heldInvite() === invite.token) {
    return (
      <JoinFamily
        family={invite.family}
        token={invite.token}
        me={me}
        onDone={(m) => {
          setInvite(null);
          if (m) setMe(m);
        }}
      />
    );
  }
  // Switch learner from the app (ld-8eq): the picker is drawn over the app,
  // which stays mounted (inert, hidden from screen readers), so a scene
  // that is going, its turn in flight and Practice's place survive a look
  // and Back. Only a pick of someone else ends them (`switchTo`'s leave).
  // PR #115 review.
  const over = picking && !!me.learner && !!me.language;
  const closePicker = () => {
    setPicking(false);
    // Back where the press was: the bubble, once the app is live again.
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-testid=account-bubble]")?.focus());
  };
  if (!me.learner || !me.language || (picking && !over)) {
    return (
      <LearnerPicker
        me={me}
        error={switchError ?? error}
        onPick={(id, languageId) => void choose(id, languageId)}
        onChanged={refresh}
        onCancel={me.learner ? () => setPicking(false) : undefined}
        onLogout={() => void signOut()}
      />
    );
  }
  const app = (
    <App
      key={`${me.user.id}:${me.learner.id}:${me.language.id}`}
      user={me.user}
      learner={me.learner}
      language={me.language}
      learners={me.learners}
      onSwitchLanguage={(id) => void chooseLanguage(id)}
      switchError={switchError}
      onDismissSwitchError={() => setSwitchError(null)}
      onManageLearners={() => setPicking(true)}
      onLogout={() => void signOut()}
      onLearnerSaved={refresh}
    />
  );
  // The app always sits in the same wrapper, made inert while the picker
  // is over it: a wrapper that came and went would remount the app.
  return (
    <>
      <div inert={over} aria-hidden={over || undefined}>
        {app}
      </div>
      {over && (
      <div className="fixed inset-0 z-[60] overflow-y-auto bg-(--ground)" data-over-app data-testid="picker-over">
        <LearnerPicker
          me={me}
          error={switchError ?? error}
          onPick={(id, languageId) => void choose(id, languageId)}
          onChanged={refresh}
          onCancel={closePicker}
          onLogout={() => void signOut()}
        />
      </div>
      )}
    </>
  );
}
