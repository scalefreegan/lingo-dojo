import FeedbackForm from "./FeedbackForm";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { readRound } from "../practiceRound";
import { listPhrases } from "../api";
import { RubyText } from "./Ruby";
import { PRACTICE_LENGTHS, PRACTICE_MODES, readPracticePrefs, type PracticePrefs } from "../practicePrefs";
import type { LanguageInfo, LearnerInfo } from "../types";
import { practiceStats } from "../practiceApi";
import { practiceAsk, practiceLine } from "../home";
import { keepPref, readPref } from "../prefs";
import { scenesWord } from "../../shared/scenes.ts";
import { Flag } from "./Flag";
import { MinutesPicker } from "./GoTab";
import { Kame, Mochi } from "./Mascots";
import { Button, Card } from "./ui";
import type { HomePanel, SceneStatus, Tab } from "./shared";

/* Home (ld-h47.3): where a page load lands. Who is here and in which
 * language, then the two things there are to do, each one press away: play
 * a scene out loud (the live session on the Go tab) or practice what is
 * already in the phrase bank (the Practice tab).
 *
 * Since ld-8fh the scene is also set up here: Pick a scene and Adjust this
 * scene open what were the Scene and Customize tabs as a panel under the
 * cards (`children`, App's), one at a time, scrolled into view as it
 * opens. Start still leads to Go, the live session's own page.
 *
 * It asks the server for one thing, an adult's practice counts for the
 * drill the Practice tab will open on: the same read that tab opens with,
 * which never starts a generation call.
 * A kids learner gets no numbers (and the route is not theirs). */

export default function HomeView({
  learner,
  language,
  sceneTitle,
  poolSize = null,
  blocked = null,
  warnings = 0,
  ready,
  status,
  minutes,
  minuteChoices,
  onMinutes,
  onStart,
  onStartPractice,
  onTab,
  panel,
  onPanel,
  focusPanel = false,
  onPanelShown,
  newAccount = false,
  children,
}: {
  /** The grown-up's account is new (ld-4zj): Home asks how it's going. */
  newAccount?: boolean;
  learner: LearnerInfo;
  language: LanguageInfo;
  /** The scene the draft holds ("" when none is picked). */
  sceneTitle: string;
  /** A random scene's pool size; null when the scene isn't random. */
  poolSize?: number | null;
  /** Why the scene can't start (an empty random pool), or null. */
  blocked?: string | null;
  /** The assembled pack's warnings (shown in full on Go). */
  warnings?: number;
  /** The pack has been assembled: there is something to start. */
  ready: boolean;
  /** The Go tab's session: one that is going is gone back to. */
  status: SceneStatus;
  /** The session length: the draft's own choice, else the remembered one
   *  for this mode (App's `minutes`), so a pick here sticks for Start. */
  minutes: number | null;
  minuteChoices: number[];
  onMinutes: (minutes: number | null) => void;
  /** Start the scene (App startScene): the Go tab, started. */
  onStart: () => void;
  /** Start practice with the card's choices (App: the Practice tab, started). */
  onStartPractice: () => void;
  onTab: (t: Tab) => void;
  /** The open panel; App renders it as `children`. */
  panel: HomePanel;
  onPanel: (p: HomePanel) => void;
  /** A panel opened from elsewhere (App's `openHome`): bring it into view

   *  and focus it even if Home is just mounting or it was open already;

   *  `onPanelShown` says it was taken. */
  focusPanel?: boolean;
  onPanelShown?: () => void;
  children?: ReactNode;
}) {
  const kids = learner.mode === "kids";
  const panelRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // The panel as it was when Home last drew: a panel already open when Home
  // mounts (come back from Practice, say) is left where it is, not scrolled
  // to; only a change (a press here, Next, New pack, a loaded pack) brings
  // the new panel into view, with focus on its heading so a keyboard user
  // lands in it. PR #111 review.
  const shownPanel = useRef(panel);
  useEffect(() => {
    const asked = focusPanel && panel !== null;
    if (asked) onPanelShown?.();
    if (panel === shownPanel.current && !asked) return;
    const was = shownPanel.current;
    shownPanel.current = panel;
    if (panel) {
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      headingRef.current?.focus({ preventScroll: true });
    } else if (was) {
      // Done: back to the press that opened it (gone while a scene is going).
      document.querySelector<HTMLElement>(`[data-testid=${was === "scene" ? "home-pick" : "home-adjust"}]`)?.focus();
    }
  }, [panel, focusPanel, onPanelShown]);
  const toggle = (p: Exclude<HomePanel, null>) => onPanel(panel === p ? null : p);
  const live = status === "live";
  const where = [language.target_language, language.target_variant, language.level].filter(Boolean).join(" · ");

  return (
    // App gives Home the picker's width (1200px); everything but the picker
    // keeps the reading width, so the cards don't jump as panels open.
    <div className="flex flex-col gap-6 py-2 sm:py-6" data-testid="home">
      <header className="mx-auto flex w-full max-w-3xl flex-col items-center gap-2 text-center">
        <MochiSays locale={language.locale} languageId={language.id} kids={kids} />
        <h2 className={`font-[family-name:var(--font-display)] font-semibold text-fg ${kids ? "text-3xl" : "text-2xl"}`} data-testid="home-greeting">
          {kids ? `Hi, ${learner.name}!` : `Hi, ${learner.name}.`}
        </h2>
        <p className={kids ? "text-lg text-fg-2" : "text-base text-fg-2"}>{kids ? "What shall we do today?" : "What would you like to do today?"}</p>
        {where && (
          <p className="text-sm text-fg-3" data-testid="home-where">
            <Flag locale={language.locale} className="mr-1.5" />
            {where}
          </p>
        )}
      </header>

      <div className="mx-auto grid w-full max-w-3xl gap-4 sm:grid-cols-2">
        {/* The live session. The mat, as on the Go tab's own card. */}
        <section className="tatami flex flex-col gap-3 rounded-2xl border border-line-strong/60 p-5" data-testid="home-scene">
          <div className="flex items-center gap-3">
            <Mochi size={44} mood={live ? "talking" : "idle"} className="shrink-0" />
            <h3 className={`font-[family-name:var(--font-display)] font-semibold text-fg ${kids ? "text-2xl" : "text-xl"}`}>{kids ? "Play a scene" : "Jump into a scene"}</h3>
          </div>
          <p className="text-sm text-fg-2">
            {kids ? "Talk with Sensei Mochi, out loud." : "Sensei Mochi runs it out loud. Talk, or type if you'd rather."}
          </p>
          <div className="flex flex-1 flex-col gap-0.5 rounded-xl bg-panel/70 px-3 py-2">
            <span className="text-xs tracking-wide text-fg-3 uppercase">{live ? "Going now" : "Up next"}</span>
            <span className="font-medium text-fg" data-testid="home-scene-title">
              {sceneTitle || "No scene picked yet"}
            </span>
            {poolSize != null && !blocked && !live && <span className="text-sm text-fg-2">Drawn from {scenesWord(poolSize)} when you start.</span>}
            {blocked && !live && (
              <span className="text-sm text-err" role="alert">
                {blocked}
              </span>
            )}
            {/* Start here begins at once: what the strip under the tabs
                used to warn about is said before the press. */}
            {/* With no scene picked that is the warning, and Pick a scene says it. */}
            {warnings > 0 && !live && sceneTitle && (
              <button type="button" className="self-start text-sm text-warn hover:underline" onClick={() => onTab("go")} data-testid="home-warnings">
                {warnings} warning{warnings === 1 ? "" : "s"} about this setup
              </button>
            )}
          </div>
          {/* Picked here, before Start, so the scene opens already paced for
              it; adjusting it once a scene is going stays on the Go tab,
              which this same choice feeds (App's chooseMinutes). */}
          {!live && <MinutesPicker value={minutes} choices={minuteChoices} onChange={onMinutes} testId="home-minutes-picker" />}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {live ? (
              <Button variant="primary" className={BIG} onClick={onStart} data-testid="home-start">
                Back to the scene
              </Button>
            ) : sceneTitle ? (
              <Button variant="primary" className={BIG} onClick={onStart} disabled={!ready || !!blocked} title={blocked ?? undefined} data-testid="home-start">
                Start the scene
              </Button>
            ) : (
              // Nothing picked: the one useful press is the picker.
              <Button variant="primary" className={BIG} onClick={() => onPanel("scene")} aria-expanded={panel === "scene"} data-testid="home-pick">
                Pick a scene
              </Button>
            )}
            {sceneTitle && !live && (
              <>
                <button type="button" className={QUIET} onClick={() => toggle("scene")} aria-expanded={panel === "scene"} data-testid="home-pick">
                  Pick another scene
                </button>
                <button type="button" className={QUIET} onClick={() => toggle("customize")} aria-expanded={panel === "customize"} data-testid="home-adjust">
                  Adjust this scene
                </button>
              </>
            )}
            {/* Go's page before a scene starts: the voice settings, the note
                for the dojo master, Save, Export and Copy prompt. Shown with
                no scene picked too: the voice settings are needed first
                (PR #111 review). */}
            {!live && status !== "ended" && (
              <button type="button" className={QUIET} onClick={() => onTab("go")} data-testid="home-go">
                {kids ? "Voice settings" : "Voice settings, notes and export"}
              </button>
            )}
            {/* A finished scene's recap is still on the Go tab until the next
                one starts (it is in History either way): a way to it. */}
            {status === "ended" && (
              <button type="button" className={QUIET} onClick={() => onTab("go")} data-testid="home-recap">
                See your last recap
              </button>
            )}
          </div>
        </section>

        {/* What is already learned: the Practice tab (a kids learner's is the word game). */}
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-panel p-5" data-testid="home-practice">
          <div className="flex items-center gap-3">
            <Kame size={44} className="shrink-0" />
            <h3 className={`font-[family-name:var(--font-display)] font-semibold text-fg ${kids ? "text-2xl" : "text-xl"}`}>{kids ? "Play the word game" : "Practice what you know"}</h3>
          </div>
          <p className="text-sm text-fg-2">{kids ? "Hear a word, tap its picture." : "Drills on the phrases from your scenes."}</p>
          {kids ? (
            <>
              <div className="flex-1" />
              <div>
                <Button variant="primary" className={BIG} onClick={() => onTab("practice")} data-testid="home-practice-go">
                  Play
                </Button>
              </div>
            </>
          ) : (
            <PracticeSetup languageId={language.id} onStart={onStartPractice} onMore={() => onTab("practice")} />
          )}
        </section>
      </div>

      {panel && (
        // The picker uses the page's full width (its grid of cards); the
        // cards above, and Customize, keep Home's reading width.
        <section
          ref={panelRef}
          className={`mx-auto flex w-full scroll-mt-[var(--below-bars)] flex-col gap-3 border-t border-line pt-5 ${panel === "scene" ? "" : "max-w-3xl"}`}
          aria-labelledby="home-panel-title"
          data-testid={`home-panel-${panel}`}
        >
          <div className="flex items-center justify-between gap-3">
            <h3 ref={headingRef} tabIndex={-1} id="home-panel-title" className="font-[family-name:var(--font-display)] text-xl font-semibold text-fg focus:outline-none">{panel === "scene" ? "Pick a scene" : "Adjust this scene"}</h3>
            <Button variant="ghost" onClick={() => onPanel(null)} data-testid="home-panel-close">
              Done
            </Button>
          </div>
          {children}
        </section>
      )}

      <nav className="mx-auto flex w-full max-w-3xl flex-wrap justify-center gap-x-5 gap-y-1 text-sm" aria-label="More">
        <button type="button" className={QUIET} onClick={() => onTab("library")}>
          {kids ? "Library" : "History and phrase bank"}
        </button>
        {kids ? (
          <button type="button" className={QUIET} onClick={() => onTab("stickers")}>
            Sticker book
          </button>
        ) : (
          <button type="button" className={QUIET} onClick={() => onTab("progress")}>
            Progress
          </button>
        )}
      </nav>

      {/* New accounts (made in the last 14 days, ld-4zj) are asked how it's
          going; everyone else finds Send feedback in the account menu. */}
      {newAccount && !kids && <NewHereFeedback learner={learner} language={language} />}
    </div>
  );
}

function NewHereFeedback({ learner, language }: { learner: LearnerInfo; language: LanguageInfo }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mx-auto w-full max-w-xl" data-testid="home-feedback">
      {open ? (
        <Card>
          <FeedbackForm page="home" mode={learner.mode} language={language} newAccount onDone={() => setOpen(false)} />
        </Card>
      ) : (
        <p className="text-center text-sm text-fg-3">
          New here? <button type="button" className={QUIET} onClick={() => setOpen(true)}>Tell us how it's going</button>
        </p>
      )}
    </section>
  );
}

/** Home's Mochi says the learner's own phrases, one at a time, in a speech
 *  bubble, with a hop each time (ld-o5a): the bank's 30 most recent with
 *  words, shuffled, a new one every few seconds, paused while the page is
 *  hidden or the bubble is hovered. One read of the bank, no call, nothing
 *  spoken. An empty bank: Mochi as before, no bubble. Reduced motion: no
 *  hop, and the phrase changes less often. Kept out of the screen reader's
 *  way (a phrase changing every few seconds is noise there). */
function MochiSays({ locale, languageId, kids }: { locale: string | null | undefined; languageId: string; kids: boolean }) {
  const [phrases, setPhrases] = useState<{ id: string; text: string; meaning: string | null; reading?: string }[]>([]);
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    listPhrases({ sort: "recent", limit: 30 }, ctrl.signal).then(
      (r) => {
        const words = r.phrases
          .filter((p) => p.text && !p.suspended)
          .map((p) => ({ id: p.id, text: p.text as string, meaning: p.meaning, ...(p.reading ? { reading: p.reading } : {}) }));
        for (let i = words.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [words[i], words[j]] = [words[j], words[i]];
        }
        setPhrases(words);
      },
      (e) => {
        if (!ctrl.signal.aborted) console.warn("[lingo-dojo] home phrases:", (e as Error).message);
      },
    );
    return () => ctrl.abort();
  }, [languageId]);
  useEffect(() => {
    if (phrases.length < 2 || held) return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = window.setInterval(() => {
      if (!document.hidden) setAt((n) => (n + 1) % phrases.length);
    }, calm ? 9000 : 4500);
    return () => window.clearInterval(t);
  }, [phrases.length, held]);
  const p = phrases.length ? phrases[at % phrases.length] : null;
  const size = kids ? 104 : 84;
  if (!p) return <Mochi size={size} mood="happy" />;
  return (
    <div className="flex flex-col items-center gap-1" data-testid="home-mochi-says">
      <div
        aria-hidden="true"
        // A fixed size, every phrase clamped to it: a bubble that grew and
        // shrank would move the greeting and both cards under the pointer.
        className="relative flex h-[5.25rem] w-[18rem] max-w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-line bg-panel px-4 py-1.5 text-center shadow-sm"
        // A mouse pauses it; a tap would never send the leave.
        onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
        onPointerLeave={() => setHeld(false)}
      >
        <span key={p.id} className="ld-pop block w-full">
          <span className="line-clamp-1 block text-lg font-medium text-accent" lang={locale ?? undefined}>
            <RubyText text={p.text} locale={locale} reading={p.reading ?? null} />
          </span>
          {/* Kids: the word alone; the meaning would answer the word game's by-ear question. */}
          {!kids && p.meaning && <span className="line-clamp-1 block text-sm text-fg-3">{p.meaning}</span>}
        </span>
        {/* The bubble's tail, pointing down at Mochi. */}
        <span className="absolute -bottom-[7px] left-1/2 size-3 -translate-x-1/2 rotate-45 border-r border-b border-line bg-panel" />
      </div>
      <span key={`m-${p.id}`} className="ld-hop inline-block">
        <Mochi size={size} mood="talking" title="Sensei Mochi, saying your phrases" />
      </span>
    </div>
  );
}

const BIG = "justify-center px-5 py-2.5 text-base";
const QUIET = "rounded-md text-sm text-fg-2 underline decoration-dotted underline-offset-4 hover:text-fg";

/** Home's Practice card for an adult (ld-o5a): the same choices as the
 *  Practice tab's start screen that matter before a session (the drill and
 *  how many cards; which way stays on the tab, More options), kept in the
 *  language's `practice` choice the tab reads, and Start practice. Laid out
 *  like the scene card beside it: what is waiting, the choices, the press.
 *  The waiting line is for the drill picked, so the two never disagree; a
 *  read that starts no generation (`practiceAsk`, `practiceLine`). */
function PracticeSetup({ languageId, onStart, onMore }: { languageId: string; onStart: () => void; onMore: () => void }) {
  const [prefs, setPrefs] = useState<PracticePrefs>(() => readPracticePrefs(readPref(languageId, "practice")));
  const choose = (change: Partial<PracticePrefs>) => {
    const next = { ...prefs, ...change };
    setPrefs(next);
    keepPref(languageId, "practice", JSON.stringify(next));
  };
  // The waiting line, for the drill and direction picked (how many cards
  // doesn't change the counts, so it doesn't read again). Kept with the key
  // it answers, so a stale one never shows and a failed read shows nothing
  // rather than "…" for good (PR #116 review).
  const askKey = `${prefs.mode}:${prefs.direction}`;
  const [read, setRead] = useState<{ key: string; line: string | null } | null>(null);
  useEffect(() => {
    const [mode, direction] = askKey.split(":");
    const ask = practiceAsk(JSON.stringify({ mode, direction }));
    if (!ask) return;
    const ctrl = new AbortController();
    practiceStats(ask.mode, ask.direction, ctrl.signal).then(
      (r) => setRead({ key: askKey, line: practiceLine(r.stats, ask.mode === "cloze" ? (r.cloze?.waiting ?? 0) : 0) }),
      (e) => {
        if (ctrl.signal.aborted) return;
        console.warn("[lingo-dojo] home practice counts:", (e as Error).message);
        setRead({ key: askKey, line: null });
      },
    );
    return () => ctrl.abort();
  }, [languageId, askKey]);
  const line = read?.key === askKey ? read.line : "…";
  // A round left going (kept across reloads, practiceRound.ts): Start
  // practice goes on with it, as the tab does, so the card says so rather
  // than seeming to start the choices shown.
  const [round] = useState(() => readRound(languageId));
  const roundLeft = round ? round.items.length - round.index : 0;
  const pictures = prefs.mode === "pictures";
  const hint = PRACTICE_MODES.find((m) => m.value === prefs.mode)?.hint ?? "";
  return (
    <>
      <div className="flex flex-1 flex-col gap-0.5 rounded-xl bg-raised px-3 py-2">
        <span className="text-xs tracking-wide text-fg-3 uppercase">{roundLeft > 0 ? "Going now" : "Ready now"}</span>
        {roundLeft > 0 ? (
          <span className="text-sm text-fg" data-testid="home-practice-line">
            A round you started: {roundLeft} card{roundLeft === 1 ? "" : "s"} to go. The choices below are for the next one.
          </span>
        ) : (
          !pictures && line && (
            <span className="text-sm text-fg" data-testid="home-practice-line">
              {line}
            </span>
          )
        )}
        <span className="text-sm text-fg-3">{hint}.</span>
      </div>
      <ChoiceRow
        label="Drill"
        testId="home-practice-mode"
        options={PRACTICE_MODES.map((m) => ({ value: m.value, label: m.label, title: m.hint }))}
        value={prefs.mode}
        onChange={(mode) => choose({ mode })}
      />
      {!pictures && (
        <ChoiceRow
          label="How many cards?"
          testId="home-practice-length"
          options={PRACTICE_LENGTHS.map((n) => ({ value: n, label: String(n) }))}
          value={prefs.length}
          onChange={(length) => choose({ length })}
        />
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button variant="primary" className={BIG} onClick={onStart} data-testid="home-practice-go">
          {roundLeft > 0 ? "Back to your practice" : pictures ? "Play pictures" : "Start practice"}
        </Button>
        <button type="button" className={QUIET} onClick={onMore} data-testid="home-practice-more">
          More options
        </button>
      </div>
    </>
  );
}

/** A row of choices in the scene card's minutes picker's look: a label and
 *  pills, one picked. */
function ChoiceRow<T extends string | number>({ label, options, value, onChange, testId }: { label: string; options: { value: T; label: string; title?: string }[]; value: T; onChange: (v: T) => void; testId: string }) {
  const labelId = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <span id={labelId} className="text-sm text-fg-2">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-1.5" data-testid={testId}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={on}
              title={o.title}
              onClick={() => onChange(o.value)}
              className={`rounded-full border px-3 py-1 text-sm tabular-nums transition-colors sm:px-2.5 sm:text-xs ${
                on ? "border-accent bg-accent-soft text-accent" : "border-line bg-panel text-fg-2 hover:border-line-strong"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
