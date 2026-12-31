import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PRACTICE_LENGTHS, PRACTICE_MODES, readPracticePrefs, startsOnArrival, type PracticePrefs, type UiMode } from "../practicePrefs";
import { ApiError, getPageLearner } from "../api";
import { keepPage } from "../keepPage";
import { clearRound, doneCard, readRound, writeRound, type DoneCard } from "../practiceRound";
import { keepPref, readPref } from "../prefs";
import { answerCard, flagCloze, overrideAnswer, phraseAudio, practiceQueue, practiceStats, transcribeAnswer } from "../practiceApi";
import { checksWordsHere, scorableText, scorePronunciation, scoresTonesHere } from "../pronunciationApi";
import { speakItProcessing } from "../../shared/tone-text.ts";
import { answerWords, recordedAnswer, wasEdited, type SentAnswer } from "../spokenAnswer";
import { startRecording, type MicProcessing, type Recording } from "../recorder";
import type {
  PracticeAnswerReply, PracticeAnswerRequest, PracticeItem, PracticeMode, PracticeRating, PracticeSentence, PracticeStatsReply, PracticeVerdict, PronunciationScoreReply,
} from "../types";
import { romanFor } from "../../shared/roman.ts";
import { RomanLine } from "./Roman";
import { MarkedText, RubyText, RubyToggle } from "./Ruby";
import PictureGameView from "./PictureGameView";
import { ToneScoreView } from "./ToneCheck";
import type { ScoreState } from "./useToneScore";
import { WordScoreView } from "./WordCheck";
import { useWordScore } from "./useWordScore";
import { useModelAudio, type ModelAudio } from "./useModelAudio";
import { Badge, Button, Card, inputClass } from "./ui";

/* Practice over the active language's phrase bank (docs/DATA.md §Practice
 * modes). A session is 5, 10 or 20 cards from what is due and what is new,
 * within the day's limits (20 new, 100 reviews; the day turns over at
 * 4 a.m. here). Four modes:
 *  - Flashcards: recognize (the words shown, type what they mean, or
 *    Reveal and grade yourself) and produce (the meaning shown, type the
 *    words), both ways or one. The answer side also shows the phrase used
 *    in a sentence when it has one (the fill-the-gap sentences: your own
 *    session lines first); a started session has one written for its
 *    cards without, for next time.
 *  - Listening: the phrase is played in your voice for the language, never
 *    shown; pick its meaning from four (or type the meaning or the words).
 *    The words, and their readings for Mandarin, appear only after.
 *  - Speak it: the meaning shown, say the words; what the recogniser heard
 *    is shown before it is checked, so a mishearing can be recorded again.
 *  - Fill the gap (cloze): a sentence with the phrase left out (from your
 *    own sessions when one fits, else written for practice) and its
 *    meaning as the hint; type or say the missing words. The gap shows no
 *    length, and its words travel only with the grade. A bad sentence can
 *    be flagged: it is never shown again.
 *  - Pictures: the picture game (PictureGameView, ld-318): hear a word,
 *    pick its picture; a tap is a review of its listen card. Not in Mixed.
 *  - Mixed: recognize as a flashcard, listen by ear, produce aloud (or,
 *    for a phrase with a sentence, every other time as a gap).
 * Every answer is graded by the server (a lenient match, then a model check
 * on a miss; a picked choice at once) and recorded; the grade can be
 * changed with Again / Hard / Good / Easy. */

const fine = "text-sm sm:text-xs";
const errText = (e: unknown) => (e instanceof ApiError ? e.message : String((e as Error)?.message || e));

const LENGTHS = PRACTICE_LENGTHS;
const MODES = PRACTICE_MODES;
/** The drill mode the counts and the queue are asked for: the picture game
 *  has its own; while it is picked the counts are read as flashcards (for
 *  the language's name and locale only). */
const drillMode = (m: UiMode): PracticeMode => (m === "pictures" ? "flashcards" : m);

/** How long Check waits for a speak-it answer's tone check (stage 3) before
 *  sending the answer without it (the grade then as it would be). */
const TONE_WAIT_MS = 2500;

const RATINGS: { value: PracticeRating; label: string; hint: string }[] = [
  { value: 1, label: "Again", hint: "Didn't know it: see it again soon" },
  { value: 2, label: "Hard", hint: "Got it, with effort" },
  { value: 3, label: "Good", hint: "Got it" },
  { value: 4, label: "Easy", hint: "Knew it at once: wait longer" },
];

const VERDICT: Record<PracticeVerdict, { label: string; tone: "accent" | "warn" | "err" | "neutral" }> = {
  exact: { label: "Correct", tone: "accent" },
  close: { label: "Almost", tone: "warn" },
  accepted: { label: "Accepted", tone: "accent" },
  wrong: { label: "Not quite", tone: "err" },
  self: { label: "Your grade", tone: "neutral" },
};

type Prefs = PracticePrefs;
const loadPrefs = (languageId: string): Prefs => readPracticePrefs(readPref(languageId, "practice"));

/** Home's Start practice (ld-o5a): `autoStart` asks this page to start a
 *  session as soon as its counts are in (or the picture game, once its
 *  status is), and `onAutoStarted` says it was taken, started or not (a
 *  round already going, a blocked setup: the page then shows why). */
interface AutoStart {
  autoStart?: boolean;
  onAutoStarted?: () => void;
}

export default function PracticeView({ autoStart = false, onAutoStarted }: AutoStart = {}) {
  // The language this page shows (App remounts on a switch).
  const [languageId] = useState(() => getPageLearner()?.languageId ?? "");
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(languageId));
  const [info, setInfo] = useState<PracticeStatsReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // The running session: its cards, where it is, what was answered.
  // Kept as it goes (src/practiceRound.ts), so a reload goes on from the
  // card it was at.
  const [kept] = useState(() => readRound(languageId));
  const [items, setItems] = useState<PracticeItem[] | null>(kept?.items ?? null);
  const [index, setIndex] = useState(kept?.index ?? 0);
  const [done, setDone] = useState<DoneCard[]>(kept?.done ?? []);
  const [reload, setReload] = useState(0);

  const choosePrefs = (change: Partial<Prefs>) => {
    // A choice made here is the learner's own: Home's start request, if
    // still held, is dropped (it was for the choices Home showed).
    arrival.current = false;
    const next = { ...prefs, ...change };
    setPrefs(next);
    keepPref(languageId, "practice", JSON.stringify(next));
  };

  const going = items !== null && index < items.length;
  useEffect(() => {
    if (going && items) writeRound(languageId, { items, index, done });
    else clearRound(languageId);
  }, [languageId, going, items, index, done]);
  useEffect(() => {
    keepPage("practice", going);
    return () => keepPage("practice", false);
  }, [going]);

  // The counts, whenever the start screen shows (and after a session), for
  // the mode picked: a phrase with several cards due counts once. A round
  // picked up after a reload needs them too: they carry the language its
  // cards are read in (asked again at the next card, if that failed).
  const inRound = items !== null;
  const wanted = !inRound || !info;
  const askedAt = inRound ? index : 0;
  useEffect(() => {
    if (!wanted) return;
    const ctrl = new AbortController();
    // After any answer still on its way (End during a speak-it check sends
    // the card's answer as the session closes), so the counts include it;
    // a hung one holds them up at most ANSWER_WAIT_MS.
    let timer: ReturnType<typeof setTimeout> | undefined;
    Promise.race([Promise.allSettled([...answersInFlight]), new Promise((r) => (timer = setTimeout(r, ANSWER_WAIT_MS)))])
      .finally(() => clearTimeout(timer))
      .then(() => practiceStats(drillMode(prefs.mode), prefs.direction, ctrl.signal))
      .then(
      (r) => {
        setInfo(r);
        setError(null);
      },
      (e) => {
        if (!ctrl.signal.aborted) setError(errText(e));
      },
    );
    return () => ctrl.abort();
  }, [wanted, askedAt, inRound, reload, prefs.mode, prefs.direction]);

  // Sentences being written for a started session: ask for the counts
  // again shortly, so they (and Start) catch up when they are in. The
  // counts never start a call: only Start does.
  const writing = !items && !!info?.cloze?.writing;
  useEffect(() => {
    if (!writing) return;
    const t = setTimeout(() => setReload((n) => n + 1), 4000);
    return () => clearTimeout(t);
  }, [writing, info]);

  async function start() {
    setLoading(true);
    setError(null);
    try {
      const r = await practiceQueue(prefs.length, drillMode(prefs.mode), prefs.direction);
      // The queue doesn't check the voice setup: keep what the counts said.
      setInfo((was) => ({ ...r, setup: r.setup ?? was?.setup ?? null }));
      if (!r.items.length) {
        setError(
          r.cloze?.writing
            ? "No sentence is ready yet: they are being written now. Start again in a moment."
            : prefs.mode === "cloze" && r.cloze && !r.cloze.writable
              ? "No gap card is ready: this language gets them only from lines of your own sessions."
              : prefs.mode === "cloze" && r.cloze?.limited
                ? "No sentence is ready, and today's sentences for this language are written: more tomorrow."
                : "Nothing to practise right now in this mode: no card is due, and no new one is left for today.",
        );
        return;
      }
      setItems(r.items);
      setIndex(0);
      setDone([]);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }

  // Home's Start practice. The page takes the request as it mounts (App's
  // flag never outlives this one visit: PR #116 review) and holds it here
  // until the counts are in; then it starts only when that would get cards
  // (`startsOnArrival`). Dropped, never acted on later, when a round is
  // already going (a reload's: gone on with), the counts fail, or a choice
  // is changed on the page. The picture game takes it through
  // `takeArrival` once its own status is in.
  const arrival = useRef(autoStart);
  useEffect(() => {
    if (autoStart) onAutoStarted?.();
    // Once, on mount: the request is this visit's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const takeArrival = () => {
    const was = arrival.current;
    arrival.current = false;
    return was;
  };
  const s0 = info?.stats;
  const blockedNow = (prefs.mode === "listening" && !!info?.setup?.audio) || (prefs.mode === "speak" && !!info?.setup?.speech);
  useEffect(() => {
    if (!arrival.current) return;
    if (going || error) {
      arrival.current = false;
      return;
    }
    if (prefs.mode === "pictures" || !s0 || loading) return;
    arrival.current = false;
    if (startsOnArrival({ mode: prefs.mode, ready: s0.ready, blocked: blockedNow, clozeWaiting: info?.cloze?.waiting ?? 0, clozeHeld: !!(info?.cloze?.limited || info?.cloze?.writing) })) void start();
    // start() reads the current prefs; it is not a dependency to rerun on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s0, going, loading, blockedNow, prefs.mode, error]);

  const languageName = info ? info.language.targetVariant || info.language.targetLanguage : "";
  const nativeName = info?.language.nativeLanguage || "English";
  // The profile's locale, as the phrase bank uses: it picks the reading
  // aids (pinyin/zhuyin for Mandarin) and their remembered setting.
  const locale = info?.language.locale ?? null;

  if (going && !info && !error) {
    return (
      <p className="text-sm text-fg-3" role="status" data-testid="practice-restoring">
        Picking up your round…
      </p>
    );
  }
  if (items && index < items.length) {
    const item = items[index];
    return (
      <Session
        key={`${item.phraseId}:${item.skill}:${index}`}
        item={item}
        position={index + 1}
        total={items.length}
        languageName={languageName}
        nativeName={nativeName}
        locale={locale}
        speechProblem={info?.setup?.speech ?? null}
        onAnswered={(answered) => {
          // The grade is showing: a reload now goes on from the next card
          // (this one's answer is recorded).
          writeRound(languageId, { items, index: index + 1, done: [...done, doneCard(item, answered)] });
        }}
        onNext={(answered) => {
          if (answered) setDone((d) => [...d, doneCard(item, answered)]);
          setIndex((i) => i + 1);
        }}
        onQuit={() => {
          setItems(null);
          setReload((n) => n + 1);
        }}
      />
    );
  }

  if (items) {
    return (
      <Summary
        done={done}
        locale={locale}
        onAgain={() => void start()}
        onClose={() => {
          setItems(null);
          setReload((n) => n + 1);
        }}
        busy={loading}
        error={error}
      />
    );
  }

  const s = info?.stats;
  // What the mode needs that this setup can't give, said before a session
  // rather than card by card. Listening or speak-it alone can't start;
  // mixed can (its flashcards still work, and a card that can't be played
  // can be skipped).
  const setup = info?.setup;
  const needsAudio = prefs.mode === "listening" || prefs.mode === "mixed";
  const needsSpeech = prefs.mode === "speak" || prefs.mode === "mixed";
  const setupProblems = [
    ...(needsAudio && setup?.audio ? [`Listening can't play phrases: ${setup.audio.replace(/\.\s*$/, "")}.`] : []),
    ...(needsSpeech && setup?.speech ? [`Speak-it can't hear answers: ${setup.speech.replace(/\.\s*$/, "")}.`] : []),
  ];
  const blocked = (prefs.mode === "listening" && !!setup?.audio) || (prefs.mode === "speak" && !!setup?.speech);
  const header = (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-fg">Practice{languageName ? ` · ${languageName}` : ""}</h2>
      <span className={`${fine} text-fg-3`}>Drills from your phrase bank</span>
      <RubyToggle locale={locale} className="ml-auto" />
    </div>
  );
  const modeChips = (
    <>
      <legend className={`${fine} mb-1 font-medium text-fg-2`}>Mode</legend>
      <div role="group" aria-label="Mode" className="flex flex-wrap gap-1">
        {MODES.map((m) => (
          <Chip key={m.value} on={prefs.mode === m.value} title={m.hint} onClick={() => choosePrefs({ mode: m.value })}>
            {m.label}
          </Chip>
        ))}
      </div>
      <p className={`${fine} text-fg-3`}>{MODES.find((m) => m.value === prefs.mode)?.hint}</p>
    </>
  );
  // The picture game is a screen of its own (its counts, rounds and end),
  // with the same heading and mode chips, so the mode can be changed back.
  if (prefs.mode === "pictures") {
    return (
      <PictureGameView
        header={header}
        modePicker={<fieldset className="flex flex-col gap-1.5">{modeChips}</fieldset>}
        locale={locale}
        lang={locale ?? undefined}
        takeArrival={takeArrival}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3" data-testid="practice">
      {header}
      <Card className="flex flex-col gap-4">
        {s ? (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="practice-stats">
            <Stat label="Due now" value={s.due} />
            <Stat label="New to learn" value={s.new} />
            <Stat label="New today" value={`${s.done.new} / ${s.limits.new}`} />
            <Stat label="Reviews today" value={`${s.done.reviews} / ${s.limits.reviews}`} />
          </dl>
        ) : (
          !error && <p className="text-sm text-fg-3">Loading…</p>
        )}
        <fieldset className="flex flex-col gap-1.5">
          {modeChips}
          {(prefs.mode === "cloze" || prefs.mode === "mixed") && info?.cloze && !info.cloze.writable && (
            <p className={`${fine} text-fg-2`} role="status" data-testid="practice-cloze-unwritten">
              No gap sentences are written for {languageName || "this language"} yet (its words take endings, so a saved phrase rarely fits a sentence as it is). Lines from your own
              sessions still make gap cards.
            </p>
          )}
          {prefs.mode === "cloze" && info?.cloze?.writable && (info.cloze.writing || info.cloze.waiting > 0) && (
            <p className={`${fine} text-fg-2`} role="status" data-testid="practice-cloze-waiting">
              {info.cloze.writing
                ? "Writing practice sentences for your next session…"
                : info.cloze.limited
                  ? `${info.cloze.waiting} phrase${info.cloze.waiting === 1 ? " has" : "s have"} no sentence yet, and today's sentences for this language are written: more tomorrow.`
                  : `${info.cloze.waiting} phrase${info.cloze.waiting === 1 ? " has" : "s have"} no sentence yet: starting a session writes them for its cards.`}
            </p>
          )}
          {needsAudio && !setup?.audio && setup?.audioNote && (
            <p className="rounded-md bg-warn-soft p-3 text-sm text-fg" role="status" data-testid="practice-voice-note">
              {setup.audioNote}.
            </p>
          )}
          {setupProblems.length > 0 && (
            <div className="rounded-md bg-warn-soft p-3 text-sm text-fg" role="status" data-testid="practice-setup">
              {setupProblems.map((p) => (
                <p key={p}>{p}</p>
              ))}
              <p className={`${fine} mt-1 text-fg-2`}>The voice provider and speech-to-text are chosen in the voice settings (the menu under your picture, then Voice settings) (with no voice picked, a default one speaks).</p>
            </div>
          )}
        </fieldset>
        <fieldset className="flex flex-col gap-1.5">
          <legend className={`${fine} mb-1 font-medium text-fg-2`}>How many cards</legend>
          <div role="group" aria-label="Session length" className="flex gap-1">
            {LENGTHS.map((n) => (
              <Chip key={n} on={prefs.length === n} onClick={() => choosePrefs({ length: n })}>
                {n}
              </Chip>
            ))}
          </div>
        </fieldset>
        {prefs.mode === "flashcards" && (
          <fieldset className="flex flex-col gap-1.5">
            <legend className={`${fine} mb-1 font-medium text-fg-2`}>Which way</legend>
            <div role="group" aria-label="Direction" className="flex flex-wrap gap-1">
              <Chip on={prefs.direction === "mixed"} onClick={() => choosePrefs({ direction: "mixed" })}>
                Both ways
              </Chip>
              <Chip on={prefs.direction === "recognize"} onClick={() => choosePrefs({ direction: "recognize" })}>
                {languageName || "Target"} → {nativeName}
              </Chip>
              <Chip on={prefs.direction === "produce"} onClick={() => choosePrefs({ direction: "produce" })}>
                {nativeName} → {languageName || "target"}
              </Chip>
            </div>
          </fieldset>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={() => void start()} disabled={loading || !s || blocked}>
            {loading ? "Starting…" : "Start"}
          </Button>
          {s && (
            <span className={`${fine} text-fg-3`}>
              {s.ready === 0
                ? prefs.mode === "cloze" && (info?.cloze?.waiting ?? 0) > 0
                  ? "No sentence is ready yet."
                  : s.due + s.new === 0
                  ? "Your bank has nothing to practise yet: words from your sessions, and phrases you star or add, show up here."
                  : s.due > 0
                    ? "Today's limit is reached. The day's limits reset at 4 a.m."
                    : s.left.new === 0
                      ? "Nothing is due right now, and today's new cards are done (more after 4 a.m.). Cards you missed come back within minutes."
                      : "Nothing is due right now."
                : `${s.ready} card${s.ready === 1 ? "" : "s"} ready`}
            </span>
          )}
        </div>
        {error && (
          <p className="rounded-md bg-err-soft p-3 text-sm text-err" role="alert">
            {error}
          </p>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex flex-col">
      <dt className={`${fine} text-fg-3`}>{label}</dt>
      <dd className="font-[family-name:var(--font-display)] text-xl font-semibold text-fg tabular-nums">{value}</dd>
    </div>
  );
}

function Chip({ on, onClick, title, children }: { on: boolean; onClick: () => void; title?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-sm ${on ? "border-accent bg-accent-soft text-accent" : "border-line text-fg-2 hover:bg-raised"}`}
    >
      {children}
    </button>
  );
}

/* --------------------------------- one card -------------------------------- */

type SubmitBody = Pick<PracticeAnswerRequest, "answer" | "choice" | "reveal" | "rating" | "drill" | "spoken">;

/** Answers sent and not yet answered, page-wide: the start screen's counts
 *  wait for them, at most ANSWER_WAIT_MS. */
const answersInFlight = new Set<Promise<unknown>>();
const ANSWER_WAIT_MS = 4000;

/**
 * One card's answer: its submit id (a resend of it, a double click or a
 * retry after a lost reply, is the same submit, and the server answers it
 * with the review it already recorded), the time it was shown, the grade
 * and an override. The session keys each card, so this is per card.
 */
function useAnswer(item: PracticeItem) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PracticeAnswerReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);
  const [submitId] = useState(() => crypto.randomUUID());
  // The last answer sent: Skip resends it first (same submit id), since a
  // reply lost on the way back may hide an answer the server recorded,
  // a tone miss among them, with its "I said it right".
  const lastBody = useRef<SubmitBody | null>(null);

  async function submit(body: SubmitBody): Promise<boolean> {
    if (busy) return false;
    lastBody.current = body;
    setBusy(true);
    setError(null);
    try {
      const sent = answerCard({
        phraseId: item.phraseId, skill: item.skill, drill: item.drill, version: item.version, revision: item.revision, submitId,
        // A cloze answer names the sentence it was shown.
        ...(item.drill === "cloze" && item.cloze && (body.drill ?? item.drill) === "cloze" ? { clozeId: item.cloze.id } : {}),
        durationMs: Date.now() - shownAt.current, ...body,
      });
      answersInFlight.add(sent);
      try {
        setResult(await sent);
      } finally {
        answersInFlight.delete(sent);
      }
      return true;
    } catch (e) {
      setError(errText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Send the last answer again; false when there was none or it failed. */
  async function resend(): Promise<boolean> {
    return lastBody.current ? submit(lastBody.current) : false;
  }

  async function regrade(rating: PracticeRating) {
    if (!result || busy || rating === result.review.rating) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await overrideAnswer(result.review.id, rating));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return { busy, result, error, setError, submit, resend, regrade, submitId };
}

type Answer = ReturnType<typeof useAnswer>;

interface CardProps {
  item: PracticeItem;
  languageName: string;
  nativeName: string;
  locale: string | null;
  /** Why answers can't be said aloud here (no speech-to-text key), or null. */
  speechProblem: string | null;
  answer: Answer;
  last: boolean;
  onNext: (answered: PracticeAnswerReply | null) => void;
}

/** The session's frame (progress, End) around the card of its drill. */
function Session({
  item,
  position,
  total,
  onQuit,
  onAnswered,
  ...rest
}: Omit<CardProps, "answer" | "last"> & { position: number; total: number; onQuit: () => void; onAnswered: (answered: PracticeAnswerReply) => void }) {
  const answer = useAnswer(item);
  // The answer (or a changed grade) is in, its result on screen.
  const answeredRef = useRef(onAnswered);
  useEffect(() => {
    answeredRef.current = onAnswered;
  });
  useEffect(() => {
    if (answer.result) answeredRef.current(answer.result);
  }, [answer.result]);
  const props: CardProps = { item, answer, last: position === total, ...rest };
  // False once this card is gone (End, then maybe a new session): a Skip
  // whose resend fails after that must not move the new session on.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return (
    <div className="flex flex-col gap-3" data-testid="practice-session">
      <div className="flex items-center gap-3">
        <span className={`${fine} text-fg-3 tabular-nums`} data-testid="practice-progress">
          {position} / {total}
        </span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised" aria-hidden="true">
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${((position - 1) / total) * 100}%` }} />
        </div>
        <RubyToggle locale={rest.locale} />
        <Button variant="ghost" className="px-2 py-1 text-sm" onClick={onQuit}>
          End
        </Button>
      </div>
      <Card className="flex flex-col gap-4" data-testid={`practice-card-${item.drill === "flashcard" ? item.skill : item.drill}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={item.kind === "new" ? "accent" : "neutral"}>{item.kind === "new" ? "New" : "Review"}</Badge>
          <span className={`${fine} text-fg-3`}>{drillLabel(item, rest.languageName, rest.nativeName)}</span>
          {item.starred && <span className={`${fine} text-fg-3`} aria-label="starred">★</span>}
        </div>
        {item.drill === "listening" ? (
          <ListeningCard {...props} />
        ) : item.drill === "speak" ? (
          <SpeakCard {...props} />
        ) : item.drill === "cloze" ? (
          <ClozeCard {...props} />
        ) : (
          <FlashCard {...props} />
        )}
        {answer.error && (
          <div className="flex flex-col gap-2 rounded-md bg-err-soft p-3 text-sm text-err" role="alert">
            <p>{answer.error}</p>
            <div>
              {/* Only before an answer is recorded: after one (a failed
                  override), Next keeps it in the summary. A failed answer is
                  sent once more first: if it lands (or was recorded and its
                  reply lost), its result shows instead of skipping. */}
              {!answer.result && (
                <Button
                  disabled={answer.busy}
                  onClick={async () => {
                    if (!(await answer.resend()) && here.current) rest.onNext(null);
                  }}
                >
                  Skip this card
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function drillLabel(item: PracticeItem, languageName: string, nativeName: string): string {
  const target = languageName || "Target";
  if (item.drill === "listening") return `Listening · ${target} → ${nativeName}`;
  if (item.drill === "speak") return `Speak it · ${nativeName} → ${target}`;
  if (item.drill === "cloze") return `Fill the gap · ${item.cloze?.origin === "example" ? "from one of your sessions" : target}`;
  return item.skill === "recognize" ? `${target} → ${nativeName}` : `${nativeName} → ${target}`;
}

/** The typed answer box: Check, and the drill's other way out. */
function TypedAnswer({
  label,
  lang,
  busy,
  onCheck,
  children,
}: {
  label: string;
  lang?: string;
  busy: boolean;
  onCheck: (answer: string) => void;
  children?: ReactNode;
}) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  function check(e: FormEvent) {
    e.preventDefault();
    onCheck(value);
  }
  return (
    <form onSubmit={check} className="flex flex-col gap-2">
      <label className={`${fine} text-fg-2`} htmlFor="practice-answer">
        {label}
      </label>
      <input
        id="practice-answer"
        ref={inputRef}
        className={inputClass}
        value={value}
        maxLength={300}
        autoFocus
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        lang={lang}
        onChange={(e) => setValue(e.target.value)}
        disabled={busy}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy || !value.trim()}>
          {busy ? "Checking…" : "Check"}
        </Button>
        {children}
      </div>
    </form>
  );
}

/**
 * A flashcard: the prompt, the answer box, then the grade. A recognize
 * card can be revealed instead (then the learner grades it); a produce
 * card has "I don't know" (an empty answer: Again). The answer side (the
 * reveal, or the grade) also shows the phrase in a sentence when the card
 * carries one: never before, as it holds the words a produce card asks for.
 */
function FlashCard({ item, languageName, nativeName, locale, answer, last, onNext }: CardProps) {
  const recognize = item.skill === "recognize";
  const [revealed, setRevealed] = useState(false);
  // Kept here, not in the sentence: a flag on the reveal holds through the grade.
  const flag = useFlag();
  // Fetched only on the result's Play (a miss spends TTS credits).
  const phrasePlayer = useModelAudio(item.phraseId);
  const { busy, result } = answer;
  const sentence = item.sentence && <CardSentence sentence={item.sentence} locale={locale} lang={item.lang || undefined} flag={flag} busy={busy} />;
  // Readings go over the target words only where they are already shown:
  // a recognize card's prompt and the answer once it is out. A produce
  // card's prompt is the meaning, so nothing there gives the answer away.
  const prompt = recognize ? <RubyText text={item.text} locale={locale} reading={item.reading} /> : item.meaning;
  return (
    <>
      <p className="font-[family-name:var(--font-display)] text-2xl font-semibold break-words text-fg sm:text-3xl" lang={recognize ? item.lang || undefined : undefined} data-testid="practice-prompt">
        {prompt}
      </p>
      {!result && !revealed && (
        <TypedAnswer
          label={recognize ? `What does it mean in ${nativeName}?` : `Say it in ${languageName || "the language you're learning"}`}
          lang={recognize ? undefined : item.lang || undefined}
          busy={busy}
          onCheck={(a) => void answer.submit({ answer: a })}
        >
          {recognize ? (
            <Button onClick={() => setRevealed(true)} disabled={busy}>
              Reveal
            </Button>
          ) : (
            <Button onClick={() => void answer.submit({ answer: "" })} disabled={busy}>
              I don't know
            </Button>
          )}
        </TypedAnswer>
      )}
      {revealed && !result && (
        <div className="flex flex-col gap-3">
          <p className="text-lg text-fg" data-testid="practice-expected">
            {item.meaning}
          </p>
          {sentence}
          <p className={`${fine} text-fg-2`}>How well did you know it?</p>
          <RatingRow current={null} busy={busy} focusFirst onPick={(r) => void answer.submit({ reveal: true, rating: r })} />
        </div>
      )}
      {result && <Result result={result} item={item} locale={locale} answer={answer} last={last} onNext={onNext} extra={sentence} play={phrasePlayer} />}
    </>
  );
}

/** Flagging a bad sentence (POST /api/practice/cloze/:id/flag): it is
 *  never shown again. Nothing is recorded for the card. */
function useFlag() {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  async function flag(id: string) {
    if (state !== "idle") return;
    setState("busy");
    setError(null);
    try {
      await flagCloze(id);
      setState("done");
    } catch (e) {
      setError(errText(e));
      setState("idle");
    }
  }
  return { state, error, flag };
}

/** A flashcard's phrase in a sentence, quiet under the meaning: its words
 *  marked as a filled gap is, readings as the Readings switch says, and
 *  where it came from when it is one of the learner's own session lines,
 *  then what it means, quieter still, when there is a translation (only
 *  ever on the answer side, like the sentence). Flagged, it goes (and isn't shown again anywhere). */
function CardSentence({ sentence, locale, lang, flag, busy }: { sentence: PracticeSentence; locale: string | null; lang?: string; flag: ReturnType<typeof useFlag>; busy: boolean }) {
  if (flag.state === "done") {
    return (
      <p className={`${fine} text-fg-2`} role="status" data-testid="practice-sentence-flagged">
        Flagged: this sentence won't be shown again.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1" data-testid="practice-sentence">
      <div className="flex flex-wrap items-center gap-x-2">
        <span className={`${fine} text-fg-3`}>
          In a sentence
          {sentence.origin === "example" && <span data-testid="practice-sentence-origin"> · from one of your sessions</span>}
        </span>
        <Button variant="ghost" className="ml-auto px-2 py-0.5 text-sm sm:text-xs" disabled={flag.state === "busy" || busy} onClick={() => void flag.flag(sentence.id)} data-testid="practice-sentence-flag">
          {flag.state === "busy" ? "Flagging…" : "Bad sentence?"}
        </Button>
      </div>
      <p className="text-base leading-relaxed break-words text-fg" lang={lang} dir="auto" data-testid="practice-sentence-text">
        <MarkedText before={sentence.before} marked={sentence.blank} after={sentence.after} locale={locale} markClassName="rounded bg-accent-soft px-1 text-accent" />
      </p>
      {sentence.translation && (
        <p className={`${fine} break-words text-fg-3`} dir="auto" data-testid="practice-sentence-translation">
          {sentence.translation}
        </p>
      )}
      {flag.error && (
        <p className="text-sm text-err" role="alert">
          {flag.error}
        </p>
      )}
    </div>
  );
}

/** Playback speeds for the listening drill. The browser slows the clip and
 *  keeps its pitch (`preservesPitch`), so tones stay recognisable. */
const PLAY_SPEEDS = [1, 0.75, 0.5] as const;

function savedSpeed(): number {
  const n = Number(readPref(getPageLearner()?.languageId ?? "", "practice-speed"));
  return (PLAY_SPEEDS as readonly number[]).includes(n) ? n : 1;
}

/**
 * Plays a phrase from /api/practice/audio (cached by the server, so the
 * replay and the next session cost nothing). Fetched once per card; the
 * first play starts by itself when the browser lets it.
 */
function usePhraseAudio(phraseId: string) {
  const [ready, setReady] = useState(false);
  // Kept across cards (a learner who needs it slow needs it every time).
  const [speed, setSpeedState] = useState(savedSpeed);
  const speedRef = useRef(speed);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    let made: string | null = null;
    let el: HTMLAudioElement | null = null;
    phraseAudio(phraseId, ctrl.signal).then(
      ({ blob }) => {
        // The card went while the audio came: nothing to play, no URL to leak.
        if (ctrl.signal.aborted) return;
        made = URL.createObjectURL(blob);
        el = new Audio(made);
        el.preservesPitch = true;
        el.playbackRate = speedRef.current;
        el.onplay = () => setPlaying(true);
        el.onended = el.onpause = () => setPlaying(false);
        audioRef.current = el;
        setReady(true);
        // The first play; a browser that wants a gesture first leaves it
        // to the Replay button.
        el.play().catch(() => setPlaying(false));
      },
      (e) => {
        if (!ctrl.signal.aborted) setError(errText(e));
      },
    );
    return () => {
      ctrl.abort();
      el?.pause();
      if (made) URL.revokeObjectURL(made);
    };
  }, [phraseId]);
  function play() {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = 0;
    a.play().catch(() => setPlaying(false));
  }
  function setSpeed(n: number) {
    speedRef.current = n;
    setSpeedState(n);
    if (audioRef.current) audioRef.current.playbackRate = n;
    keepPref(getPageLearner()?.languageId ?? "", "practice-speed", String(n));
  }
  return { ready, error, playing, play, speed, setSpeed };
}

function SpeedPicker({ audio }: { audio: ReturnType<typeof usePhraseAudio> }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Playback speed" data-testid="practice-speed">
      {PLAY_SPEEDS.map((n) => (
        <Button key={n} onClick={() => audio.setSpeed(n)} aria-pressed={audio.speed === n} className={audio.speed === n ? "ring-2 ring-accent" : undefined} data-testid={`practice-speed-${n}`}>
          {n}x
        </Button>
      ))}
    </div>
  );
}

function PlayButton({ audio, label }: { audio: ReturnType<typeof usePhraseAudio>; label: string }) {
  return (
    <Button onClick={audio.play} disabled={!audio.ready} aria-label={label} data-testid="practice-play">
      <span aria-hidden="true">{audio.playing ? "🔊" : "▶"}</span> {audio.ready ? label : audio.error ? "No audio" : "Loading audio…"}
    </Button>
  );
}

/**
 * The listening drill: the phrase is heard, never shown; the learner picks
 * its meaning from the choices (or types the meaning, or the words). The
 * words and their readings appear with the grade.
 */
function ListeningCard({ item, nativeName, locale, answer, last, onNext }: CardProps) {
  const audio = usePhraseAudio(item.phraseId);
  const [typing, setTyping] = useState(!item.choices);
  const { busy, result } = answer;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-[family-name:var(--font-display)] text-xl font-semibold text-fg" data-testid="practice-prompt">
          Listen
        </p>
        <PlayButton audio={audio} label={result ? "Play again" : "Replay"} />
        <SpeedPicker audio={audio} />
      </div>
      {audio.error && !result && (
        // Nothing heard is nothing to answer: no choices, no typing, no
        // "I don't know" (that would record a lapse). Skip records nothing.
        <div className="flex flex-col gap-2 rounded-md bg-err-soft p-3 text-sm text-err" role="alert" data-testid="practice-audio-error">
          <p>The phrase couldn't be played: {audio.error}</p>
          <p className="text-fg-2">The voice and its provider are chosen in the voice settings (the menu under your picture, then Voice settings). Nothing is recorded for this card.</p>
          <div>
            <Button onClick={() => onNext(null)} data-testid="practice-skip">
              Skip this card
            </Button>
          </div>
        </div>
      )}
      {!result && !audio.error && !typing && item.choices && (
        <div className="flex flex-col gap-2">
          <p className={`${fine} text-fg-2`}>What does it mean?</p>
          <div role="group" aria-label="Meanings" className="grid grid-cols-1 gap-1.5 sm:grid-cols-2" data-testid="practice-choices">
            {item.choices.map((c) => (
              <Button key={c} className="justify-start text-left break-words whitespace-normal" disabled={busy || !audio.ready} onClick={() => void answer.submit({ choice: c })}>
                {c}
              </Button>
            ))}
          </div>
          <div>
            <Button variant="ghost" className="px-2 py-1 text-sm" onClick={() => setTyping(true)} disabled={busy}>
              Type it instead
            </Button>
          </div>
        </div>
      )}
      {!result && !audio.error && typing && (
        <TypedAnswer label={`What did you hear? Type what it means in ${nativeName}, or the words.`} busy={busy || !audio.ready} onCheck={(a) => void answer.submit({ answer: a })}>
          <Button onClick={() => void answer.submit({ answer: "" })} disabled={busy || !audio.ready}>
            I don't know
          </Button>
        </TypedAnswer>
      )}
      {result && <Result result={result} item={item} locale={locale} answer={answer} last={last} onNext={onNext} how={typing ? "wrote" : "picked"} />}
    </>
  );
}

type RecState =
  | { step: "idle" }
  | { step: "opening" }
  | { step: "recording"; rec: Recording; level: number }
  | { step: "hearing" }
  // The recording stays with what was heard: speak-it checks its tones
  // when Check is pressed, before the answer is sent (stage 3), and
  // nothing keeps it after.
  | { step: "heard"; text: string; wav: Blob };

/** Why the microphone couldn't start, in words a learner can act on. */
function micError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "The microphone is blocked for this page. Allow it in the browser's site settings, or type your answer instead.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found. Plug one in, or type your answer instead.";
  if (!navigator.mediaDevices?.getUserMedia) return "This browser can't record here (it needs https or localhost). Type your answer instead.";
  return `The microphone couldn't start (${errText(e)}). Type your answer instead.`;
}

/**
 * A spoken answer: record (stop on a pause or by hand), transcribe with no
 * hint of the expected answer, and hold what was heard until the card's
 * Check sends it. A blocked microphone, an empty recording or a failed
 * transcription is a `problem`, never an answer. Speak-it and a cloze said
 * aloud share it. `processing` is "pitch" only where the recording will
 * also be checked for tones (recorder.ts MicProcessing).
 */
function useSpokenAnswer(answer: Answer, processing: MicProcessing) {
  const [state, setState] = useState<RecState>({ step: "idle" });
  const [problem, setProblem] = useState<string | null>(null);
  const recRef = useRef<Recording | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);
  // Bumped when the card goes: anything awaited across it (the microphone
  // opening, a recording being read) sees it changed and lets go instead of
  // recording, or paying for a transcription, for a card no longer there.
  const genRef = useRef(0);
  // True while the microphone is opening (the permission prompt can be up):
  // a second Record then must not open a second one.
  const openingRef = useRef(false);
  // Leaving the card (Next, End, another tab) lets go of the microphone
  // and any transcription still running.
  useEffect(
    () => () => {
      genRef.current++;
      recRef.current?.cancel();
      recRef.current = null;
      ctrlRef.current?.abort();
    },
    [],
  );

  async function record() {
    if (recRef.current || openingRef.current) return;
    setProblem(null);
    answer.setError(null);
    const gen = genRef.current;
    openingRef.current = true;
    setState({ step: "opening" });
    let mine: Recording | null = null;
    try {
      mine = await startRecording({
        processing,
        silenceMs: 1500,
        maxMs: 20_000,
        idleMs: 10_000,
        onLevel: (level) => setState((s) => (s.step === "recording" ? { ...s, level } : s)),
        // Only the recording that is current may end it.
        onAutoStop: () => {
          if (mine && recRef.current === mine) void stop();
        },
      });
      if (gen !== genRef.current) {
        // The card went while the microphone opened: close it at once.
        mine.cancel();
        return;
      }
      recRef.current = mine;
      setState({ step: "recording", rec: mine, level: 0 });
    } catch (e) {
      if (gen !== genRef.current) return;
      setProblem(micError(e));
      setState({ step: "idle" });
    } finally {
      openingRef.current = false;
    }
  }

  async function stop() {
    const rec = recRef.current;
    if (!rec) return;
    recRef.current = null;
    const gen = genRef.current;
    setState({ step: "hearing" });
    let wav: Blob | null;
    try {
      ({ wav } = await rec.stop());
    } catch (e) {
      if (gen !== genRef.current) return;
      setProblem(`The recording couldn't be read (${errText(e)}). Try again.`);
      setState({ step: "idle" });
      return;
    }
    // Gone while the recording was read: no transcription for it.
    if (gen !== genRef.current) return;
    if (!wav) {
      setProblem("Nothing was recorded. Press Record, say it, then stop.");
      setState({ step: "idle" });
      return;
    }
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    try {
      const { text } = await transcribeAnswer(wav, ctrl.signal);
      if (!text) {
        setProblem("Nothing was heard. Try again a little closer to the microphone.");
        setState({ step: "idle" });
      } else setState({ step: "heard", text, wav });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setProblem(`Your answer couldn't be transcribed: ${errText(e)}. Nothing was recorded; try again or type it.`);
      setState({ step: "idle" });
    }
  }

  /** Back to nothing recorded (a recording going on is dropped). */
  function reset() {
    genRef.current++;
    recRef.current?.cancel();
    recRef.current = null;
    ctrlRef.current?.abort();
    setProblem(null);
    setState({ step: "idle" });
  }

  return { state, problem, record, stop, reset };
}

type Spoken = ReturnType<typeof useSpokenAnswer>;

/** Record / Stop with a level meter, and what was heard, editable, with
 *  Check and Record again. `extra` goes beside Record (the drill's other
 *  ways out). */
function SpokenControls({
  spoken,
  busy,
  lang,
  onCheck,
  editedNote,
  extra,
}: {
  spoken: Spoken;
  busy: boolean;
  lang?: string;
  /** Said under the box once the words are changed. */
  editedNote?: string;
  onCheck: (heard: string, wav: Blob, edited: boolean) => void;
  extra?: ReactNode;
}) {
  const { state, problem } = spoken;
  return (
    <>
      {state.step === "heard" ? (
        <HeardAnswer state={state} busy={busy} lang={lang} editedNote={editedNote} onRecordAgain={() => void spoken.record()} onCheck={onCheck} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {state.step === "recording" ? (
            <Button variant="primary" onClick={() => void spoken.stop()} data-testid="practice-record">
              ■ Stop
            </Button>
          ) : (
            <Button variant="primary" onClick={() => void spoken.record()} disabled={state.step === "hearing" || state.step === "opening"} data-testid="practice-record">
              {state.step === "hearing" ? "Listening…" : state.step === "opening" ? "Starting the microphone…" : "● Record"}
            </Button>
          )}
          {state.step === "recording" && (
            <div className="h-2 w-24 overflow-hidden rounded-full bg-raised" aria-hidden="true">
              <div className="h-full bg-accent" style={{ width: `${Math.round(state.level * 100)}%` }} />
            </div>
          )}
          {extra}
        </div>
      )}
      {problem && (
        <p className="rounded-md bg-warn-soft p-3 text-sm text-fg" role="status" data-testid="practice-speak-problem">
          {problem}
        </p>
      )}
    </>
  );
}

/**
 * What the recording was transcribed as, in a box, since the transcriber can
 * mishear: Check sends the box's words, and says whether they were changed
 * (SpeakCard then leaves the recording's pronunciation unchecked). Focus is
 * on Check, not the box: most takes need no correction, and on a phone the
 * keyboard would cover the card. Record again unmounts this, so each take
 * starts from what was heard.
 */
function HeardAnswer({
  state,
  busy,
  lang,
  editedNote,
  onRecordAgain,
  onCheck,
}: {
  state: { text: string; wav: Blob };
  busy: boolean;
  lang?: string;
  editedNote?: string;
  onRecordAgain: () => void;
  onCheck: (heard: string, wav: Blob, edited: boolean) => void;
}) {
  const [text, setText] = useState(state.text);
  const words = answerWords(text);
  const edited = wasEdited(state.text, text);
  function check() {
    if (words && !busy) onCheck(words, state.wav, edited);
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        check();
      }}
      className="flex flex-col gap-2"
      data-testid="practice-heard"
    >
      <label className={`${fine} text-fg-2`} htmlFor="practice-heard-input">
        Heard (fix it if it misheard you):
      </label>
      {/* A textarea so a sentence wraps. Read-only, not disabled, while
          busy: a failed Check then leaves the caret where it was. */}
      <textarea
        id="practice-heard-input"
        className={`${inputClass} field-sizing-content max-h-48 resize-none text-lg!`}
        rows={2}
        value={text}
        maxLength={300}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        lang={lang}
        dir="auto"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // Enter while an input method is composing picks its candidate
          // (229: Safari ends the composition before the key arrives).
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
          e.preventDefault();
          check();
        }}
        readOnly={busy}
        data-testid="practice-heard-input"
      />
      {edited && editedNote && (
        <p className={`${fine} text-fg-3`} role="status">
          {editedNote}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button autoFocus type="submit" variant="primary" disabled={busy || !words}>
          {busy ? "Checking…" : "Check"}
        </Button>
        <Button disabled={busy} onClick={onRecordAgain}>
          Record again
        </Button>
      </div>
    </form>
  );
}

/** A take's tone check (speak-it, stage 3): the reply, or why there is
 *  none (failed, or not in time). */
type TakeCheck = { take: Blob; reply: PronunciationScoreReply | null; message: string | null; late?: boolean };

/**
 * Speak-it: the meaning shown, the learner says the words. The recording
 * is transcribed (with no hint of the expected answer), what was heard is
 * shown editable, and only Check records it: a transcript that misheard a
 * word can be fixed by hand or the take recorded again, and a blocked
 * microphone, an empty recording or a failed transcription never becomes a
 * review. "Type it instead" makes it a typed produce flashcard. For
 * Mandarin, Check first checks the recording's tones (at most TONE_WAIT_MS,
 * once per take) and then sends the answer: right words with a syllable flagged at the live
 * bar are a miss, with "I said it right" (stage 3, ToneMissNote); the marks
 * are shown on the phrase (SpokenTones). In a language the word check
 * covers, its words are checked once the answer is graded (SpokenWords,
 * ld-ne0.16), which never changes the grade. An edited answer gets neither
 * check: it is graded on its words alone.
 */
function SpeakCard({ item, languageName, locale, answer, last, onNext }: CardProps) {
  // Raw for the tone check where there will be one (Mandarin, a phrase it
  // can score: SpokenTones below asks the same); elsewhere only the words
  // matter, as in a voice turn.
  const spoken = useSpokenAnswer(answer, speakItProcessing(locale, item.text));
  const [typing, setTyping] = useState(false);
  // The answers sent (more than one only after a failed Check), and the one
  // the result is about. An edited one is graded on its words alone: its
  // recording's tones or words are neither checked nor shown.
  const [sent, setSent] = useState<SentAnswer[]>([]);
  const { answer: recorded, superseded } = recordedAnswer(sent, answer.result);
  const take = recorded && !recorded.edited ? recorded.take : null;
  // Its tone check (Mandarin), made before the answer is sent (stage 3,
  // ld-ne0.4): the server holds its live-bar flags for this submit, and
  // the grade may then count right words with a clear tone miss as a miss.
  // Any failure here just sends the answer as before, without the flag.
  // Each take's check is kept with its blob: a second Check of the same
  // recording (after a failed answer) reuses it, never scoring, and maybe
  // paying for, the same take again.
  const [pre, setPre] = useState<TakeCheck | null>(null);
  const preRef = useRef<TakeCheck | null>(null);
  const [scoring, setScoring] = useState(false);
  // The check under way: its abort, and the words to send if the card goes
  // first (End, another tab): the answer is then sent at once, as before
  // stage 3, without `tones`, and the check is dropped.
  const pending = useRef<{ ctrl: AbortController; heard: string } | null>(null);
  const submitRef = useRef(answer.submit);
  useEffect(() => {
    submitRef.current = answer.submit;
  });
  useEffect(
    () => () => {
      const p = pending.current;
      if (!p) return;
      pending.current = null;
      p.ctrl.abort();
      void submitRef.current({ answer: p.heard });
    },
    [],
  );
  async function check(heard: string, wav: Blob, edited: boolean) {
    setSent((s) => [...s, { text: heard, edited, take: wav }]);
    let held = false;
    if (!edited && scoresTonesHere(locale) && scorableText(item.text)) {
      let got = preRef.current?.take === wav ? preRef.current : null;
      if (!got) {
        const ctrl = new AbortController();
        pending.current = { ctrl, heard };
        // Check never waits on the scorer for long: past the deadline the
        // check is dropped and the answer graded as it would be without it.
        const timer = setTimeout(() => ctrl.abort(), TONE_WAIT_MS);
        setScoring(true);
        try {
          const reply = await scorePronunciation(wav, item.text, ctrl.signal, { reading: item.reading ?? null, hold: { phraseId: item.phraseId, submitId: answer.submitId } });
          got = { take: wav, reply, message: null };
        } catch (e) {
          got = ctrl.signal.aborted ? { take: wav, reply: null, message: null, late: true } : { take: wav, reply: null, message: errText(e) };
        } finally {
          clearTimeout(timer);
        }
        // The card went meanwhile: its cleanup has sent the answer.
        if (pending.current?.ctrl !== ctrl) return;
        pending.current = null;
        preRef.current = got;
        setPre(got);
        setScoring(false);
      }
      held = !!got.reply?.held;
    }
    void answer.submit({ answer: heard, ...(held ? { tones: true } : {}) });
  }
  // The result's Play, at the natural pace, and the model beside the tone or
  // word check, said carefully (ld-ne0.27): two files, each fetched once;
  // a play stops the other, so they never sound over each other.
  const phrasePlayer = useModelAudio(item.phraseId);
  const modelPlayer = useModelAudio(item.phraseId, "careful");
  const { busy, result } = answer;
  const idle = spoken.state.step === "idle";
  const target = languageName || "the language you're learning";
  return (
    <>
      <p className="font-[family-name:var(--font-display)] text-2xl font-semibold break-words text-fg sm:text-3xl" data-testid="practice-prompt">
        {item.meaning}
      </p>
      {!result && !typing && (
        <div className="flex flex-col gap-2">
          <p className={`${fine} text-fg-2`}>Say it in {target}</p>
          <SpokenControls
            spoken={spoken}
            busy={busy || scoring}
            lang={item.lang || undefined}
            onCheck={(heard, wav, edited) => void check(heard, wav, edited)}
            editedNote={(scoresTonesHere(locale) && scorableText(item.text)) || checksWordsHere(locale, item.text) ? "Edited, so only the words are graded: no pronunciation check." : undefined}
            extra={
              <>
                <Button variant="ghost" className="px-2 py-1 text-sm" disabled={!idle} onClick={() => setTyping(true)}>
                  Type it instead
                </Button>
                <Button variant="ghost" className="px-2 py-1 text-sm" disabled={!idle || busy} onClick={() => void answer.submit({ answer: "", drill: "flashcard" })}>
                  I don't know
                </Button>
              </>
            }
          />
        </div>
      )}
      {!result && typing && (
        // Typed, it is a produce flashcard: the review says so (mode flashcard).
        <TypedAnswer label={`Type it in ${target}`} lang={item.lang || undefined} busy={busy} onCheck={(a) => void answer.submit({ answer: a, drill: "flashcard" })} />
      )}
      {result && (
        <Result
          result={result}
          item={item}
          locale={locale}
          answer={answer}
          last={last}
          onNext={onNext}
          how={typing || recorded?.edited ? "wrote" : "said"}
          superseded={!typing && superseded}
          play={phrasePlayer}
          extra={!typing && take ? scoresTonesHere(locale) ? <SpokenTones pre={pre && pre.take === take ? pre : null} result={result} locale={locale} model={modelPlayer} /> : <SpokenWords take={take} result={result} locale={locale} model={modelPlayer} /> : undefined}
        />
      )}
    </>
  );
}

/**
 * The tones of a spoken answer, on the phrase (ToneCheck). Only for a
 * Mandarin phrase short enough to score, and only when the words were
 * right or close: a wrong answer said other words, and marks on the
 * expected ones would be about nothing that was said. The model sound is
 * the phrase's own audio (the listening drill's, cached on the server),
 * fetched on the first tap.
 */
function SpokenTones({ pre, result, locale, model }: { pre: TakeCheck | null; result: PracticeAnswerReply; locale: string | null; model: ModelAudio }) {
  const text = result.expected.text;
  // A tone miss is graded "wrong" for the card, yet its words were right:
  // its marks are what it is about.
  const wanted = scoresTonesHere(locale) && scorableText(text) && (result.review.verdict !== "wrong" || !!result.toneMiss);
  if (!wanted || !pre) return null;
  if (pre.late) return <p className={`${fine} text-fg-3`}>The tone check took too long, so this answer was graded on its words alone.</p>;
  const state: ScoreState = pre.message !== null ? { step: "failed", message: pre.message } : { step: "done", reply: pre.reply, take: pre.take };
  return <ToneScoreView state={state} kids={false} onPlayModel={model.play} modelBusy={model.busy} modelError={model.error} compare={{ kind: "phrase", phraseId: model.phraseId }} />;
}

/**
 * The words of a spoken answer, on the phrase (WordCheck.tsx), for a
 * language beyond Mandarin that this server checks (ld-ne0.16): Azure only,
 * so with no keys the server says `not_available` and nothing is shown. The
 * same rule as the tones: only when the words were right or close. The
 * grade never changes. Model: the phrase's own audio, as for the tones.
 */
function SpokenWords({ take, result, locale, model }: { take: Blob; result: PracticeAnswerReply; locale: string | null; model: ModelAudio }) {
  const text = result.expected.text;
  const wanted = checksWordsHere(locale, text) && result.review.verdict !== "wrong";
  const state = useWordScore(take, text, wanted);
  if (!wanted) return null;
  return <WordScoreView state={state} kids={false} onPlayModel={model.play} modelBusy={model.busy} modelError={model.error} />;
}

/** The sentence around a gap: the context with its readings (Mandarin),
 *  the gap a fixed-width box that gives no length away (and no reading:
 *  it has no characters on the page to read). Filled (the answer is out),
 *  it is read as one sentence, so the words beside the gap keep their
 *  context (MarkedText). */
function GapSentence({ before, after, locale, lang, filled }: { before: string; after: string; locale: string | null; lang?: string; filled?: string }) {
  return (
    <p className="font-[family-name:var(--font-display)] text-2xl leading-relaxed font-semibold break-words text-fg sm:text-3xl" lang={lang} dir="auto" data-testid={filled ? "practice-cloze-filled" : "practice-prompt"}>
      {filled ? (
        <MarkedText before={before} marked={filled} after={after} locale={locale} markClassName="rounded bg-accent-soft px-1 text-accent" />
      ) : (
        <>
          <RubyText text={before} locale={locale} />
          <span className="inline-block w-[4.5em] translate-y-1 border-b-2 border-fg-3 align-baseline" role="img" aria-label="the missing words" data-testid="practice-gap" />
          <RubyText text={after} locale={locale} />
        </>
      )}
    </p>
  );
}

/**
 * Fill the gap (cloze): a sentence with the phrase left out, its meaning
 * as the hint; the learner types the missing words, or says them (the
 * speak-it recorder and rules: a transcript, held until Check). Graded as
 * the phrase's words. A sentence that is wrong, unnatural or could take
 * other words just as well can be flagged: it is never shown again, and
 * the card is skipped with nothing recorded.
 */
function ClozeCard({ item, languageName, locale, speechProblem, answer, last, onNext }: CardProps) {
  // A said cloze is never checked for tones: only its words matter.
  const spoken = useSpokenAnswer(answer, "conversation");
  const [saying, setSaying] = useState(false);
  // As in SpeakCard: the spoken answers sent, and the one recorded.
  const [sent, setSent] = useState<SentAnswer[]>([]);
  const { answer: recorded, superseded } = recordedAnswer(sent, answer.result);
  const [flag, setFlag] = useState<"idle" | "busy" | "done">("idle");
  const [flagError, setFlagError] = useState<string | null>(null);
  const { busy, result } = answer;
  const cloze = item.cloze;
  const target = languageName || "the language you're learning";
  if (!cloze) return <p className="text-sm text-err">This card has no sentence: skip it.</p>;

  async function flagIt() {
    if (!cloze || flag !== "idle") return;
    setFlag("busy");
    setFlagError(null);
    try {
      await flagCloze(cloze.id);
      spoken.reset();
      setFlag("done");
    } catch (e) {
      setFlagError(errText(e));
      setFlag("idle");
    }
  }

  const flagRow = (
    <div className="flex flex-col gap-1">
      {flag === "done" ? (
        <p className={`${fine} text-fg-2`} role="status" data-testid="practice-cloze-flagged">
          Flagged: this sentence won't be shown again.
        </p>
      ) : (
        <div>
          <Button variant="ghost" className="px-2 py-1 text-sm" disabled={flag === "busy" || busy} onClick={() => void flagIt()} data-testid="practice-cloze-flag">
            {flag === "busy" ? "Flagging…" : "Bad sentence?"}
          </Button>
        </div>
      )}
      {flagError && (
        <p className="text-sm text-err" role="alert">
          {flagError}
        </p>
      )}
    </div>
  );

  return (
    <>
      {result?.cloze ? (
        <GapSentence before={result.cloze.before} after={result.cloze.after} filled={result.cloze.blank} locale={locale} lang={item.lang || undefined} />
      ) : (
        <GapSentence before={cloze.before} after={cloze.after} locale={locale} lang={item.lang || undefined} />
      )}
      <p className="text-sm text-fg-2" data-testid="practice-cloze-hint">
        <span className="text-fg-3">The missing words mean:</span> <span className="font-medium text-fg">{item.meaning}</span>
      </p>
      {!result && flag === "done" && (
        // Flagged before answering: nothing is recorded; the card is skipped.
        <>
          {flagRow}
          <div>
            <Button variant="primary" autoFocus onClick={() => onNext(null)} data-testid="practice-skip">
              {last ? "Finish" : "Next card"}
            </Button>
          </div>
        </>
      )}
      {!result && flag !== "done" && !saying && (
        <TypedAnswer label={`Fill the gap in ${target}`} lang={item.lang || undefined} busy={busy} onCheck={(a) => void answer.submit({ answer: a })}>
          <Button onClick={() => setSaying(true)} disabled={busy || !!speechProblem} title={speechProblem ?? undefined} data-testid="practice-cloze-say">
            Say it
          </Button>
          <Button variant="ghost" className="px-2 py-1 text-sm" onClick={() => void answer.submit({ answer: "" })} disabled={busy}>
            I don't know
          </Button>
        </TypedAnswer>
      )}
      {!result && flag !== "done" && saying && (
        <div className="flex flex-col gap-2">
          <p className={`${fine} text-fg-2`}>Say the missing words in {target}</p>
          <SpokenControls
            spoken={spoken}
            busy={busy}
            lang={item.lang || undefined}
            onCheck={(heard, wav, edited) => {
              setSent((s) => [...s, { text: heard, edited, take: wav }]);
              void answer.submit({ answer: heard, spoken: true });
            }}
            extra={
              <Button
                variant="ghost"
                className="px-2 py-1 text-sm"
                disabled={spoken.state.step !== "idle"}
                onClick={() => {
                  spoken.reset();
                  setSaying(false);
                }}
              >
                Type it instead
              </Button>
            }
          />
        </div>
      )}
      {!result && flag !== "done" && flagRow}
      {result && <Result result={result} item={item} locale={locale} answer={answer} last={last} onNext={onNext} how={saying && !recorded?.edited ? "said" : "wrote"} superseded={saying && superseded} />}
      {result && flagRow}
    </>
  );
}

/** Hear the phrase after the grade. Fetched only on the click (a miss
 *  spends TTS credits; the server caches it, ld-6a0). */
function PhrasePlay({ model }: { model: ModelAudio }) {
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2">
      <Button className="px-2 py-1 text-sm" onClick={model.play} disabled={model.busy} data-testid="practice-result-play">
        <span aria-hidden="true">▶</span> {model.busy ? "Loading audio…" : "Play phrase"}
      </Button>
      {model.error && (
        <span className="text-sm text-err" role="alert" data-testid="practice-result-play-error">
          The phrase couldn't be played: {model.error}
        </span>
      )}
    </div>
  );
}

/** The grade: the verdict, what was answered, the card's two sides (with
 *  readings), and the override. */
function Result({
  result,
  item,
  locale,
  answer,
  last,
  onNext,
  how = "wrote",
  superseded = false,
  extra,
  play,
}: {
  result: PracticeAnswerReply;
  item: PracticeItem;
  locale: string | null;
  answer: Answer;
  last: boolean;
  onNext: (answered: PracticeAnswerReply | null) => void;
  /** How the answer was given: typed, a picked choice, or said aloud. */
  how?: "wrote" | "picked" | "said";
  /** The answer recorded is an earlier one, not the last sent. */
  superseded?: boolean;
  /** Shown under the card's two sides (a flashcard's sentence). */
  extra?: ReactNode;
  /** A Play button under the phrase (flashcard and speak-it; the listening
   *  drill has its own, and a cloze's phrase is not the card's audio). */
  play?: ModelAudio;
}) {
  // Right words with a tone flagged: say so on the badge, not "Not quite".
  const verdict = result.toneMiss && result.review.verdict === "wrong" ? { label: "Tone off", tone: "err" as const } : VERDICT[result.review.verdict];
  const lead = how === "said" ? "Heard" : how === "picked" ? "You picked" : "You wrote";
  const said = result.review.answer ? `${lead}: “${result.review.answer}”` : null;
  return (
    <div className="flex flex-col gap-3" data-testid="practice-result">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={verdict.tone}>{verdict.label}</Badge>
        {said && <span className="text-sm text-fg-2">{said}</span>}
      </div>
      {result.toneMiss && <ToneMissNote result={result} answer={answer} />}
      {result.review.note && <p className="text-sm text-fg-2" data-testid="practice-note">{result.review.note}</p>}
      <div className="rounded-xl bg-raised px-3 py-2" data-testid="practice-answer-shown">
        <p className="text-lg font-medium text-fg" lang={item.lang || undefined}>
          <RubyText text={result.expected.text} locale={locale} reading={result.expected.reading} check />
        </p>
        {romanFor(locale) && <RomanLine reading={result.expected.reading} locale={locale} />}
        <p className="text-sm text-fg-2">{result.expected.meaning}</p>
        {play && <PhrasePlay model={play} />}
      </div>
      {extra}
      {result.replayed && (
        <p className={`${fine} text-fg-3`} data-testid="practice-replayed">
          {superseded
            ? "Your earlier answer had already been recorded, so the changed one wasn't saved. Pick your own grade if this one is wrong."
            : "This answer was already recorded (it was sent twice); nothing new was saved."}
        </p>
      )}
      {result.alternateAdded && <p className={`${fine} text-fg-3`}>Saved as another way to say it: next time it counts as exact.</p>}
      <div className="flex flex-col gap-1.5">
        <p className={`${fine} text-fg-3`}>Graded {RATINGS[result.review.rating - 1].label}. Disagree? Pick your own grade:</p>
        <RatingRow current={result.review.rating} busy={answer.busy} onPick={(r) => void answer.regrade(r)} />
      </div>
      <div>
        {/* Focused when the grade arrives, so Enter moves on. */}
        <Button autoFocus variant="primary" onClick={() => onNext(result)} disabled={answer.busy}>
          {last ? "Finish" : "Next"}
        </Button>
      </div>
    </div>
  );
}

/** Speak-it's right words counted as a miss for a tone (stage 3): which
 *  syllable, and "I said it right", which restores the grade the words had
 *  (an override; the scorer is sometimes wrong: an echoing room, a span in
 *  the wrong place). */
function ToneMissNote({ result, answer }: { result: PracticeAnswerReply; answer: Answer }) {
  const miss = result.toneMiss!;
  // The note follows the grade as recorded now: the miss, the grade the
  // words had (I said it right), or another one the learner picked.
  const rating = result.review.rating;
  const missed = rating === 1;
  const which = miss.syllables
    .map((s) => `${s.char} (${s.pinyin}: tone ${s.expectedTone}${s.heardTone != null ? `, heard ${s.heardTone}` : ""})`)
    .join(", ");
  const after = missed
    ? ". Counted as a miss, so it comes back soon."
    : rating === miss.rating
      ? `. You said it was right, so it's graded ${RATINGS[rating - 1].label}.`
      : `. You graded it ${RATINGS[rating - 1].label}.`;
  return (
    <div className="flex flex-col gap-2 rounded-md bg-err-soft p-3 text-sm text-fg" data-testid="practice-tone-miss">
      <p>
        {missed ? "Right words, tone off on " : "Right words; the tone check flagged "}
        <span lang="zh">{which}</span>
        {after}
      </p>
      {missed && (
        <div>
          <Button onClick={() => void answer.regrade(miss.rating)} disabled={answer.busy} data-testid="practice-tone-override">
            I said it right
          </Button>
        </div>
      )}
    </div>
  );
}

function RatingRow({ current, busy, onPick, focusFirst = false }: { current: PracticeRating | null; busy: boolean; onPick: (r: PracticeRating) => void; focusFirst?: boolean }) {
  return (
    <div role="group" aria-label="Grade" className="grid grid-cols-4 gap-1.5 sm:flex">
      {RATINGS.map((r) => (
        <Button
          key={r.value}
          autoFocus={focusFirst && r.value === 1}
          title={r.hint}
          aria-pressed={current === r.value}
          variant={current === r.value ? "primary" : "secondary"}
          className="justify-center"
          disabled={busy}
          onClick={() => onPick(r.value)}
        >
          {r.label}
        </Button>
      ))}
    </div>
  );
}

function Summary({ done, locale, onAgain, onClose, busy, error }: { done: DoneCard[]; locale: string | null; onAgain: () => void; onClose: () => void; busy: boolean; error: string | null }) {
  const by = (n: PracticeRating) => done.filter((d) => d.rating === n).length;
  const missed = done.filter((d) => d.rating === 1);
  return (
    <div className="flex flex-col gap-3" data-testid="practice-summary">
      <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-fg">Session done</h2>
      <Card className="flex flex-col gap-3">
        <p className="text-sm text-fg-2">
          {done.length} card{done.length === 1 ? "" : "s"} practised: {RATINGS.map((r) => `${by(r.value)} ${r.label}`).join(" · ")}
        </p>
        {missed.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className={`${fine} text-fg-3`}>To see again soon:</p>
            <ul className="flex flex-col gap-0.5 text-sm">
              {missed.map((d) => (
                <li key={d.key}>
                  <span className="font-medium text-fg" lang={d.lang || undefined}>
                    <RubyText text={d.text} locale={locale} />
                  </span>{" "}
                  <span className="text-fg-2">· {d.meaning}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={onAgain} disabled={busy}>
            {busy ? "Starting…" : "Practice more"}
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
        {error && <p className="text-sm text-fg-3">{error}</p>}
      </Card>
    </div>
  );
}
