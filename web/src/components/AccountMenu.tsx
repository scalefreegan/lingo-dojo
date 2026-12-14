import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthUser, ContentReply, LanguageInfo, LearnerInfo, Mode, ProfileRequest } from "../types";
import { OVERRIDE_FIELDS, formatSessionLine, languageLine, sessionValues, type Draft } from "../draft";
import { LearnerAvatar } from "./Avatar";
import { Flag } from "./Flag";
import { LanguagePanel } from "./LanguagePanel";
import { ProfilePanel } from "./ProfilePanel";
import { Button, inputClass } from "./ui";
import { ApiError, getMe, setFirstPassword } from "../api";
import GoogleButton from "./GoogleButton";
import FamilyPanel from "./FamilyPanel";
import FeedbackForm from "./FeedbackForm";
import { useTheme, type ThemeChoice } from "../theme";

/** One entry of the menu's Go to or Library tools section. */
export interface MenuLink {
  label: string;
  onSelect: () => void;
  /** A page that is showing now (marked, and `aria-current`). */
  active?: boolean;
  disabled?: boolean;
  testId: string;
}

/* Who is using the app, in one place at the top right: the active learner's
 * face and name, with the language and level they practise. Its menu reads
 * top to bottom the way the choice does: who's practicing (the learner, and
 * Switch learner, which opens the Who's practicing page: each learner of the
 * account, adult or kids, a learner's mode and library coming with them, so
 * a switch reloads everything; ld-8eq), then that learner's languages and level,
 * then the profile and this pack's own settings, then the login itself
 * (the account's username and Log out). Since the bar was cleared it also
 * holds what the ⋯ menu, the light/dark button and the Agent tab on the
 * page's edge did: the pages to go to (first, the most reached for), the
 * library tools, and Appearance, each a section of its own. It replaced two pills, one for the
 * language and one for the profile, that never said who was practising.
 * The bubble says what the next session plays: when the loaded pack has its
 * own language or level (a French pack on a German profile) it shows those,
 * in the accent colour, not the profile's.
 * A sheet from the bottom on a phone, a popover from `sm` up. */
export default function AccountMenu({
  mode,
  user,
  learner,
  language,
  learners,
  content,
  draft,
  onSwitchLanguage,
  onLanguagesChanged,
  onManageLearners,
  onLogout,
  onChange,
  onSaveDefaults,
  onSaveLanguageNotes,
  onSaveLevel,
  packLevel,
  pages,
  tools,
  tab,
}: {
  /** The page the app is on: a feedback note's, sent from the phone sheet. */
  tab: string;
  mode: Mode;
  user: AuthUser;
  learner: LearnerInfo;
  language: LanguageInfo;
  learners: LearnerInfo[];
  /** Null until the first load: the languages and profile sections come with them. */
  content: ContentReply | null;
  draft: Draft | null;
  onSwitchLanguage: (id: string) => void;
  onLanguagesChanged: () => Promise<void> | void;
  onManageLearners: () => void;
  onLogout: () => void;
  onChange: (d: Draft) => void;
  onSaveDefaults: (values: ProfileRequest) => Promise<string | null>;
  onSaveLanguageNotes: (values: { goals: string; notes: string }) => Promise<string | null>;
  onSaveLevel: (level: string) => Promise<string | null>;
  packLevel: string | null;
  /** The pages to go to (TopBar's list for this learner). */
  pages: MenuLink[];
  /** New pack, Reload content, and the content agent for an admin. */
  tools: MenuLink[];
}) {
  const [open, setOpen] = useState(false);
  const bubbleRef = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  // Escape closes and hands focus back to the bubble. Listening on document
  // (not the panel) so it works wherever focus is, including the selects.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      // Handled: nothing else (an open definition on Go) takes this Escape.
      e.preventDefault();
      setOpen(false);
      bubbleRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // What this pack plays, when it differs from the learner's own profile.
  const session = content && draft ? sessionValues(draft, content.profile) : null;
  const packOwn = !!draft && OVERRIDE_FIELDS.some(({ key }) => draft.overrides[key] !== "");
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  // The flag is the profile's locale: not shown beside another language.
  const otherLanguage = !!session && !!session.target_language.trim() && !same(session.target_language, language.target_language);
  const line = session && packOwn ? [session.target_language || "No language set", session.level].filter(Boolean).join(" · ") : languageLine(language);
  const practising =
    session && packOwn ? formatSessionLine(session) : [language.target_language, language.target_variant, language.level].filter(Boolean).join(" · ");
  const kind = mode === "kids" ? "Kids learner" : "Adult learner";

  return (
    <div className="relative">
      <button
        ref={bubbleRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${learner.name}, ${kind.toLowerCase()}, practising ${practising || "no language yet"}${packOwn ? " (this pack's own settings)" : ""}. Menu: pages, learners, languages and settings`}
        title={`${learner.name} is practising ${practising || "no language yet"}${packOwn ? " · this pack's own settings" : ""}`}
        onClick={() => setOpen((o) => !o)}
        data-testid="account-bubble"
        className={`inline-flex items-center gap-2 rounded-full border py-1 pr-1 pl-1 text-left transition-colors sm:pr-2.5 ${
          open || packOwn ? "border-accent bg-accent-soft" : "border-line bg-panel hover:border-line-strong"
        }`}
      >
        <span className="relative inline-flex">
          <LearnerAvatar learner={learner} learners={learners} size={30} />
          {/* A phone's bubble is the face alone: the flag rides on it, so
              the language is still in the bar. */}
          {!otherLanguage && (
            <span className="absolute -right-1 -bottom-1 text-[11px] sm:hidden">
              <Flag locale={language.locale} />
            </span>
          )}
        </span>
        <span className="hidden min-w-0 flex-col leading-tight sm:flex">
          <span className="flex items-center gap-1.5 text-sm font-medium text-fg">
            <span className="max-w-28 truncate" data-testid="account-bubble-name">
              {learner.name}
            </span>
            {/* Below lg the second line has no room: the flag alone says which language. */}
            {!otherLanguage && (
              <span className="lg:hidden">
                <Flag locale={language.locale} />
              </span>
            )}
          </span>
          <span className={`hidden max-w-44 items-center gap-1 truncate text-[11px] lg:flex ${packOwn ? "text-accent" : "text-fg-3"}`} data-testid="account-bubble-language">
            {!otherLanguage && <Flag locale={language.locale} />}
            <span className="truncate">{line}</span>
          </span>
        </span>
        <span aria-hidden="true" className="hidden text-xs text-fg-3 sm:inline">
          ▾
        </span>
      </button>
      {open && (
        <>
          {/* Outside click closes: a full-screen catcher; dimmed on a phone where the panel is a sheet. */}
          <button type="button" aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-40 cursor-default max-sm:bg-black/40" onClick={close} />
          <div
            role="dialog"
            aria-label="Menu: switch learner, pages, languages and settings"
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col gap-4 overflow-y-auto rounded-t-xl border border-line bg-panel p-4 shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:bottom-auto sm:mt-1 sm:max-h-[calc(100vh-4rem)] sm:w-[22rem] sm:rounded-xl sm:shadow-md"
            data-testid="account-menu"
          >
            <div className="flex items-center gap-3">
              <LearnerAvatar learner={learner} learners={learners} size={44} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-[family-name:var(--font-display)] text-lg leading-tight font-semibold text-fg">{learner.name}</span>
                <span className="text-sm text-fg-3 sm:text-xs">{mode === "kids" ? "Kids learner: story, play and short sessions." : "Adult learner: conversation practice at a CEFR level."}</span>
              </div>
              <Button variant="ghost" className="self-start sm:text-xs" aria-label="Close" onClick={close}>
                Close
              </Button>
            </div>
            {/* Switching is the Who's practicing page (ld-8eq), not a list
                here: the same cards, pictures and Add or edit for every
                learner, and the login stays as it is (Log out, below, ends
                it for the whole account). */}
            <Button
              variant="secondary"
              className="-mt-1 w-full justify-center"
              onClick={() => {
                close();
                onManageLearners();
              }}
              data-testid="switch-learner"
            >
              <span aria-hidden="true">⇄</span> Switch learner
            </Button>

            <section className="flex flex-col gap-1.5">
              <SectionTitle>Go to</SectionTitle>
              <div className="grid grid-cols-2 gap-1.5">
                {pages.map((p) => (
                  <MenuButton key={p.testId} link={p} close={close} />
                ))}
              </div>
            </section>


            {content && (
              <section className="flex flex-col gap-1.5 border-t border-line pt-3">
                <SectionTitle>{learner.name}'s languages</SectionTitle>
                <LanguagePanel learner={learner} language={language} languages={content.languages} levels={content.levels} defaultLevel={content.defaultLevel}
                  onSwitch={onSwitchLanguage} onChanged={onLanguagesChanged} onSaveLevel={onSaveLevel} packLevel={packLevel} onClose={close} />
              </section>
            )}

            {content && draft && (
              <ProfilePanel content={content} draft={draft} learner={learner} language={language} onSwitchLanguage={onSwitchLanguage} onChange={onChange}
                onSaveDefaults={onSaveDefaults} onSaveLanguageNotes={onSaveLanguageNotes} onClose={close} />
            )}

            <section className="flex flex-col gap-1.5 border-t border-line pt-3">
              <SectionTitle>Settings and tools</SectionTitle>
              <div className="grid grid-cols-2 gap-1.5">
                {tools.map((t) => (
                  <MenuButton key={t.testId} link={t} close={close} />
                ))}
              </div>
            </section>


            {/* Not while a kids learner is on: inviting and taking grown-ups
                out are a grown-up's (ld-f85.3). */}
            {mode !== "kids" && (
              <section className="flex flex-col gap-1.5 border-t border-line pt-3">
                <SectionTitle>Family</SectionTitle>
                <FamilyPanel />
              </section>
            )}

            {/* A phone's way to send feedback: the top bar's bug shows from sm up. */}
            {mode !== "kids" && <PhoneFeedback page={tab} mode={mode} language={language} newAccount={!!user.newAccount} />}

            <ThemeChoices />

            {user.passwordless && <FirstPassword />}

            <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
              <p className="min-w-0 truncate text-sm text-fg-3 sm:text-xs" data-testid="account-name">
                Logged in as <span className="font-medium text-fg-2">{user.username}</span>
              </p>
              <Button
                className="shrink-0 sm:text-xs"
                onClick={() => {
                  close();
                  onLogout();
                }}
                data-testid="log-out"
              >
                Log out
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** A page or a tool: closes the menu, then does its thing. */
function MenuButton({ link, close }: { link: MenuLink; close: () => void }) {
  return (
    <button
      type="button"
      disabled={link.disabled}
      aria-current={link.active ? "page" : undefined}
      className={`rounded-xl border px-2.5 py-1.5 text-left text-sm transition-colors disabled:opacity-50 sm:text-xs ${
        link.active ? "border-accent bg-accent-soft font-medium text-accent" : "border-line text-fg-2 hover:bg-raised hover:text-fg"
      }`}
      onClick={() => {
        close();
        link.onSelect();
      }}
      data-testid={link.testId}
    >
      {link.label}
    </button>
  );
}

const THEME_CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Auto (follow the system), Light, Dark: one segmented control that stays
 *  open on a pick, so the change is seen in place. */
function ThemeChoices() {
  const { choice, setChoice } = useTheme();
  return (
    <section className="flex flex-col gap-1.5 border-t border-line pt-3">
      <SectionTitle>
        <span id="appearance-label">Appearance</span>
      </SectionTitle>
      <div role="radiogroup" aria-labelledby="appearance-label" className="flex rounded-full bg-raised p-0.5">
        {THEME_CHOICES.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={choice === c.value}
            title={c.value === "auto" ? "Follow the system's light or dark setting" : undefined}
            className={`flex-1 rounded-full px-1.5 py-1 text-sm transition-colors sm:text-xs ${
              choice === c.value ? "bg-panel font-medium text-accent shadow-[0_1px_2px_rgb(26_28_58/0.12)]" : "text-fg-3 hover:text-fg"
            }`}
            onClick={() => setChoice(c.value)}
            data-testid={`theme-${c.value}`}
          >
            {c.label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Send feedback on a phone (below sm), where the top bar has no room for the bug. */
function PhoneFeedback({ page, mode, language, newAccount }: { page: string; mode: Mode; language: LanguageInfo; newAccount: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="flex flex-col gap-1.5 border-t border-line pt-3 sm:hidden">
      <SectionTitle>Feedback</SectionTitle>
      {open ? (
        <FeedbackForm page={page} mode={mode} language={language} newAccount={newAccount} onDone={() => setOpen(false)} />
      ) : (
        <Button className="self-start" onClick={() => setOpen(true)} data-testid="send-feedback">
          Send feedback
        </Button>
      )}
    </section>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="px-0.5 text-sm font-medium text-fg-3 sm:text-xs">{children}</h2>;
}

/**
 * An account Google made has no password (ld-f85.2); choosing the grown-up
 * PIN asks for one, so it is set here, once, confirmed by signing in with
 * Google again (the session alone could be a child's on the grown-up's
 * browser). The server starts a new session and the page reloads on it.
 */
function FirstPassword() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [clientId, setClientId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tryKey, setTryKey] = useState(0);
  useEffect(() => {
    if (!open || clientId) return;
    getMe().then(
      (me) => (me.googleClientId ? setClientId(me.googleClientId) : setError("Google sign-in is off on this install.")),
      (e: unknown) => setError(e instanceof ApiError ? e.message : String(e)),
    );
  }, [open, clientId]);
  // Read at the moment Google answers: the fields as they are then.
  const latest = useRef({ password, again });
  useEffect(() => {
    latest.current = { password, again };
  }, [password, again]);
  const send = useCallback((credential: string) => {
    const { password: p, again: a } = latest.current;
    if (p !== a) return Promise.reject(new Error("The two passwords don't match."));
    return setFirstPassword(p, credential);
  }, []);
  const done = useCallback(() => window.location.reload(), []);
  const failed = useCallback((why: string, tried: boolean) => {
    setError(why);
    if (tried) setTryKey((n) => n + 1);
  }, []);
  if (!open) {
    return (
      <div className="flex items-center justify-between gap-3 text-sm text-fg-3 sm:text-xs">
        <p>You sign in with Google. A password is needed to choose the grown-up PIN.</p>
        <Button className="shrink-0 sm:text-xs" onClick={() => setOpen(true)} data-testid="set-password">
          Set a password
        </Button>
      </div>
    );
  }
  const ready = password.length >= 8 && password === again;
  return (
    <div className="flex flex-col gap-2 text-sm text-fg-2" data-testid="set-password-form">
      <label className="flex flex-col gap-1">
        New password
        <input className={inputClass} type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        Password again
        <input className={inputClass} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      </label>
      <p className="text-fg-3 sm:text-xs">{ready ? "Then confirm it's you with Google:" : "At least 8 characters, typed twice. Then confirm it's you with Google."}</p>
      {error && (
        <p className="text-err" role="alert">
          {error}
        </p>
      )}
      {ready && clientId && <GoogleButton key={tryKey} clientId={clientId} send={send} text="continue_with" onDone={done} onError={failed} />}
    </div>
  );
}

