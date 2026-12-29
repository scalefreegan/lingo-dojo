import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type Ref } from "react";
import { SCENE_SPEEDS, clipRate, readSceneSpeed, speedLabel, type SceneSpeed } from "../sceneSpeed";
import {
  ApiError, addLibraryVoice, createConversation, endConversation, getConversation, redrawConversation, getCast, getPageLearner, onBeforeSwitch, getVoiceSettings, listVoices, saveVoiceSettings, searchLibrary, speakLine,
  transcribe, voiceTurn, type VoiceLanguages,
} from "../api";
import { startRecording, type Recording } from "../recorder";
import { Mochi, type MochiMood } from "./Mascots";
import { SessionTimeline } from "./SessionTimeline";
import { RubyToggle, TextSizeControl } from "./Ruby";
import { reloadMyReadings } from "../script/ruby.tsx";
import { SessionRecap } from "./SessionRecap";
import { SessionStickers } from "./Stickers";
import { Transcript, type LineTones } from "./Transcript";
import { PhraseHints } from "./PhraseHints";
import { hintsOn, sessionHints } from "../hints.ts";
import { scoresTonesHere } from "../pronunciationApi";
import { wordCheckLocale } from "../../shared/word-check.ts";
import {
  DIRECT, EXPLAIN, GENDER_LABEL, HELP, JUMP, PICK, PRACTICE_KIND, SKIP, SPEAKER_LABEL, jumpTarget, spokenChoice, sessionGlosses, transcriptText, useLineTranslations,
} from "../transcript";
import { IsAdmin } from "../viewer";
import type {
  Coaching, ConversationSummary, ModelPace, LibrarySort, LibraryVoice, Mode, PackInput, RecallReview, VoiceTurnLineEvent, VoiceTurnReply, VoiceTurnRequest, TtsProvider, VoiceChoice, VoiceGender, VoiceHistoryItem, VoiceLine, VoiceSegment, VoiceSettings,
  VoiceAge, VoiceCastReply, VoiceGloss, VoicePlanItem, VoiceSettingsReply, VoiceSlot, VoiceSpeaker,
} from "../types";
import { useCopyStatus } from "../useCopyStatus";
import { MAX_MINUTES, validMinutes } from "../draft";
import { WaitingTake, type HearWhat, type Take } from "../hearBack";
import { HoldMicContext, phraseClip, SayContext, type SayFn } from "../say";
import { clipKey, floor, nextAfterReplay, restOf, sessionStatus, tellWhile, until, within, type Delivery, type Phase, type Rest, type Status, type Voice } from "../playback";
import { conversationFate, redrawAdopted, turnsSettled } from "../conversationLife";
import { keepPage } from "../keepPage";
import { liveKeeper, withStored, type LiveConversation, type LiveKeeper } from "../liveSession";
import { keepPref, readPref } from "../prefs";
import { resendTurn } from "../turnResend";
import { drawQueue, type DrawBatch, type DrawQueue } from "../drawQueue";
import { keepDrawn, unsavedTurnPack } from "../../shared/scenes.ts";
import { deferredVoiceTaken, heldKey, peopleIn, peopleNow, personKey, personLabel, sceneCast, tagVoiceFits, guestsIn, heardIn, unsharedVoice, type Person } from "../../shared/voice-cast.ts";
import { Button, Card, Chevron, inputClass } from "./ui";
import type { SceneStatus } from "./shared";
import { againLabel, endAction, packScene, recapConversation } from "../endScene";
import { inClosingPart } from "../home";

/* Voice practice on the Go tab: run the pack as a spoken session right here.
 * Each turn is record → transcribe → one dojo-master reply → speak each line
 * in its speaker's voice (web/server/voice.ts). The learner decides when a
 * turn ends — a tap, or a pause as long as they chose — so thinking and
 * backtracking never get talked over. The session lives in this component,
 * kept in the browser as it goes so a reload brings it back (liveSession.ts,
 * docs/VOICE.md §Reload), and each turn is also saved, as a conversation the
 * Library's History lists (docs/DATA.md §Conversations; the server keeps its
 * copy matching what this transcript shows). */

const PROVIDER_LABEL: Record<TtsProvider, string> = { elevenlabs: "ElevenLabs", azure: "Azure Speech", system: "macOS voices (free)" };

const errText = (e: unknown) => (e instanceof ApiError ? e.message : String((e as Error)?.message || e));
/** How long a mid-session voice draw may take before it counts as failed. */
const CAST_TIMEOUT_MS = 10_000;
/** How long a line's audio may take before it counts as failed. Longer than
 *  the server's own limit for a provider (30 s), whose error says more. */
const SPEAK_TIMEOUT_MS = 40_000;
/** How long the "yes?" may take before the mic opens without it. */
const ACK_TIMEOUT_MS = 4000;
/** An audio wait shorter than this between two lines isn't worth saying. */
const QUIET_WAIT_MS = 300;
const HELD_NOTICE = "Your words to the dojo master are waiting above the box.";
const CUT_OFF = "That was cut off before it finished.";
const isAbort = (e: unknown) => (e as Error)?.name === "AbortError" || (e instanceof ApiError && e.status === 499);

/** The lines of a turn as they arrive (a streamed reply: docs/VOICE.md
 *  §Streaming the reply): playLines speaks what is there and waits at the
 *  end until `set` brings more, or says there is no more. */
interface LineFeed {
  lines: VoiceLine[];
  done: boolean;
  /** Resolves at the next `set`. */
  changed(): Promise<void>;
  set(lines: VoiceLine[], done: boolean): void;
}
function lineFeed(lines: VoiceLine[] = [], done = false): LineFeed {
  let waiting: (() => void)[] = [];
  const feed: LineFeed = {
    lines,
    done,
    changed: () => new Promise<void>((resolve) => waiting.push(resolve)),
    set(next, end) {
      feed.lines = next;
      feed.done = end;
      const wake = waiting;
      waiting = [];
      for (const w of wake) w();
    },
  };
  return feed;
}

/** What +5 min adds to the running session (scripts/plan.mjs EXTEND_MINUTES). */
const EXTEND_MINUTES = 5;
const COACHING: readonly Coaching[] = ["off", "light", "strict"];
/** Whether the timeline beside the transcript is open (per browser). */
const TIMELINE_KEY = "lingo-dojo:voice-timeline";
/** What the narrator says when the Dojo master button is tapped. */
const MASTER_ACK = "Yes? I'm listening.";

export default function VoicePanel({
  mode,
  pack,
  langs,
  startSeq = 0,
  settingsSeq = 0,
  endSeq = 0,
  onPickScene,
  onStatus,
  active = true,
  minutesPick = 0,
  title = "",
  canStar = false,
  onReview,
  blocked = null,
  onDrawn,
  previous = null,
  onBuildsOn,
  drill = false,
  minutesReady = true,
}: {
  mode: Mode;
  /** The scene is a drill (First steps): the narrator is the only voice,
   *  so no character is cast or listed. */
  drill?: boolean;
  pack: PackInput;
  langs: VoiceLanguages;
  /** Why the session can't start (an empty random pool): Start is off and
   *  says so. null when it can. */
  blocked?: string | null;
  /** A random scene's draw: the scenario the server drew when this
   *  session's conversation was made, null again at Restart and Close. A
   *  state setter: stable. */
  onDrawn?: (scenarioId: string | null) => void;
  /** Play again: the History session this draft was loaded from, sent
   *  when the conversation is made (docs/DATA.md §Revisit). */
  previous?: string | null;
  /** The earlier attempt a new conversation builds on (null when it builds
   *  on none) with `made` true, each time one is made; null again at
   *  Restart and Close. A stable callback. */
  onBuildsOn?: (b: ConversationSummary["buildsOn"], made?: boolean) => void;
  /** What the saved conversation is called in History (the scene shown). */
  title?: string;
  /** Bumped by every pick in the Go tab's "How long do you have?". */
  minutesPick?: number;
  /** False until the remembered session length is in: the pack's minutes
   *  changing as it comes isn't a pick. */
  minutesReady?: boolean;
  /** False while the Go tab is hidden: nothing plays or listens then. */
  active?: boolean;
  /** Start the scene now: bumped by every press of the page's Start the
   *  scene (Home's card, Customize's last button). One press opens the
   *  session and asks for its opening; there is no second button. */
  startSeq?: number;
  /** Bumped by the account menu's Voice settings: the session opens with
   *  the settings showing and nothing started, as the card's own Voice
   *  settings button does (ld-8fh: Go has no tab to reach it by). */
  settingsSeq?: number;
  /** End the session that is going: bumped by Home's End it and pick
   *  another (ld-1rx4). */
  endSeq?: number;
  /** Pick another scene, after End: Home with the picker open. */
  onPickScene?: () => void;
  /** Whether a session is going, over, or not begun, for those buttons. A
   *  state setter: stable. */
  onStatus?: (status: SceneStatus) => void;
  /** ☆ Star in the transcript's definitions (the session is in the active
   *  language, so its words belong in that language's phrase bank). */
  canStar?: boolean;
  /** Each turn's review block (the bank phrases this session revisits),
   *  for the Go tab's line. A state setter: stable. */
  onReview?: (review: RecallReview) => void;
}) {
  const [open, setOpen] = useState(false);
  // A start asked for and not yet acted on by the session (which waits for
  // the voice settings, then starts or says why it can't).
  const [starting, setStarting] = useState(false);
  // Opened by "Voice settings" rather than a start: they show at once.
  const [settingsFirst, setSettingsFirst] = useState(false);
  const [seenSeq, setSeenSeq] = useState(startSeq);
  const [seenSettingsSeq, setSeenSettingsSeq] = useState(settingsSeq);
  // This language's session as it was kept before a reload. App remounts on
  // a switch, so the language is this panel's for good.
  const [keeper] = useState(() => liveKeeper(getPageLearner()?.languageId ?? ""));
  // "found": one is kept, and this tab is asking for it.
  const [kept, setKept] = useState<"none" | "found" | "elsewhere">(() => (keeper.some() ? "found" : "none"));
  useEffect(() => {
    let live = true;
    if (keeper.some()) {
      void keeper.take().then((ok) => {
        if (!live) return;
        const was = ok ? keeper.read() : null;
        if (was?.fresh) setOpen(true);
        else if (was) {
          // Left too long to go on with: it's in History. The server ends it
          // on its own too, as of its last turn, whichever comes first.
          const c = was.session.conversation;
          if (c && !was.session.ended) void endConversation(c.id, c.page);
          keeper.drop();
        } else keeper.close();
        setKept(ok || !keeper.some() ? "none" : "elsewhere");
      });
    }
    // Let go as the page goes, once the session has kept its last words, so
    // the next load needn't wait; a page brought back whole takes it again at
    // its next line.
    const onHide = () => {
      keeper.leaving?.();
      keeper.close();
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      live = false;
      window.removeEventListener("pagehide", onHide);
      keeper.close();
    };
  }, [keeper]);
  // A press is taken up during render (React's pattern for state that
  // follows a prop), once it is known whether a reload left a session: that
  // one is gone on with, never started over.
  // With a session open in another tab of this browser, a press made
  // elsewhere on the page starts nothing: the card below says so, and its own
  // button is the informed press.
  if (startSeq !== seenSeq && kept !== "found") {
    setSeenSeq(startSeq);
    if (open || kept !== "elsewhere") {
      setSettingsFirst(false);
      setOpen(true);
      setStarting(true);
    }
  }
  // Voice settings from the menu: taken up the same way, never starting
  // anything; a session already open shows its own settings toggle.
  if (settingsSeq !== seenSettingsSeq) {
    setSeenSettingsSeq(settingsSeq);
    if (!open && kept !== "found") {
      setSettingsFirst(true);
      setOpen(true);
    }
  }
  const startHandled = useCallback(() => setStarting(false), []);
  const startAgain = useCallback(() => setStarting(true), []);
  if (kept === "found") {
    return (
      <p className="mx-auto w-full max-w-3xl text-sm text-fg-3" role="status" data-testid="voice-restoring">
        Picking up your session…
      </p>
    );
  }
  if (!open) {
    return (
      <section className="tatami mx-auto flex w-full max-w-3xl flex-col items-center gap-4 rounded-2xl border border-line-strong/60 px-5 py-6 text-center sm:flex-row sm:text-left">
        <Mochi size={88} mood="idle" />
        <div className="flex flex-1 flex-col gap-1">
          <h2 className="text-xl font-semibold text-fg">Step onto the mat</h2>
          <p className="text-sm text-fg-2">Sensei Mochi runs the scene out loud with native voices. Answer by talking, or type if you'd rather.</p>
          {kept === "elsewhere" && (
            <p className="text-sm text-fg-2" data-testid="voice-elsewhere">
              A session is open in another tab of this browser. Starting here begins a new one.
            </p>
          )}
        </div>
        {/* One button: it opens the session and starts it. The voices are
            behind the smaller one, for a look before the scene begins. */}
        <div className="flex shrink-0 flex-col items-center gap-1.5">
          <Button
            variant="primary"
            className="justify-center px-5 py-2.5 text-lg"
            onClick={() => {
              setSettingsFirst(false);
              setOpen(true);
              setStarting(true);
            }}
            disabled={!!blocked}
            title={blocked ?? undefined}
            data-testid="voice-open"
          >
            Start the scene
          </Button>
          <button
            type="button"
            className="rounded-lg px-2 py-1 text-sm text-fg-2 hover:bg-panel/70 hover:text-fg"
            onClick={() => {
              setSettingsFirst(true);
              setOpen(true);
            }}
            data-testid="voice-settings-first"
          >
            Voice settings
          </button>
        </div>
      </section>
    );
  }
  return (
    <VoiceSession
      keeper={keeper}
      minutesReady={minutesReady}
      mode={mode}
      pack={pack}
      langs={langs}
      active={active}
      minutesPick={minutesPick}
      title={title}
      canStar={canStar}
      onReview={onReview}
      blocked={blocked}
      onDrawn={onDrawn}
      previous={previous}
      onBuildsOn={onBuildsOn}
      drill={drill}
      startRequest={starting}
      endSeq={endSeq}
      onPickScene={onPickScene}
      onStartRequest={startAgain}
      onStartHandled={startHandled}
      settingsFirst={settingsFirst}
      onStatus={onStatus}
      onClose={() => {
        onDrawn?.(null);
        onBuildsOn?.(null);
        setStarting(false);
        setOpen(false);
      }}
    />
  );
}

/** The saved conversation a session writes to: its id, the transcript index
 *  it began at (0, unless an earlier one of this session was ended: leaving
 *  Go, two idle hours), and the learner and language it was started for. */
type SavedConversation = LiveConversation;

function VoiceSession({ keeper, minutesReady, mode, pack, langs, active, minutesPick, title, canStar, onReview, blocked, onDrawn, previous, onBuildsOn: showBuildsOn, drill, startRequest, endSeq, onPickScene, onStartRequest, onStartHandled, settingsFirst, onStatus, onClose }: { startRequest: boolean; endSeq: number; onPickScene?: () => void; onStartRequest: () => void; onStartHandled: () => void; settingsFirst: boolean; onStatus?: (status: SceneStatus) => void; keeper: LiveKeeper; minutesReady: boolean; mode: Mode; drill: boolean; pack: PackInput; langs: VoiceLanguages; active: boolean; minutesPick: number; title: string; canStar: boolean; onReview?: (review: RecallReview) => void; blocked: string | null; onDrawn?: (scenarioId: string | null) => void; previous: string | null; onBuildsOn?: (b: ConversationSummary["buildsOn"], made?: boolean) => void; onClose: () => void }) {
  const [reply, setReply] = useState<VoiceSettingsReply | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // The session a reload left, if this tab has it: where everything below
  // that makes up the session starts from.
  const [restored] = useState(() => {
    const was = keeper.read();
    return was?.fresh ? was.session : null;
  });
  const [entries, setEntries] = useState<VoiceHistoryItem[]>(restored?.entries ?? []);
  // The definition open under one line ("turn:line"), from a tap on a
  // glossed word or sentence; tapping it again closes it.
  const [picked, setPicked] = useState<{ at: string; gloss: VoiceGloss } | null>(null);
  const glosses = useMemo(() => sessionGlosses(entries), [entries]);
  // By term, not identity: a line's translate button builds its gloss fresh
  // each render.
  // The control that opened the definition, so closing it from the
  // keyboard (× or Escape) puts focus back there, not on the page.
  const pickOpener = useRef<HTMLElement | null>(null);
  const pick = useCallback((at: string, gloss: VoiceGloss) => {
    pickOpener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    setPicked((p) => (p?.at === at && p.gloss.term === gloss.term ? null : { at, gloss }));
  }, []);
  const closePick = useCallback((refocus = false) => {
    setPicked(null);
    const to = pickOpener.current;
    pickOpener.current = null;
    if (refocus && to?.isConnected) to.focus();
  }, []);
  // Escape closes an open definition from the transcript (its opener, its
  // card) or with nothing focused, never from the answer box or another
  // field, where it would pull focus away mid-typing. Not while an input
  // method is composing (Escape cancels the composition), and not when
  // something else (the account menu) already handled it.
  useEffect(() => {
    if (!picked || !active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      const t = e.target;
      const inTranscript = t instanceof Element && !!t.closest('[data-testid="voice-transcript"]');
      if (!inTranscript && t !== document.body && t !== document.documentElement) return;
      e.preventDefault();
      closePick(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, active, closePick]);
  // Replay reads the session's latest state; the transcript gets a stable
  // handle to it so its memo holds.
  const sayRef = useRef<SayFn>(async () => {});
  const hearRef = useRef<(take: Take | null, what: HearWhat, say: string | null) => Promise<void>>(async () => {});
  const replayRef = useRef<(i: number, j: number, lines: VoiceLine[]) => Promise<unknown>>(async () => {});
  useEffect(() => {
    replayRef.current = replay;
    sayRef.current = sayPhrase;
    hearRef.current = hearBack;
  });
  const onSay = useCallback<SayFn>((text, at, pace) => sayRef.current(text, at, pace), []);
  const onHear = useCallback((take: Take | null, what: HearWhat, say: string | null) => hearRef.current(take, what, say), []);
  // The mic while the sound guide is open (say.ts HoldMicContext): `want` is
  // a hands-free opening that came meanwhile, made good when it closes.
  const micHold = useRef({ held: false, want: false });
  const holdRef = useRef({ hold: () => {}, release: () => {} });
  const unmounted = useRef(false);
  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
    };
  }, []);
  useEffect(() => {
    holdRef.current = { hold: holdMic, release: releaseMic };
  });
  const onHoldMic = useCallback(() => {
    holdRef.current.hold();
    return () => holdRef.current.release();
  }, []);
  const onReplay = useCallback((i: number, j: number, lines: VoiceLine[]) => void replayRef.current(i, j, lines), []);
  // The session's parts (from the server, each turn) and where it is now.
  const [plan, setPlan] = useState<VoicePlanItem[]>(restored?.plan ?? []);
  // A reply that answers a jump without naming its part is taken to be
  // where it was sent, so "here" can't stay on the part it left (and that
  // part stays one to jump back to).
  const stage = useMemo(() => {
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e.role !== "master") continue;
      if (e.stage) return e.stage;
      const before = entries[i - 1];
      const target = before?.role === "learner" ? jumpTarget(before.text) : null;
      if (target) return target;
    }
    return null;
  }, [entries]);
  // A warm-up's practice part is answered from memory: the lines before the
  // question are veiled, unless the learner has turned that off (remembered
  // for this language) or lifted the veil for this part.
  const practising = !!stage && plan.find((p) => p.id === stage)?.kind === PRACTICE_KIND;
  const [languageId] = useState(() => getPageLearner()?.languageId ?? "");
  const [hideOn, setHideOn] = useState(() => readPref(languageId, "practice-veil") !== "off");
  // The part the veil was lifted in: the next practice starts veiled again.
  const [liftedIn, setLiftedIn] = useState<string | null>(null);
  // Over once the session leaves that part (Restart included, which has no
  // part yet): part ids are the same in the next session. Adjusted while
  // rendering, React's pattern for state that follows other state.
  if (liftedIn != null && liftedIn !== stage) setLiftedIn(null);
  const [timelineOpen, setTimelineOpen] = useState(() => {
    try {
      return localStorage.getItem(TIMELINE_KEY) !== "closed";
    } catch {
      return true;
    }
  });
  // Phrase hints (ld-uvj): the taught phrases kept in view, on or off per
  // language (a learner is further along in one than another).
  const [showHints, setShowHints] = useState(() => hintsOn(readPref(languageId, "phrase-hints"), mode));
  const toggleHints = () => {
    keepPref(languageId, "phrase-hints", showHints ? "off" : "on");
    setShowHints(!showHints);
  };
  const toggleHide = () => {
    const on = !hideOn;
    keepPref(languageId, "practice-veil", on ? "on" : "off");
    setHideOn(on);
    // Turning it on is asking for it now, even where it was lifted.
    if (on) setLiftedIn(null);
  };
  const toggleTimeline = () =>
    setTimelineOpen((o) => {
      try {
        localStorage.setItem(TIMELINE_KEY, o ? "closed" : "open");
      } catch {
        /* a remembered panel state is a convenience */
      }
      return !o;
    });
  const [phase, setPhaseState] = useState<Phase>("idle");
  // What the voice is doing while something is being spoken (playback.ts),
  // and whether that is an old line replayed: laid over `phase`, never a
  // phase of its own, so the turn under it goes on and shows again after.
  const [voice, setVoice] = useState<Voice>("making");
  const [replaying, setReplaying] = useState(false);
  // The part of the last reply not heard yet, offered while nothing is going.
  const [rest, setRest] = useState<Rest | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Words for the dojo master that came back while Go was hidden, with a
  // practice answer already drafted in the box: kept apart (a chip above the
  // box) until sent or dismissed, never folded into the draft.
  const [heldRequest, setHeldRequest] = useState<string | null>(restored?.heldRequest ?? null);
  // The header's voices line, opened past its two lines on a phone.
  const [castOpen, setCastOpen] = useState(false);
  // Whether the cast line is cut off at two lines on a phone (only then is
  // its "more" toggle shown), measured after layout.
  const [castClamps, setCastClamps] = useState(false);
  const castLineRef = useRef<HTMLSpanElement | null>(null);
  // While a line waits for its speaker's voice to be drawn: nothing is
  // audible yet, so the status says so and Mochi isn't shown talking.
  const [findingVoice, setFindingVoice] = useState(false);
  // Which wait owns "Finding a voice…": only the owner clears it, so a late
  // wait finishing can't clear a newer one's, and Stop clears it outright.
  const findingOwner = useRef<object | null>(null);
  // A line about what just happened, under the status.
  const [notice, setNotice] = useState<string | null>(restored && !restored.ended ? "Picked up where you left off." : null);
  const [composer, setComposer] = useState(restored?.composer ?? "");
  useEffect(() => {
    composerTextRef.current = composer;
  }, [composer]);
  // The composer (and the recording behind it) speaks straight to the dojo
  // master, in the native language, rather than answering the practice.
  // `direct` is the composer's toggle. It turns on only when a recording to
  // the dojo master lands in the box, and off when the learner clears the
  // tag (×) or empties the box, on send, and when a recording goes straight
  // out with nothing drafted; a cancelled or unheard recording leaves it as
  // it was. The recording's own mode is fixed when it starts (directRef,
  // and recDirect for its label).
  const [direct, setDirect] = useState(restored?.direct ?? false);
  useEffect(() => {
    directTagRef.current = direct;
  }, [direct]);
  const directRef = useRef(false);
  const [recDirect, setRecDirect] = useState(false);
  // The mic level is written straight to the meter's width: it changes 20
  // times a second while recording, and a state update would re-render the
  // whole session (every glossed line) each time.
  const levelElRef = useRef<HTMLSpanElement | null>(null);
  const setLevel = useCallback((v: number) => {
    const el = levelElRef.current;
    if (el) el.style.width = `${Math.round(v * 100)}%`;
  }, []);
  const [playing, setPlaying] = useState<string | null>(null);
  const [chars, setChars] = useState(restored?.chars ?? 0);
  // This session's voices, drawn at Start (Random slots differ each session)
  // and kept until Restart, so every character keeps one voice throughout.
  const [cast, setCast] = useState<VoiceCastReply | null>(restored?.cast ?? null);
  const castRef = useRef<VoiceCastReply | null>(restored?.cast ?? null);
  const [waitSecs, setWaitSecs] = useState(0);
  const [showSettings, setShowSettings] = useState(settingsFirst);
  const [copyStatus, copy] = useCopyStatus();
  // The time budget: the pack's minutes (the Go tab's picker, live) plus
  // what +5 min added to this session, which never touches the pack.
  // `startedAt` is the pacing clock's origin: the first turn, or the moment
  // a length was picked mid-session. Each turn sends the time since then,
  // and the server turns it into the dojo master's clock line. Restart
  // starts it all over.
  const [extraMinutes, setExtraMinutes] = useState(restored?.extraMinutes ?? 0);
  const [startedAt, setStartedAt] = useState<number | null>(restored?.startedAt ?? null);
  const baseMinutes = validMinutes(pack.overrides.minutes);
  // A length picked mid-session means that many minutes from now: the clock
  // starts again at the pick, the budget is exactly the length picked (any
  // +5 min dropped; +5 min then extends from there). Counting from the
  // first turn instead would make "3 minutes" picked at minute 12 read as
  // 12 of 15 used, already closing time. Adjusted while rendering, React's
  // pattern for state that follows a prop; the ref follows in the effect
  // below. Keyed on the pick itself (`minutesPick`), not only on the value:
  // re-picking the length already shown (after it ran out, say) restarts
  // the clock too. A length that changes without a pick (another pack
  // loaded mid-session) is treated the same, once the remembered length has
  // loaded: its coming in after a reload is neither.
  const [lastPick, setLastPick] = useState({ pick: minutesPick, base: restored ? restored.baseMinutes : baseMinutes });
  if (minutesPick !== lastPick.pick || (minutesReady && baseMinutes !== lastPick.base)) {
    setLastPick({ pick: minutesPick, base: baseMinutes });
    if (startedAt != null) {
      setStartedAt(Date.now());
      setExtraMinutes(0);
    }
  }
  // Capped where the server stops believing a budget (it would otherwise
  // drop the clock altogether).
  const budget = baseMinutes == null ? null : Math.min(MAX_MINUTES, baseMinutes + extraMinutes);
  const startedAtRef = useRef<number | null>(restored?.startedAt ?? null);
  // Turns chain through callbacks made in earlier renders (hands-free:
  // reply → listen → auto-stop → next turn; the "Play the reply" notice), so
  // a turn reads the budget and the pack from here at request time, never
  // from its closure: a +5 min or a new length counts from the next turn.
  const budgetRef = useRef(budget);
  const packRef = useRef(pack);
  const titleRef = useRef(title);
  const previousRef = useRef(previous);
  const drillRef = useRef(drill);
  useEffect(() => {
    previousRef.current = previous;
    drillRef.current = drill;
    budgetRef.current = budget;
    packRef.current = pack;
    titleRef.current = title;
    // A mid-session pick moves the clock's origin in state; the turn reads the ref.
    startedAtRef.current = startedAt;
  });

  // The saved conversation (docs/DATA.md §Conversations). Made by the
  // session's first turn (POST /api/conversations), ended by End, Restart,
  // leaving Go and Close, not by the page going (a reload picks it up again);
  // a turn after that starts the next one. `creating` is a creation on its way, so a second turn waits for it
  // rather than making another. `saving` is what the header says: null
  // before the first turn, else whether turns are being stored (and why
  // not). `sessionEpoch` moves on at Restart and unmount, so a creation that
  // lands for a session already gone is ended, not adopted. `unsavedFrom` is
  // the first transcript entry no conversation holds while saving is off
  // (creating one failed, or a reply came after its conversation ended): the
  // next conversation starts there, so those turns are stored after all.
  // `inFlight` is each conversation's turn request on its way: ending waits
  // for it, so the turn is stored in the conversation it was sent for.
  const convRef = useRef<SavedConversation | null>(restored?.conversation ?? null);
  const creating = useRef<Promise<SavedConversation | null> | null>(null);
  // A random scene's scenario, as the server drew it for this session's
  // first conversation. A later conversation of the same session (the
  // first ended while the session stayed open: Go left, two idle hours,
  // another device's End) asks to keep it, so the scene doesn't change
  // mid-transcript, and a turn that must run unsaved plays it. Restart
  // forgets it, and Close unmounts the session, so the next Start draws
  // again.
  const drawnRef = useRef<string | null>(restored?.drawn ?? null);
  // The session's latest conversation, kept when it ends: the next one this
  // session makes names it (ConversationCreateRequest.continues).
  const continuesRef = useRef<string | null>(restored?.continues ?? null);
  // The latest that stored something the learner said: End's recap is its.
  const answeredRef = useRef<string | null>(restored?.answered ?? null);
  // The scene the last turn played: the draft may hold another by now.
  const [playedScene, setPlayedScene] = useState<string | null>(restored?.scene ?? null);
  const sessionEpoch = useRef(0);
  const unsavedFrom = useRef<number | null>(restored?.unsavedFrom ?? null);
  const inFlight = useRef(new Map<string, Promise<unknown>>());
  /** When this page last dropped a turn on its way, by its conversation
   *  ("" unsaved): the server may hold that turn a moment longer (turnResend). */
  const droppedTurns = useRef(new Map<string, number>());
  // How many times the conversation has been closed (closeConversation), and
  // the ids an End was already sent for.
  const closes = useRef(0);
  const endsSent = useRef(new Set<string>());
  const [saving, setSaving] = useState<{ on: true } | { on: false; why: string } | null>(() => {
    if (restored?.unsavedFrom != null) return { on: false, why: "the server could not store the last turn" };
    return restored && (restored.ended ? restored.recapId : restored.conversation) ? { on: true } : null;
  });
  // End was pressed: the session is over on screen (the transcript stays to
  // read and copy), until Restart.
  const [ended, setEnded] = useState(restored?.ended ?? false);
  // The conversation End closed, for its recap under the transcript.
  const [recapId, setRecapId] = useState<string | null>(restored?.recapId ?? null);

  // Mutable session plumbing the async flows read without stale closures.
  const entriesRef = useRef<VoiceHistoryItem[]>(restored?.entries ?? []);
  // When something was last said, and the part of a streamed reply that is
  // on screen before it is whole (never kept: nothing of it is stored yet).
  const saidAt = useRef(restored?.at ?? 0);
  const partial = useRef<VoiceHistoryItem | null>(null);
  // The session was dropped (a switch, Close): nothing is kept until the
  // next turn.
  const dropped = useRef(false);
  const buildsOnRef = useRef<ConversationSummary["buildsOn"]>(restored?.buildsOn ?? null);
  const onBuildsOn = useCallback(
    (b: ConversationSummary["buildsOn"], made = false) => {
      buildsOnRef.current = b;
      showBuildsOn?.(b, made);
    },
    [showBuildsOn],
  );
  const recRef = useRef<Recording | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);
  // The turn whose reply isn't whole yet. `silence` stops the lines of it
  // already playing without cancelling it (leaving Go keeps a reply on its
  // way, as it does one still being thought).
  const turnRef = useRef<{ silence: () => void } | null>(null);
  // Who may speak: the reply being delivered, or a replay over it.
  const [talk] = useState(floor);
  // Every clip playing right now: usually one, two while lines overlap.
  const audiosRef = useRef(new Set<HTMLAudioElement>());
  // The ones stopped from outside the page, or held by the browser.
  const heldAudio = useRef(new Set<HTMLAudioElement>());
  const urls = useRef(new Map<string, Promise<string>>());
  // The rate a clip plays at when it isn't 1, by its object URL: a slow
  // piece from a voice that can't slow down itself (api.ts SpokenClip).
  const rates = useRef(new Map<string, number>());
  // The learner's playback speed (src/sceneSpeed.ts): read by every clip as
  // it starts, and pushed to the ones already playing when it changes, so a
  // press is heard at once.
  const [speed, setSpeedState] = useState<SceneSpeed>(() => readSceneSpeed(readPref(languageId, "scene-speed")));
  const speedRef = useRef<number>(speed);
  const setSpeed = (s: SceneSpeed) => {
    speedRef.current = s;
    setSpeedState(s);
    keepPref(languageId, "scene-speed", String(s));
    for (const a of audiosRef.current) if (!recorded.current.has(a)) a.playbackRate = clipRate(s, ownRates.current.get(a));
  };
  // Each playing clip's own rate (a slow piece's stretch), so a speed change
  // mid-line keeps it.
  const ownRates = useRef(new WeakMap<HTMLAudioElement, number>());
  // The learner's own recordings, which no speed setting touches.
  const recorded = useRef(new WeakSet<HTMLAudioElement>());
  // Segment keys already counted in "characters spoken".
  const counted = useRef(new Set<string>());
  const settingsRef = useRef<VoiceSettings | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  // The dock's height, for the page to leave room under itself on a phone,
  // where the dock is fixed over it (index.css .talk-dock, --dock). 0 while
  // the Go tab is hidden and on a wide screen, where it takes its own room.
  const dockRef = useRef<HTMLDivElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const dockLive = entries.length > 0 && !ended;
  useLayoutEffect(() => {
    const el = dockRef.current;
    if (!dockLive || !el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--dock", `${getComputedStyle(el).position === "fixed" ? el.offsetHeight : 0}px`);
    measure();
    // A frame later: the height set here resizes the transcript, which has an
    // observer of its own, and within one frame that is a loop.
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      root.style.removeProperty("--dock");
    };
  }, [dockLive]);
  // The session takes a phone's screen when it starts: the conversation
  // between the bars and the controls. Again when the session's parts arrive
  // (with the first reply) and push it down; after that the page is the
  // learner's to scroll.
  const hasPlan = plan.length > 0;
  useLayoutEffect(() => {
    const el = dockRef.current;
    if (!dockLive || !el || getComputedStyle(el).position !== "fixed") return;
    el.parentElement?.querySelector('[data-testid="voice-transcript"]')?.scrollIntoView({ block: "start" });
  }, [dockLive, hasPlan]);
  // The tag and the box's text as of the latest render, for code that runs
  // after an await (the hands-free re-listen, a transcript landing) and must
  // not see the values from the render that started it.
  const directTagRef = useRef(false);
  const composerTextRef = useRef("");
  const hasEntries = entries.length > 0;
  const reviewOn = !!reply?.settings.review;
  // The box grows with what's in it (up to its max height, then scrolls).
  // Measured before paint so it never flickers a line short; only when the
  // text (or the placeholder that sizes an empty box) changes, since each
  // measure forces a layout.
  useLayoutEffect(() => {
    const el = composerRef.current;
    if (el) fitComposer(el);
  }, [composer, direct, hasEntries, reviewOn]);
  // …and when its width changes (Talk becomes Cancel + Done, a resize, a
  // phone turned sideways): the same text may need another line.
  useEffect(() => {
    const el = composerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fitComposer(el);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasEntries]);
  // The phase as the async flows see it (state lags a render behind).
  const phaseRef = useRef<Phase>("idle");
  // Talk becomes Cancel + Done while recording and back after. Keyboard
  // focus on one follows to the other, rather than dropping to the page.
  const talkRef = useRef<HTMLButtonElement | null>(null);
  const doneRef = useRef<HTMLButtonElement | null>(null);
  const micFocus = useRef(false);
  useLayoutEffect(() => {
    if (!micFocus.current) return;
    if (phase === "recording") doneRef.current?.focus();
    else if (phase !== "opening" && (!document.activeElement || document.activeElement === document.body)) {
      talkRef.current?.focus();
      micFocus.current = false;
    }
  }, [phase]);

  const settings = reply?.settings ?? null;
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const locale = reply?.locales.target ?? null;
  const nativeLocale = reply?.locales.native ?? null;
  // The translate button names the language it translates into, by its
  // code ("EN", "ZH", "SV"), not the first letters of its English name.
  const trLabel = nativeLocale?.split(/[-_]/)[0]?.toUpperCase() || "Tr";
  // Each master line's translation (what its translate button shows).
  const translations = useLineTranslations(entries, glosses, locale);
  const hints = useMemo(() => sessionHints(entries, plan, locale), [entries, plan, locale]);
  const anyTranslation = translations.some((ls) => ls.some(Boolean));
  // Everyone in the scene so far, for the header.
  const people = useMemo(() => sceneCast(entries), [entries]);
  const guests = useMemo(() => guestsIn(entries), [entries]);
  // The header names who has spoken: someone only cast is still to come.
  const heard = useMemo(() => heardIn(entries), [entries]);
  const shownPeople = useMemo(() => people.filter((p) => heard.has(p.key)), [people, heard]);
  // Each person's voice, by name, as `heldBy` last had it.
  const [voiceNames, setVoiceNames] = useState<Record<string, string>>(() => namesOf(restoredVoices(restored?.held, restored?.entries)));
  // The slots heard this session (and the narrator's), so the header lists
  // only the voices in play.
  const usedSlots = useMemo(() => {
    const out = new Set<string>();
    for (const e of entries) {
      if (e.role !== "master") continue;
      for (const l of e.lines) if (l.speaker !== "narrator" && l.gender) out.add(`${l.speaker}:${l.gender}`);
      for (const n of e.castNotes ?? []) out.add(n.slot);
    }
    return out;
  }, [entries]);
  // Is the cast line cut off at two lines (a phone)? Then, and only then,
  // it gets its "more" toggle. Its full height (scrollHeight, whether it is
  // clamped now or open) against two lines; again when its text or width
  // changes.
  useLayoutEffect(() => {
    const el = castLineRef.current;
    if (!el) {
      setCastClamps(false);
      return;
    }
    const measure = () => {
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
      setCastClamps(el.scrollHeight > lh * 2 + 2);
    };
    measure();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [cast, shownPeople, voiceNames, usedSlots, castOpen, reply]);
  // Who has which voice, by person ("character:female|doña carmen",
  // personKey), for the whole session: two people never share one while the
  // provider has another, and one who comes back speaks as before with no
  // /cast call. The cast's own voice for a tag goes to the first person it
  // fits (tagVoiceFits); `drawFails` caps the redraws of one person whose
  // search keeps failing.
  const heldBy = useRef(restoredVoices(restored?.held, restored?.entries));
  const drawFails = useRef(new Map<string, number>());
  // Draws on their way, by person, and which cast they belong to (Restart
  // or a whole new cast moves it on, and an older draw's answer is dropped).
  const drawing = useRef(new Map<string, Promise<void>>());
  // Every mid-session draw goes through one queue, one /cast at a time
  // (requestDraw): a second person's draw, for the same tag or another,
  // waits for the first, so it can steer clear of the voice that one got,
  // and the draws never take both paid slots from the line playing.
  // The queue outlives renders; it calls the latest render's runDraw (its
  // locale and pack), set by the effect below.
  const runDrawRef = useRef<(b: DrawBatch, signal: AbortSignal) => Promise<void>>(() => Promise.resolve());
  const drawsRef = useRef<DrawQueue | null>(null);
  drawsRef.current ??= drawQueue((b, signal) => runDrawRef.current(b, signal));
  useEffect(() => {
    runDrawRef.current = runDraw;
  });
  // A retry after a failed or timed-out draw runs in the background (lines
  // play in the voice in use meanwhile); its voice waits here and is taken
  // up at the next turn (recast), so a voice never changes mid-turn.
  const retrying = useRef(new Map<string, Promise<void>>());
  const deferred = useRef(new Map<string, { slot: string; held: HeldVoice }>());
  const castEpoch = useRef(0);
  const slots = reply?.slots[mode] ?? (["narrator:female", "narrator:male", "character:female", "character:male"] as VoiceSlot[]);

  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };

  const setSession = (next: VoiceHistoryItem[]) => {
    saidAt.current = Date.now();
    entriesRef.current = next;
    setEntries(next);
  };

  // Pronunciation in conversation (docs/VOICE.md §Pronunciation in
  // conversation): the coaching dial (adults in a Mandarin
  // session; kids have none and are always gentle), read by the async
  // turn flow through its ref; the tone marks of the learner's lines, by
  // entry index, with the take each was scored on (held in memory only);
  // and the last recording sent for transcription, for its line's marks.
  // In a language the word check measures (ld-ne0.17) the dial shows only
  // with Azure's keys set: there is no local word scorer, so without them
  // it would be a control that does nothing.
  const dialKind: "tones" | "words" | null = mode !== "adult" ? null : scoresTonesHere(locale) ? "tones" : wordCheckLocale(locale) && reply?.configured.azure ? "words" : null;
  const showDial = dialKind !== null;
  // Remembered per language (App remounts on a switch, so another learner or
  // language starts from its own).
  const [coaching, setCoachingState] = useState<Coaching>(() => COACHING.find((c) => c === readPref(languageId, "coaching")) ?? "light");
  const coachingRef = useRef<Coaching>(coaching);
  const setCoaching = (c: Coaching) => {
    coachingRef.current = c;
    setCoachingState(c);
    keepPref(languageId, "coaching", c);
  };
  // Back from a reload the marks are there, without the recordings.
  const [tones, setTones] = useState<ReadonlyMap<number, LineTones>>(() => new Map(restored?.tones.map(([i, reply]) => [i, { reply: reply as LineTones["reply"], take: null }])));
  const takeRef = useRef<{ text: string; wav: Blob } | null>(null);
  // The learner's recordings by transcript entry (src/hearBack.ts), in this
  // page's memory only: a reload or the next session forgets them. Words
  // still waiting to be sent keep theirs beside them.
  const [takes, setTakes] = useState<ReadonlyMap<number, Take>>(new Map());
  const boxTake = useRef(new WaitingTake());
  const heldTake = useRef(new WaitingTake());

  useEffect(() => {
    let live = true;
    getVoiceSettings(langs).then(
      (r) => live && (setReply(r), setLoadError(null)),
      (e) => live && setLoadError(errText(e)),
    );
    return () => {
      live = false;
    };
  }, [langs]);

  // Where the session is, in words (playback.ts), and the seconds of the wait
  // it is in, from 0 again whenever the wait is for something else.
  const statusFor = (secs: number): Status | null => sessionStatus({
    phase, voice: findingVoice ? "finding" : voice, replaying, kids: mode === "kids", secs,
    ends: settings?.turn === "pause" ? ` — ends after ${(settings.silenceMs / 1000).toFixed(1)} s of quiet` : settings?.review ? " — tap ■ when you've finished" : " — tap ■ to send",
    direct: recDirect ? langs.native || "your language" : null,
  });
  const now = statusFor(waitSecs);
  const waitKey = now?.waiting ? now.say : null;
  useEffect(() => {
    if (!waitKey) return;
    const start = Date.now();
    const t = window.setInterval(() => setWaitSecs(Math.round((Date.now() - start) / 1000)), 500);
    return () => {
      window.clearInterval(t);
      setWaitSecs(0);
    };
  }, [waitKey]);

  // Every async flow (open mic → record → transcribe → turn → speak) captures
  // this generation when it starts and gives up after any await that finds it
  // changed. Stop, Restart and Close bump it, so nothing in flight — a mic
  // still opening, a WAV still encoding — can carry on after the learner has
  // moved on: no orphaned mic, no paid call or audio with no UI behind it.
  const genRef = useRef(0);

  // Leaving the panel stops everything: no mic left open, no audio playing on.
  // It doesn't end the saved conversation, and neither does the page going
  // away (a reload, the tab shut): the session is kept (below) and picked up
  // again, and one nobody comes back to ends after two idle hours. Close ends
  // it, and a learner or language switch (onBeforeSwitch), before the switch,
  // while this page's headers still name the conversation's learner and
  // language: after it the server would refuse the End as stale.
  useEffect(() => {
    const cache = urls.current;
    const gen = genRef;
    const audios = audiosRef;
    const epoch = sessionEpoch;
    const offSwitch = onBeforeSwitch(() => {
      dropped.current = true;
      keeper.drop();
      return closeConversation(true);
    });
    return () => {
      offSwitch();
      epoch.current += 1;
      gen.current += 1;
      ctrlRef.current?.abort();
      talk.clear();
      recRef.current?.cancel();
      for (const a of audios.current) a.pause();
      for (const p of cache.values()) void p.then(URL.revokeObjectURL, () => {});
    };
  }, [keeper, talk]);

  // What the Go tab shows of a restored session.
  useEffect(() => {
    if (!restored) return;
    onDrawn?.(restored.drawn);
    showBuildsOn?.(restored.buildsOn);
    // Once: the callbacks are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored]);

  // Keep the session as it goes (liveSession.ts). Written as each thing that
  // is part of it lands, without a reply still streaming; the box a moment
  // after the typing stops, and when the page is put away.
  const keepNow = useRef(() => {});
  useEffect(() => {
    keepNow.current = () => {
      if (dropped.current) return;
      const shown = entriesRef.current;
      const whole = partial.current && shown[shown.length - 1] === partial.current ? shown.slice(0, -1) : shown;
      if (!whole.length) return keeper.drop();
      keeper.write({
        v: 1,
        at: saidAt.current,
        entries: whole,
        plan,
        conversation: convRef.current,
        unsavedFrom: unsavedFrom.current,
        startedAt,
        baseMinutes: lastPick.base,
        extraMinutes,
        drawn: drawnRef.current,
        continues: continuesRef.current,
        answered: answeredRef.current,
        scene: playedScene,
        buildsOn: buildsOnRef.current,
        cast: castRef.current,
        held: [...heldBy.current],
        tones: [...tones].map(([i, t]) => [i, t.reply]),
        composer,
        direct,
        heldRequest,
        chars,
        ended,
        recapId,
      });
    };
  });
  useEffect(() => keepNow.current(), [entries, plan, cast, voiceNames, startedAt, extraMinutes, saving, tones, direct, heldRequest, ended, recapId, chars, playedScene]);
  useEffect(() => {
    const t = window.setTimeout(() => keepNow.current(), 500);
    return () => window.clearTimeout(t);
  }, [composer]);
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") keepNow.current();
    };
    keeper.leaving = () => keepNow.current();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      keeper.leaving = null;
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [keeper]);
  // And no reload that can wait comes in the middle of it (an ended one is
  // only there to read, and comes back the same).
  useEffect(() => {
    keepPage("go", hasEntries && !ended);
    return () => keepPage("go", false);
  }, [hasEntries, ended]);

  /** A conversation deleted on the server: End must not offer its recap. */
  function forget(id: string) {
    if (continuesRef.current === id) continuesRef.current = null;
    if (answeredRef.current === id) answeredRef.current = null;
  }

  /** Bring `shown` up to date with the conversation the server has: a reply
   *  it stored that this page never got (the page went, or the phone slept,
   *  as it landed). True when one was added. A conversation that has ended
   *  meanwhile (another device, two idle hours) or is gone is let go: the
   *  next turn makes another. Throws when the server can't be asked. */
  async function catchUp(shown: VoiceHistoryItem[]): Promise<boolean> {
    const c = convRef.current;
    if (!c) return false;
    const stored: VoiceHistoryItem[] = [];
    let over = false;
    try {
      for (let from: number | null = 0; from != null; ) {
        const r: Awaited<ReturnType<typeof getConversation>> = await getConversation(c.id, from);
        over = r.conversation.endedAt != null;
        for (const { idx: _i, at: _a, durationMs: _d, costUsd: _c, ...item } of r.turns) stored.push(item as VoiceHistoryItem);
        from = r.nextFrom;
      }
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      over = true;
      forget(c.id);
    }
    if (convRef.current?.id !== c.id) return false;
    // A turn stored as the page went counts for End's recap like any other.
    if (stored.some((t) => t.role === "learner" && t.text.trim())) answeredRef.current = c.id;
    if (over) {
      convRef.current = null;
      setSaving((s) => (s?.on ? null : s));
    }
    const more = entriesRef.current === shown ? withStored(shown, c.start, stored) : null;
    if (more) setSession(more);
    return !!more;
  }

  // Back from a reload: whatever the server finished meanwhile.
  useEffect(() => {
    if (restored && !restored.ended) catchUp(restored.entries).catch(() => {});
    // Its End may have been waiting on a turn the page took with it: the
    // recap card waits for it. Ending twice is harmless.
    const page = getPageLearner();
    if (restored?.ended && restored.recapId && page) void endConversation(restored.recapId, page);
    // Once, for the session this mount started from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored]);

  /** The learner's last line has no reply (the page or the network went
   *  while it was on its way, it failed, or Stop): ask for it again. */
  async function askAgain() {
    const shown = entriesRef.current;
    const last = shown[shown.length - 1];
    if (last?.role !== "learner" || phaseRef.current !== "idle") return;
    // A replay going: asking again is moving on.
    stopAll();
    setError(null);
    setNotice(null);
    const gen = genRef.current;
    setPhase("thinking");
    try {
      const landed = await catchUp(shown);
      if (gen !== genRef.current) return;
      const reply = entriesRef.current[entriesRef.current.length - 1];
      if (landed && reply?.role === "master") {
        void playReply(entriesRef.current.length - 1, 0);
        return;
      }
    } catch (e) {
      if (gen !== genRef.current) return;
      setPhase("idle");
      setError(errText(e));
      return;
    }
    setSession(shown.slice(0, -1));
    void runTurn(last.text, gen);
  }

  // Another tab opened: the session stays (Go is only hidden), the dojo
  // master stops talking and the mic closes. Work already paid for is kept:
  // a turn on its way lands in the transcript without playing (runTurn), and
  // a transcription lands in the box instead of being sent (finishListening).
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
    if (active) return;
    // Leaving Go ends the saved conversation (DATA.md). The session on
    // screen stays, and carrying on after coming back saves into a new
    // conversation from that turn on. A turn still on its way is stored in
    // this one first: closeConversation sends End once it has its answer.
    // Nothing is being saved until that next turn, so the header stops
    // saying so (an "isn't being saved" reason stays: still true).
    closeConversation();
    setSaving((s) => (s?.on ? null : s));
    keepNow.current();
    const p = phaseRef.current;
    if (p === "recording" || p === "opening") {
      stopAll();
      setNotice("The recording stopped when you left Go — tap the wave to try again.");
    } else if (turnRef.current || p === "transcribing") {
      // On its way: kept, in silence.
      talk.clear();
      setReplaying(false);
      setPlaying(null);
      turnRef.current?.silence();
    } else if (p === "speaking" || talk.replaying) {
      stopAll();
    }
    // stopAll only touches refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Saves can overlap (a slider sends one per step); only the newest one's
  // answer may replace the settings, or an older answer arriving last would
  // undo a later change on screen and then, via the next merge, on disk.
  const saveSeq = useRef(0);
  const update = useCallback(
    (patch: Partial<VoiceSettings>) => {
      const seq = ++saveSeq.current;
      setReply((r) => (r ? { ...r, settings: { ...r.settings, ...patch } } : r));
      saveVoiceSettings(patch, langs).then(
        (r) => seq === saveSeq.current && setReply(r),
        (e) => setError(`Could not save the setting: ${errText(e)}`),
      );
    },
    [langs],
  );

  /** Stop whatever is happening: the request in flight, the audio (a replay
   *  too), the mic, and anything still on its way to starting one of those.
   *  What was left of a whole reply is offered again (`rest`); one still
   *  being written is dropped with its turn, and "Ask again" offers that. */
  function stopAll() {
    const cutOff = talk.delivery;
    const said = cutOff && !turnRef.current ? entriesRef.current[cutOff.idx] : null;
    if (said?.role === "master") setRest(restOf(cutOff, said.lines.length, "stopped"));
    turnRef.current = null;
    talk.clear();
    setReplaying(false);
    heldAudio.current.clear();
    genRef.current += 1;
    findingOwner.current = null;
    setFindingVoice(false);
    ctrlRef.current?.abort();
    ctrlRef.current = null;
    recRef.current?.cancel();
    recRef.current = null;
    for (const a of audiosRef.current) a.pause();
    audiosRef.current.clear();
    setPlaying(null);
    setLevel(0);
    setPhase("idle");
  }

  /** End `c`, once: a conversation can be closed by more than one path
   *  (leaving Go, then the creation that was on its way answering). */
  function endOnce(c: SavedConversation): Promise<void> {
    if (endsSent.current.has(c.id)) return Promise.resolve();
    endsSent.current.add(c.id);
    return endConversation(c.id, c.page);
  }

  /** End `c` once its turn on the way, if any, has its answer, so that turn
   *  is stored in it (the server's End also waits for a turn it already
   *  holds, but can't know of one still in the network). */
  function endAfterTurn(c: SavedConversation) {
    void turnsSettled(inFlight.current, c.id).then(() => endOnce(c));
  }

  /** Close the session's saved conversation: fire and forget, only refs, so
   *  it is safe from any closure. Bumps `closes`, which every turn checks
   *  against the value it started with (conversationFor), so a conversation
   *  a turn makes after this — its creation still on its way, or not even
   *  asked for yet because the turn was loading its cast — is never adopted
   *  and is ended after that turn (conversationLife.ts). The open one is
   *  ended after its turn on the way; `now` (Close, a learner or language
   *  switch) ends it at once, the turn going with the panel.
   *  Resolves when that End has been answered (the switch waits for it).
   *  The next turn starts a new one. */
  function closeConversation(now = false): Promise<void> {
    closes.current += 1;
    const c = convRef.current;
    const pending = creating.current;
    convRef.current = null;
    creating.current = null;
    if (c) {
      if (now) return endOnce(c);
      endAfterTurn(c);
    } else if (pending && now) {
      // The panel is going: whatever lands is ended (its own fate check
      // would wait for a turn that won't come).
      return pending.then((made) => (made ? endOnce(made) : undefined));
    }
    return Promise.resolve();
  }

  /** The conversation this turn saves into, made now when there is none.
   *  It begins at `here` (this turn's transcript index), or earlier, where
   *  saving stopped (`unsavedFrom`): its first turn then stores the turns
   *  before it too. null when it can't be made: the session goes on
   *  unsaved, and the header says so; the next turn tries again. Not
   *  cancelled by Stop: a conversation made for a turn that was then
   *  stopped is the one the next turn uses. `life` is `closes` as the turn
   *  found it when it began: a close since then (or Go hidden now) means
   *  the conversation is the turn's alone, ended after it, never the
   *  session's (conversationFate). */
  function conversationFor(turnPack: PackInput, here: number, life: number): Promise<SavedConversation | null> {
    if (convRef.current) return Promise.resolve(convRef.current);
    if (creating.current) return creating.current;
    const epoch = sessionEpoch.current;
    const page = getPageLearner() ?? { learnerId: "", languageId: "" };
    const start = Math.min(unsavedFrom.current ?? here, here);
    const keep = keepDrawn(turnPack, drawnRef.current);
    const made: Promise<SavedConversation | null> = createConversation({ mode, pack: turnPack, title: titleRef.current, ...keep, ...(continuesRef.current ? { continues: continuesRef.current } : {}), ...(previousRef.current ? { previous: previousRef.current } : {}) }).then(
      ({ conversation }) => {
        const c = { id: conversation.id, start, page };
        if (creating.current === made) creating.current = null;
        if (epoch === sessionEpoch.current) continuesRef.current = conversation.id;
        // Whether it builds on an earlier attempt, for the Go tab's line.
        if (epoch === sessionEpoch.current) onBuildsOn?.(conversation.buildsOn, true);
        // The scene a random draw gave this session (the server's draw;
        // the turns play it from the conversation), for the Go tab to show.
        if (conversation.randomScene && conversation.scenarioId && epoch === sessionEpoch.current) {
          drawnRef.current = conversation.scenarioId;
          onDrawn?.(conversation.scenarioId);
        }
        const fate = conversationFate({ madeInEpoch: epoch, epochNow: sessionEpoch.current, live: activeRef.current && closes.current === life });
        if (fate === "drop") {
          // Restart, End or Close came first: no turn will use it.
          endOnce(c);
          return null;
        }
        if (fate === "end-after-turn") {
          // Go was left (or the session closed) while this turn was on its
          // way: the turn is stored in it, then it ends. Registered after
          // the turn's own await on `made`, so the turn's request is in
          // inFlight by the time this looks.
          void made.then(() => endAfterTurn(c));
          return c;
        }
        convRef.current = c;
        unsavedFrom.current = null;
        setSaving({ on: true });
        return c;
      },
      (e: unknown) => {
        if (creating.current === made) creating.current = null;
        if (epoch === sessionEpoch.current) {
          unsavedFrom.current = start;
          setSaving({ on: false, why: errText(e) });
        }
        return null;
      },
    );
    creating.current = made;
    return made;
  }

  /** Wait for a voice draw with "Finding a voice…" showing, until the draw
   *  lands or `signal` aborts (Stop, Restart, a new turn): a draw that hangs
   *  never holds playback or the status. */
  async function waitForDraw(draw: Promise<void>, signal: AbortSignal) {
    const token = {};
    findingOwner.current = token;
    setFindingVoice(true);
    let onAbort = () => {};
    try {
      await Promise.race([
        draw,
        new Promise<void>((resolve) => {
          onAbort = () => resolve();
          if (signal.aborted) resolve();
          else signal.addEventListener("abort", onAbort, { once: true });
        }),
      ]);
    } finally {
      signal.removeEventListener("abort", onAbort);
      if (findingOwner.current === token) {
        findingOwner.current = null;
        setFindingVoice(false);
      }
    }
  }

  function freshCtrl() {
    ctrlRef.current?.abort();
    const c = new AbortController();
    ctrlRef.current = c;
    return c;
  }

  /** One segment's audio, fetched once and kept for replay. Each segment is
   *  said in its own language (target or native) by `who`'s voice (the
   *  line's slot in this session's cast when not given). The cache key
   *  carries all that is asked for (clipKey), so neither a clip made before a
   *  voice was redrawn nor one of a dropped reply's line is ever played in
   *  place of the new one. */
  function audioFor(base: string, line: VoiceLine, seg: VoiceSegment, signal: AbortSignal, who?: SpeakAs, retry = false): Promise<string> {
    const as = who ?? { voice: castVoiceFor(castRef.current, line), fallback: castFallbackFor(castRef.current, line) };
    if (!locale) return Promise.reject(new Error("no locale for the target language"));
    const ask = { speaker: line.speaker, gender: line.gender ?? null, text: seg.text, locale, lang: seg.lang, ...(seg.slow ? { pace: "slow" as const } : {}), nativeLocale: nativeLocale ?? undefined, voice: as.voice, fallback: as.fallback, provider: castRef.current?.provider };
    const key = clipKey(base, ask);
    let p = urls.current.get(key);
    if (!p) {
      // A refetch (after someone else's abort, or a replay after a failed
      // fetch left the cache) is the same line, not more of it.
      if (!counted.current.has(key)) {
        counted.current.add(key);
        setChars((c) => c + seg.text.length);
      }
      p = within((s) => speakLine(ask, s), SPEAK_TIMEOUT_MS, "The voice took too long to answer.", signal).then((clip) => {
        const url = URL.createObjectURL(clip.blob);
        if (clip.playbackRate !== 1) rates.current.set(url, clip.playbackRate);
        return url;
      });
      const mine = p;
      urls.current.set(key, mine);
      // A failed fetch leaves the cache (this handler runs before the
      // caller's, so a retry below finds the slot empty).
      mine.catch(() => {
        if (urls.current.get(key) === mine) urls.current.delete(key);
      });
    }
    // The cached fetch carries the signal of whoever started it. When that
    // caller was stopped (a prefetch cut off by tapping ▶, a "yes?" cut off
    // by a second tap) but this one wasn't, fetch again rather than inherit
    // their abort and play nothing. Once: a second abort is its own.
    return p.catch((e: unknown) => {
      if (isAbort(e) && !signal.aborted && !retry) return audioFor(base, line, seg, signal, as, true);
      throw e;
    });
  }

  /** Play one clip. Resolves when it ends, or `leadMs` before it ends when
   *  the next line overlaps it; the clip then plays on to its end (or until
   *  Stop) while the next one starts. A clip stopped from outside the page (a
   *  media key, a headset, a call) or that the browser won't start by itself
   *  is neither over nor failed: it is held, the status says so, and it goes
   *  on with `resumeAudio` or the same key. */
  function playUrl(url: string, signal: AbortSignal, leadMs = 0, asRecorded = false): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) return resolve();
      const a = new Audio(url);
      // A slow piece the voice couldn't slow: stretched here, pitch kept
      // (the browser's default; said outright because tones depend on it).
      // Times the learner's speed (src/sceneSpeed.ts); the clip keeps its
      // own rate so a speed change mid-line can be applied to it.
      const own = rates.current.get(url);
      if (own) ownRates.current.set(a, own);
      a.preservesPitch = true;
      // The learner's own recording is never sped up or slowed: it is there
      // to be judged as it was said.
      if (asRecorded) recorded.current.add(a);
      a.playbackRate = asRecorded ? 1 : clipRate(speedRef.current, own);
      audiosRef.current.add(a);
      let poll = 0;
      const gone = () => {
        audiosRef.current.delete(a);
        heldAudio.current.delete(a);
        signal.removeEventListener("abort", stop);
        window.clearInterval(poll);
      };
      const finish = () => {
        gone();
        resolve();
      };
      const fail = (e: unknown) => {
        gone();
        reject(e);
      };
      const stop = () => {
        finish();
        a.pause();
      };
      const hold = (why: "paused" | "blocked") => {
        // Ours (Stop, a replay) have left the set by now.
        if (!audiosRef.current.has(a)) return;
        heldAudio.current.add(a);
        setVoice(why);
      };
      a.onended = finish;
      a.onerror = () => fail(new Error("the browser could not play that audio"));
      // Every clip also "pauses" as it ends.
      a.onpause = () => {
        if (!a.ended) hold("paused");
      };
      a.onplaying = () => {
        heldAudio.current.delete(a);
        if (audiosRef.current.has(a) && !heldAudio.current.size) setVoice("audible");
      };
      signal.addEventListener("abort", stop, { once: true });
      // Watch the time left: timeupdate fires only ~4 times a second, too
      // coarse for a 0.3 s overlap.
      if (leadMs > 0) {
        poll = window.setInterval(() => {
          // The lead is wall time, the clip's clock is media time: at a
          // playback rate of 0.8 the last 0.4 s of the clip lasts 0.5 s.
          if (Number.isFinite(a.duration) && (a.duration - a.currentTime) / (a.playbackRate || 1) <= leadMs / 1000) {
            window.clearInterval(poll);
            resolve();
          }
        }, 25);
      }
      a.play().catch((e: unknown) => {
        const name = (e as Error)?.name;
        // Paused before it had begun is an AbortError here, not a failure.
        if (name === "NotAllowedError") hold("blocked");
        else if (name === "AbortError") hold("paused");
        else fail(e);
      });
    });
  }

  /** Set the held clips going again (the status line's Resume). */
  function resumeAudio() {
    // Still refused: it stays held, and the button stays.
    for (const a of heldAudio.current) a.play().catch(() => {});
  }

  /** Wait for a streamed turn's next lines; Stop cuts it short. */
  function untilChanged(feed: LineFeed, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        signal.removeEventListener("abort", done);
        resolve();
      };
      signal.addEventListener("abort", done, { once: true });
      void feed.changed().then(done);
    });
  }

  /** Wait between lines; Stop cuts it short. */
  function pause(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const t = window.setTimeout(done, ms);
      function done() {
        window.clearTimeout(t);
        signal.removeEventListener("abort", done);
        resolve();
      }
      signal.addEventListener("abort", done, { once: true });
    });
  }

  /** Who says a line of entry `entryIdx`: its own name, else (a line from
   *  before lines had one) whoever its tag's CAST lines had named by then,
   *  or the tag's nameless one when the dojo master never said. */
  function personFor(entryIdx: number, lineIdx: number, line: VoiceLine): string | undefined {
    const slot = castSlotFor(castRef.current, line);
    if (!slot) return undefined;
    if (line.speaker === "narrator") return personKey(slot, "");
    const name = line.name || peopleIn(entriesRef.current.slice(0, entryIdx + 1)).names[entryIdx]?.[lineIdx];
    return personKey(slot, name ?? "");
  }

  /** The voice (and refusal fallback) a line is said in: its person's own,
   *  else its slot's in this session's cast. */
  function speakAs(person: string | undefined, line: VoiceLine): SpeakAs {
    const held = person ? heldBy.current.get(person) : undefined;
    const cur = castRef.current;
    if (held) return { voice: held.voice.id, fallback: held.fallback ?? castFallbackFor(cur, line) };
    return { voice: castVoiceFor(cur, line), fallback: castFallbackFor(cur, line) };
  }

  /** Speak lines in order, segment by segment, fetching the next segment
   *  while the current one plays. A line from before segments existed (or
   *  with none) is spoken whole as the target language. A line whose person
   *  is having a voice drawn waits for it (whichever way it was started: a
   *  turn, ▶, or "Play the reply"), and isn't fetched ahead in the old one.
   *  `source` may be a LineFeed still filling (a streamed turn): the lines
   *  play as they come, and it ends once the feed is done and all played.
   *  `cut` stops the playing (a replay taking the floor), `signal` the
   *  fetching as well: a line cut off by a replay is still wanted, and
   *  asking for it twice would be paid for twice. `heard` is told the first
   *  line not yet heard, as each is. */
  async function playLines(entryIdx: number, source: VoiceLine[] | LineFeed, { from = 0, only = false, signal, cut = signal, heard }: { from?: number; only?: boolean; signal: AbortSignal; cut?: AbortSignal; heard?: (next: number) => void }) {
    const feed = Array.isArray(source) ? lineFeed(source, true) : source;
    const pending = (line: VoiceLine, lineIdx: number) => {
      const person = personFor(entryIdx, lineIdx, line);
      return person ? drawing.current.get(person) : undefined;
    };
    // Quiet (no clip still playing under an overlap): say what for.
    const quiet = (v: Voice) => {
      if (!cut.aborted && !audiosRef.current.size) setVoice(v);
    };
    // A replayed line is nearly always there already: it says so only if not.
    if (!only) quiet("making");
    // `pauseMs` is the gap before a line's first segment (none before the
    // first line played); segments within a line run back to back.
    const queue: { key: string; lineKey: string; at: number; line: VoiceLine; seg: VoiceSegment; pauseMs: number; ends: number | null }[] = [];
    let built = from;
    const fill = () => {
      const lines = feed.lines;
      const last = only ? Math.min(from, lines.length - 1) : lines.length - 1;
      for (; built <= last; built++) {
        const i = built;
        const segs = lines[i].segments?.length ? lines[i].segments : [{ lang: "target" as const, text: lines[i].text }];
        segs.forEach((seg, k) =>
          queue.push({ key: `${entryIdx}:${i}:${k}`, lineKey: `${entryIdx}:${i}`, at: i, line: lines[i], seg, pauseMs: k === 0 && i > from ? (lines[i].pauseMs ?? 0) : 0, ends: k === segs.length - 1 ? i + 1 : null }),
        );
      }
    };
    // More may come while the feed is open, unless the one line asked for is in.
    const open = () => !feed.done && !(only && built > from);
    for (let q = 0; ; q++) {
      fill();
      while (q >= queue.length && open()) {
        quiet("more");
        await tellWhile(untilChanged(feed, cut), () => quiet("more"), QUIET_WAIT_MS);
        if (cut.aborted) return;
        fill();
      }
      if (cut.aborted) return;
      if (q >= queue.length) break;
      const cur = queue[q];
      // A draw never rejects (recast catches), and a new one may start
      // while waiting (a second draw for the same person): wait them out.
      for (let w = pending(cur.line, cur.at); w; w = pending(cur.line, cur.at)) {
        await waitForDraw(w, cut);
        if (cut.aborted) return;
      }
      // Between lines it is usually there already: only a real wait shows.
      const clip = audioFor(cur.key, cur.line, cur.seg, signal, speakAs(personFor(entryIdx, cur.at, cur.line), cur.line));
      const url = await tellWhile(until(clip, cut), () => quiet("making"), QUIET_WAIT_MS);
      if (url == null) return;
      // Lines that came in meanwhile, so the next one is fetched ahead too.
      fill();
      const next = queue[q + 1];
      if (next && !pending(next.line, next.at)) void audioFor(next.key, next.line, next.seg, signal, speakAs(personFor(entryIdx, next.at, next.line), next.line)).catch(() => {});
      // A gap between lines stretches with the speed as the speech does
      // (0.75×: longer, 1.3×: shorter), so the scene keeps its rhythm.
      if (cur.pauseMs > 0) await pause(Math.round(cur.pauseMs / speedRef.current), cut);
      if (cut.aborted) return;
      setPlaying(cur.lineKey);
      // An overlapping next line starts this far before this clip ends.
      const lead = next && next.pauseMs < 0 ? -next.pauseMs : 0;
      await playUrl(url, cut, lead);
      if (cut.aborted) return;
      if (cur.ends != null) heard?.(cur.ends);
    }
    // The turn is over when every clip has finished, not when an overlap
    // let the loop move on (a short line can overlap into a longer one).
    while (audiosRef.current.size && !cut.aborted) await pause(50, cut);
    if (!cut.aborted) setPlaying(null);
  }

  /** Deliver a reply (all of it, or what is left from `d.next`), giving way
   *  to a replay and going on after it. */
  function speak(d: Delivery, source: VoiceLine[] | LineFeed, signal: AbortSignal): Promise<void> {
    setPhase("speaking");
    return talk.deliver(d, signal, (from, cut) =>
      playLines(d.idx, source, {
        from,
        signal,
        cut,
        heard: (next) => {
          d.next = next;
        },
      }),
    );
  }

  /** The last reply, from line `from`: what was cut off, or one that came
   *  while Go was hidden. Heard to the end it hands over as a turn does. */
  async function playReply(idx: number, from: number) {
    const said = entriesRef.current[idx];
    if (said?.role !== "master") return;
    stopAll();
    setNotice(null);
    setError(null);
    setRest(null);
    const gen = genRef.current;
    const ctrl = freshCtrl();
    const d: Delivery = { idx, next: from };
    try {
      await speak(d, said.lines, ctrl.signal);
      if (ctrl.signal.aborted || gen !== genRef.current) return;
      setPhase("idle");
      listenAgain();
    } catch (e) {
      if (ctrl.signal.aborted || gen !== genRef.current) return;
      setPhase("idle");
      setError(isAbort(e) ? CUT_OFF : errText(e));
      if (!talk.replaying) setPlaying(null);
      setRest(restOf(d, said.lines.length, "failed"));
    }
  }

  /** One turn. `wav`: the recording `message` is the transcript of. */
  async function runTurn(message: string, gen = genRef.current, wav: Blob | null = null) {
    if (!settingsRef.current || gen !== genRef.current) return;
    dropped.current = false;
    setError(null);
    setNotice(null);
    setRest(null);
    const before = entriesRef.current;
    // The conversation's close count as this turn begins: every await below
    // (the cast, the create, the reply) may outlive a close (conversationFor).
    const life = closes.current;
    const history = message ? [...before, { role: "learner" as const, text: message }] : before;
    setSession(history);
    if (wav) setTakes((was) => new Map(was).set(before.length, { text: message, wav }));
    const ctrl = freshCtrl();
    setPhase("thinking");
    const turn = { silence: () => {} };
    turnRef.current = turn;
    // The reply as it is spoken, and its lines once it is whole.
    const d: Delivery = { idx: history.length, next: 0 };
    let whole: VoiceLine[] | null = null;
    // A streamed turn's entry while its lines arrive (onLine below), taken
    // back off the transcript if the turn fails or is stopped: nothing of it
    // was stored.
    let provisional: VoiceHistoryItem | null = null;
    const playCtrl = new AbortController();
    try {
      // The first turn draws the cast; later turns reuse it, unless the voice
      // provider changed mid-session (settings are shared by every open
      // window), whose voices the old cast can't name.
      // The target language changed mid-session too (Go stays mounted while
      // the learner changes it on another tab): the old voices speak the old
      // locale. A redraw keeps the ages the dojo master asked for.
      if (locale && (!castRef.current || castRef.current.provider !== settingsRef.current.tts || castRef.current.locale !== locale)) {
        // Each tag's new voice is for whoever spoke with it last; anyone else
        // is drawn one again when they next speak (recast).
        const last = peopleIn(before).people;
        const wanted = new Map(sceneCast(before).filter((p) => !p.slot.startsWith("character:") || p.name === last[p.slot]?.at(-1)).map((p) => [p.slot, p]));
        const ages: Record<string, VoiceAge> = {};
        for (const p of wanted.values()) if (p.age) ages[p.slot] = p.age;
        const next = await getCast({ mode, locale, nativeLocale: nativeLocale ?? undefined, units: packRef.current.units, ...(Object.keys(ages).length ? { ages } : {}), ...(drillRef.current ? { drill: true } : {}) }, ctrl.signal);
        if (ctrl.signal.aborted || gen !== genRef.current) return;
        castEpoch.current += 1;
        drawing.current.clear();
        drawsRef.current?.reset();
        retrying.current.clear();
        deferred.current.clear();
        castRef.current = next;
        setCast(next);
        // The old voices belong to another provider or locale: forget them,
        // and give the people already in the scene the new ones.
        heldBy.current.clear();
        drawFails.current.clear();
        for (const p of wanted.values()) {
          const v = next.cast[p.slot];
          if (v) heldBy.current.set(p.key, { voice: v, fallback: next.fallbacks?.[p.slot], asked: p.age });
        }
        setVoiceNames(namesOf(heldBy.current));
      }
      // The session's budget goes to the server as the pack's minutes, so the
      // prompt's Time budget and the clock line both see the +5 min.
      if (startedAtRef.current == null) {
        startedAtRef.current = Date.now();
        setStartedAt(startedAtRef.current);
      }
      const cur = packRef.current;
      const turnBudget = budgetRef.current;
      setPlayedScene(packScene(cur));
      const turnPack = turnBudget == null ? cur : { ...cur, overrides: { ...cur.overrides, minutes: turnBudget } };
      // The conversation this turn is saved in; it begins at this turn when
      // there was none (the first turn, or the first after one ended).
      const conv = await conversationFor(turnPack, before.length, life);
      if (ctrl.signal.aborted || gen !== genRef.current) return;
      // The reply streams (docs/VOICE.md §Streaming the reply): each line
      // comes as soon as it is final, shown and spoken while the rest is
      // still being written. That early playback has its own stop, so
      // leaving Go silences it and the turn still lands (a reply on its way
      // is kept); Stop and Restart abort `ctrl`, which ends both, and the
      // server kills the run when the request closes.
      const feed = lineFeed();
      ctrl.signal.addEventListener("abort", () => playCtrl.abort(), { once: true });
      let early: Promise<unknown> | null = null;
      turn.silence = () => {
        if (!early || playCtrl.signal.aborted) return;
        playCtrl.abort();
        setPlaying(null);
        setPhase("thinking");
      };
      let castSoFar = "";
      const onLine = (e: VoiceTurnLineEvent) => {
        if (ctrl.signal.aborted || gen !== genRef.current) return;
        const lines = [...feed.lines];
        lines[e.index] = e.line;
        provisional = { role: "master", lines, ...(e.castNotes.length ? { castNotes: e.castNotes } : {}) };
        partial.current = provisional;
        setSession([...history, provisional]);
        // Someone new speaks in this turn: their voice is drawn before their
        // line plays (playLines waits for it), as after a whole reply.
        const everyone = sceneCast(entriesRef.current);
        // Who is in this reply too: someone from before may have no voice
        // yet (after a change of provider), and needs one now.
        const now = peopleNow(entriesRef.current);
        const keys = [...everyone.map((p) => `${p.key} ${p.age ?? ""}`), ...now].join("\n");
        if (keys !== castSoFar) {
          castSoFar = keys;
          recast(everyone, now);
        }
        feed.set(lines, false);
        if (!early && activeRef.current && !playCtrl.signal.aborted) {
          // Settles with the playback's error (or null), awaited once the
          // reply is in; until then the turn is what is still going.
          early = speak(d, feed, playCtrl.signal).then(() => null, (err: unknown) => {
            if (turnRef.current === turn && !playCtrl.signal.aborted) setPhase("thinking");
            return err ?? new Error("playback failed");
          });
        }
      };
      // Sent synchronously from here (no await before voiceTurn); sendTurn
      // keeps it in inFlight until it answers, so closeConversation sees it.
      const send = (c: SavedConversation | null): Promise<VoiceTurnReply> => {
        const elapsedMs = Date.now() - (startedAtRef.current ?? Date.now());
        // With no conversation the server can't know a random scene's draw
        // (it lives in the snapshot): an unsaved turn plays the scene this
        // session drew, as a picked one; the next conversation keeps it.
        const played = c ? turnPack : unsavedTurnPack(turnPack, drawnRef.current);
        const body: VoiceTurnRequest = { mode, pack: played, history: before, message, narratorGender: castRef.current?.narratorGender, elapsedMs, ...(mode === "adult" ? { coaching: coachingRef.current } : {}) };
        const req = voiceTurn(c ? { ...body, conversationId: c.id, conversationStart: c.start } : body, ctrl.signal, onLine);
        const drop = () => droppedTurns.current.set(c?.id ?? "", Date.now());
        ctrl.signal.addEventListener("abort", drop, { once: true });
        const answered = () => ctrl.signal.removeEventListener("abort", drop);
        req.then(answered, answered);
        return req;
      };
      // Refused for the turn this one cut off: sent again when it has gone.
      // In flight from the first try to the last, the waits between them
      // included, so leaving Go never ends the conversation between two.
      const sendTurn = (c: SavedConversation | null): Promise<VoiceTurnReply> => {
        const req = resendTurn(() => send(c), droppedTurns.current.get(c?.id ?? "") ?? null, ctrl.signal);
        if (c) {
          inFlight.current.set(c.id, req);
          const done = () => {
            if (inFlight.current.get(c.id) === req) inFlight.current.delete(c.id);
          };
          req.then(done, done);
        }
        return req;
      };
      let r: VoiceTurnReply;
      let sent = conv;
      try {
        r = await sendTurn(conv);
      } catch (e) {
        // The conversation is over (another device's End, two idle hours)
        // or gone (deleted in History). Nothing ran: start a new one from
        // this turn and send it again. Not while Go is hidden, where the
        // conversation was ended on purpose: the turn then goes unsaved for
        // now, and the next conversation starts from it.
        const over = e instanceof ApiError && (e.code === "conversation_ended" || e.code === "no_conversation");
        if (!conv || !over) throw e;
        if (convRef.current?.id === conv.id) convRef.current = null;
        if (e.code === "no_conversation") forget(conv.id);
        sent = activeRef.current ? await conversationFor(turnPack, before.length, life) : null;
        if (ctrl.signal.aborted || gen !== genRef.current) return;
        if (!sent && unsavedFrom.current == null) {
          // conversationFor says so itself when it fails; this is the
          // hidden-Go case, where none was asked for.
          unsavedFrom.current = before.length;
          setSaving({ on: false, why: "its conversation ended while you were away; the next turn saves it in a new one" });
        }
        r = await sendTurn(sent);
      }
      if (ctrl.signal.aborted || gen !== genRef.current) return;
      if (r.review) onReview?.(r.review);
      if (sent && r.saved === false) {
        // Stored by this conversation's next turn (it reconciles the whole
        // screen), or by the next conversation's first if this one is over.
        unsavedFrom.current ??= before.length;
        setSaving({ on: false, why: "the server could not store the last turn" });
      } else if (sent && r.saved) {
        unsavedFrom.current = null;
        if (message) answeredRef.current = sent.id;
        // Stored; but if its conversation was closed meanwhile (Go left
        // while it was on its way), nothing is being saved now.
        if (convRef.current?.id === sent.id) setSaving({ on: true });
      }
      const idx = history.length;
      const notes = r.castNotes ?? [];
      // The whole reply replaces the lines streamed so far (its lines begin
      // with them), and playback goes on into the rest.
      if (turnRef.current === turn) turnRef.current = null;
      whole = r.lines;
      provisional = null;
      partial.current = null;
      feed.set(r.lines, true);
      setSession([
        ...history,
        { role: "master", lines: r.lines, ...(r.glosses?.length ? { glosses: r.glosses } : {}), ...(r.choices?.length ? { choices: r.choices } : {}), ...(r.stage ? { stage: r.stage } : {}), ...(notes.length ? { castNotes: notes } : {}) },
      ]);
      if (r.plan?.length) setPlan(r.plan);
      // The learner line's tone marks (an adult Mandarin turn whose
      // recording was scored) or word marks (another language the word
      // check measures), under that line, with the take it was scored on
      // when this message is that recording's words.
      const marks = r.pronunciation;
      if (marks && message) {
        const take = takeRef.current?.text === message ? takeRef.current.wav : null;
        setTones((was) => new Map(was).set(history.length - 1, { reply: marks, take }));
      }
      // A kids session's uncertain words are checked in the background as
      // they appear (ld-0mn, server/sessionReadings.ts): read this
      // language's readings again now (the last turn's check) and once more
      // when this turn's has likely finished, so a settled word loses its
      // mark while the session goes on.
      if (mode === "kids") {
        const languageId = getPageLearner()?.languageId ?? null;
        reloadMyReadings(languageId);
        window.setTimeout(() => reloadMyReadings(languageId), 15_000);
      }
      // Someone new in the scene: a voice of their own, of the right age,
      // before they speak. Whoever is in this turn and has none yet is asked
      // for again, if an earlier draw failed. Lines of those who have their
      // voice play meanwhile.
      recast(sceneCast(entriesRef.current), peopleNow(entriesRef.current));
      // The learner left Go while this turn was on its way: keep it, don't
      // start talking on a hidden tab.
      if (!activeRef.current) {
        setPhase("idle");
        setRest({ idx, line: 0, why: "away" });
        return;
      }
      if (early && !playCtrl.signal.aborted) {
        // Already speaking: it plays on to the reply's last line.
        const failed = await early;
        if (failed) throw failed;
      } else {
        // Nothing streamed (a reply whole before any line was final), or
        // the early playback was silenced by leaving Go: from the top.
        d.next = 0;
        await speak(d, r.lines, ctrl.signal);
      }
      if (ctrl.signal.aborted || gen !== genRef.current) return;
      setPhase("idle");
      listenAgain();
    } catch (e) {
      // A failed stream: its early lines stop with it.
      if (turnRef.current === turn) turnRef.current = null;
      playCtrl.abort();
      // Only if it is still the last entry: Restart may have cleared it.
      const shown = entriesRef.current;
      if (partial.current === provisional) partial.current = null;
      if (provisional && shown[shown.length - 1] === provisional) {
        setSession(shown.slice(0, -1));
        // The next reply's lines take these places: a definition open under
        // one of them goes too, or it would open under the new words.
        setPicked((was) => (was?.at.startsWith(`${d.idx}:`) ? null : was));
      }
      if (ctrl.signal.aborted || gen !== genRef.current) return;
      // An abort that is none of ours would otherwise leave the phase as it
      // was, with nothing going on behind it.
      setPhase("idle");
      setError(isAbort(e) ? CUT_OFF : errText(e));
      if (!talk.replaying) setPlaying(null);
      if (whole) setRest(restOf(d, whole.length, "failed"));
    }
  }

  /** Retries that landed since the last turn started: their voices start
   *  now. Called as a turn begins (recast), and before a reply that arrived
   *  while away is first played, which hasn't started either. */
  function applyDeferred() {
    const cur = castRef.current;
    if (!cur || !deferred.current.size) return;
    for (const [key, d] of deferred.current) {
      // A first draw for someone else may have gone ahead without waiting
      // for this retry and got the same voice: keep this person's own.
      const others = Object.entries(cur.cast).filter(([x]) => x !== d.slot).flatMap(([x, v]) => [v.id, cur.fallbacks?.[x]]);
      if (deferredVoiceTaken({ key, slot: d.slot, voiceId: d.held.voice.id, held: [...heldBy.current].map(([k, h]) => [k, h.voice.id]), others })) {
        // It counts as a try, or a small pool is asked every turn for good.
        drawFails.current.set(key, (drawFails.current.get(key) ?? 0) + 1);
        continue;
      }
      heldBy.current.set(key, d.held);
    }
    deferred.current.clear();
    setVoiceNames(namesOf(heldBy.current));
  }

  /** Give everyone in the scene (`everyone`, sceneCast) a voice of their
   *  own, kept for the session: their tag's, when it fits them and nobody
   *  has it, else a Random one drawn for them (of their age where the
   *  provider labels ages: ElevenLabs' library does; macOS and Azure mostly
   *  don't). A voice the learner chose for a tag is its first person's. The
   *  narrator gender not in use is left alone. A draw is kept in `drawing`
   *  by person until it's done, and every playback of that person's lines
   *  waits for it (playLines). The draw isn't cut off by Stop or by leaving
   *  Go (the call is free, and its voice is wanted next time either way);
   *  only Restart or a new cast drops its answer. A failed draw keeps the
   *  tag's voice, held only tentatively, so the next turn tries again (twice
   *  at most per person). Only who is in the last entry (`now`) is drawn
   *  for: someone who left waits until they are back. */
  function recast(everyone: Person<VoiceAge>[], now: Set<string>) {
    applyDeferred();
    // Someone from a reply that was stopped or failed was never here: their
    // voice (the learner's own pick, maybe) is free again.
    const real = new Set(everyone.map((p) => p.key));
    for (const k of [...heldBy.current.keys()]) if (!real.has(k)) heldBy.current.delete(k);
    const cur = castRef.current;
    if (!cur || !locale) return;
    const labelled = Object.values(cur.cast).some((v) => v.age);
    const set = settingsRef.current?.voices[cur.provider]?.[cur.locale] ?? {};
    // First draws and retries go out separately: a retry (this person's
    // draw failed before) doesn't hold their lines, but a first draw does,
    // and one person's retry must not make another's first draw a retry.
    const draws: { fresh: Person<VoiceAge>[]; again: Person<VoiceAge>[] } = { fresh: [], again: [] };
    for (const p of everyone) {
      const tagVoice = cur.cast[p.slot];
      if (!tagVoice || !now.has(p.key)) continue;
      if (p.slot.startsWith("narrator:") && p.slot !== `narrator:${cur.narratorGender}`) continue;
      // Already being drawn for (an earlier turn's draw still on its way):
      // their lines wait for that one.
      if (drawing.current.get(p.key) || retrying.current.get(p.key)) continue;
      const mine = heldBy.current.get(p.key);
      if (mine && !mine.tentative) continue;
      const fails = drawFails.current.get(p.key) ?? 0;
      const held = [...heldBy.current].filter(([, h]) => !h.tentative).map(([k, h]): [string, string] => [k, h.voice.id]);
      const fits = tagVoiceFits({ person: p, now: tagVoice, held, chosen: set[p.slot as VoiceSlot] === tagVoice.id, labelled });
      const own: HeldVoice = { voice: tagVoice, fallback: cur.fallbacks?.[p.slot], asked: p.age };
      if (fits || fails >= 2) {
        heldBy.current.set(p.key, own);
        continue;
      }
      // Until the draw lands (or if it fails), the tag's voice.
      if (!mine) heldBy.current.set(p.key, { ...own, tentative: true });
      (fails ? draws.again : draws.fresh).push(p);
    }
    setVoiceNames(namesOf(heldBy.current));
    // One voice per tag a draw: a second person on a tag goes in the next.
    for (const [list, retry] of [[draws.fresh, false], [draws.again, true]] as const) {
      const rounds: Person<VoiceAge>[][] = [];
      for (const p of list) {
        const round = rounds.find((x) => !x.some((q) => q.slot === p.slot));
        if (round) round.push(p);
        else rounds.push([p]);
      }
      for (const round of rounds) requestDraw(round, retry);
    }
  }

  /** Ask the session's draw queue (web/src/drawQueue.ts) for a /cast for
   *  `slotsToDraw`: one draw is out at a time, so with the speech fetch of
   *  the line playing the Go tab holds at most two paid slots, the user's
   *  limit (web/server/paid.ts). A streamed reply asks once per change of
   *  its CAST notes; what is asked while a draw is out waits, merged into
   *  one next draw (first draws before retries, so a retry's `avoid` holds
   *  the voice the first draw got). Each person is marked as being drawn
   *  for at once, out or queued, so their lines wait for their own voice. */
  function requestDraw(who: Person<VoiceAge>[], retry: boolean) {
    if (!locale || !drawsRef.current) return;
    const ages = Object.fromEntries(who.flatMap((p) => (p.age ? [[p.slot, p.age]] : [])));
    const run = drawsRef.current.request({ slots: who.map((p) => p.slot), retry, ages, keys: Object.fromEntries(who.map((p) => [p.slot, p.key])) });
    const by = retry ? retrying.current : drawing.current;
    for (const p of who) by.set(p.key, run);
    void run.then(() => {
      for (const p of who) if (by.get(p.key) === run) by.delete(p.key);
    });
  }

  /** One /cast for a batch the draw queue hands out (see requestDraw); it
   *  never runs beside another. `cut` aborts a retry that a first draw has
   *  cut short (drawQueue): no failure, it is asked again after that draw. */
  function runDraw(batch: DrawBatch, cut: AbortSignal): Promise<void> {
    const { slots: slotsToDraw, retry, keys } = batch;
    const draw = batch.ages as Record<string, VoiceAge | undefined>;
    if (!locale) return Promise.resolve();
    const epoch = castEpoch.current;
    const failed = (slot: string) => drawFails.current.set(keys[slot], (drawFails.current.get(keys[slot]) ?? 0) + 1);
    // The deadline starts when the draw goes out. A first draw never waits
    // for a retry (it cuts it short), only for another first draw: a line
    // waits at most CAST_TIMEOUT_MS per first draw ahead of it plus its own.
    const deadline = Date.now() + CAST_TIMEOUT_MS;
    const left = () => deadline - Date.now();
    const run = (async () => {
      try {
        if (castEpoch.current !== epoch || !castRef.current) return;
        if (left() <= 0) throw new DOMException("no time left for the draw", "TimeoutError");
        const base = castRef.current;
        // Taken: everyone else's voice and fallback, retries waiting for the
        // next turn (`deferred`) included, then every tag's voice and
        // fallback, these tags' own too (they stay free for the next person
        // they fit), and a voice the learner has since set for one. The
        // drawn voice, and the fallback the server names, must differ from
        // them. (Tentative ones are nobody's yet.)
        const mine = new Set(slotsToDraw.map((x) => keys[x]));
        const theirs = [...[...heldBy.current].filter(([, h]) => !h.tentative), ...[...deferred.current].map(([k, d]): [string, HeldVoice] => [k, d.held])]
          .filter(([k]) => !mine.has(k))
          .map(([, h]) => h);
        const tags = Object.keys(base.cast);
        const set = settingsRef.current?.voices[base.provider]?.[base.locale] ?? {};
        const avoid = [...new Set([...theirs.map((h) => h.voice.id), ...tags.map((x) => base.cast[x].id), ...slotsToDraw.map((x) => set[x as VoiceSlot]), ...theirs.map((h) => h.fallback), ...tags.map((x) => base.fallbacks?.[x])].filter((v): v is string => !!v))].slice(0, 40);
        // A draw that hangs counts as failed after CAST_TIMEOUT_MS: the voice
        // in use stays and the next turn retries (within drawFails).
        const ages = Object.fromEntries(slotsToDraw.flatMap((x) => (draw[x] ? [[x, draw[x]]] : [])));
        const r = await getCast({ mode, locale, nativeLocale: nativeLocale ?? undefined, units: pack.units, ages, slots: slotsToDraw, avoid }, AbortSignal.any([cut, AbortSignal.timeout(Math.max(1, left()))]));
        if (castEpoch.current !== epoch || !castRef.current) return;
        for (const slot of slotsToDraw) {
          const others = Object.keys(base.cast).filter((x) => x !== slot && x.split(":")[1] === slot.split(":")[1]);
          const v = r.cast[slot] && unsharedVoice(r.cast[slot], [
            ...[...heldBy.current].filter(([k, h]) => k !== keys[slot] && !h.tentative).map(([, h]) => h.voice.id),
            base.cast[`narrator:${base.narratorGender}`]?.id,
          ], [base.cast[slot], ...others.map((x) => base.cast[x])]);
          // Left out: the server found nothing for that age. The person
          // keeps their tentative voice, and the next turn asks again.
          if (!v) {
            failed(slot);
            continue;
          }
          const fallback = r.fallbacks?.[slot] ?? heldBy.current.get(keys[slot])?.fallback;
          if (retry) {
            // Taken up at the next turn, not in the middle of this one.
            deferred.current.set(keys[slot], { slot, held: { voice: v, fallback, asked: draw[slot] } });
            continue;
          }
          heldBy.current.set(keys[slot], { voice: v, fallback, asked: draw[slot] });
        }
        setVoiceNames(namesOf(heldBy.current));
      } catch (e) {
        // A timeout (TimeoutError, not AbortError) is a failed draw.
        if (isAbort(e) || castEpoch.current !== epoch) return;
        for (const slot of slotsToDraw) failed(slot);
        // Quietly: the voice in use stays, and a notice with an action (a
        // reply to play, words to send) must not be replaced by this.
        // Hands-free, the mic opens right after the turn and would clear it
        // at once, so it isn't shown at all there.
        const st = settingsRef.current;
        if (!(st?.handsFree && st.turn === "pause")) setNotice((was) => was ?? "Couldn't find a better-matched voice; keeping this one.");
      }
    })();
    return run;
  }

  /** Hands-free: once the dojo master has finished, the mic opens again. */
  function listenAgain() {
    micHold.current.want = micHold.current.held;
    if (micHold.current.held) return;
    const s = settingsRef.current;
    if (s?.handsFree && s.turn === "pause" && activeRef.current) void startListening();
  }

  /** The sound guide opened: a recording is dropped, as it would take the
   *  sounds tried there for an answer. So is the "yes?" before one. */
  function holdMic() {
    const p = phaseRef.current;
    const mic = p === "recording" || p === "opening";
    micHold.current = { held: true, want: mic && !directRef.current };
    if (mic || (p === "speaking" && !talk.delivery)) stopAll();
  }

  /** …and closed. A phrase or a reply still going opens the mic at its end. */
  function releaseMic() {
    micHold.current.held = false;
    if (micHold.current.want && !unmounted.current && !talk.replaying && phaseRef.current === "idle") listenAgain();
  }

  /** Keyboard focus after a control that is about to go (a notice's action,
   *  the held request's Send): Stop while the dojo master thinks or talks,
   *  so Space can't open the mic over the reply, else Talk. */
  function focusAfterAction() {
    const p = phaseRef.current;
    const to = p === "speaking" || p === "thinking" || talk.replaying ? toolbarRef.current?.querySelector<HTMLElement>('[data-testid="voice-stop"]') : talkRef.current;
    to?.focus();
  }

  async function startListening(toMaster = false) {
    const s = settingsRef.current;
    // "opening" covers the await on the mic: a second Space or a double tap
    // while the permission prompt is up must not open a second recording.
    if (!s || recRef.current || phaseRef.current === "opening") return;
    // Talking over the dojo master is allowed: it stops them.
    stopAll();
    const el = document.activeElement;
    micFocus.current = !!el && (el === talkRef.current || el === doneRef.current || !!el.closest?.('[data-testid="voice-cancel"]'));
    // Talk with the tag on dictates to the master too, matching the tag.
    directRef.current = toMaster || directTagRef.current;
    setRecDirect(directRef.current);
    const gen = genRef.current;
    phaseRef.current = "opening";
    setPhase("opening");
    setError(null);
    setNotice(null);
    let mine: Recording | null = null;
    try {
      mine = await startRecording({
        processing: "conversation",
        silenceMs: s.turn === "pause" ? s.silenceMs : null,
        onLevel: setLevel,
        // Only the recording that is current may end the turn.
        onAutoStop: (why) => {
          if (mine && recRef.current === mine) void finishListening(why);
        },
      });
      if (gen !== genRef.current) {
        mine.cancel();
        return;
      }
      recRef.current = mine;
      setPhase("recording");
    } catch (e) {
      if (gen !== genRef.current) return;
      setPhase("idle");
      setError(`Could not open the microphone: ${errText(e)}`);
    }
  }

  async function finishListening(why: "tap" | "pause" | "max" | "idle") {
    const rec = recRef.current;
    if (!rec) return;
    recRef.current = null;
    const gen = genRef.current;
    setLevel(0);
    setPhase("transcribing");
    try {
      const { wav, spoke, ms } = await rec.stop();
      if (gen !== genRef.current) return;
      // A tap ends the turn even when the level meter heard nothing (a soft
      // voice can stay under it), but a short silent tap is a mis-tap: don't
      // pay to transcribe it.
      if (!wav || why === "idle" || (!spoke && (why !== "tap" || ms < 1500))) {
        setPhase("idle");
        setNotice("Didn't hear anything — tap the wave when you're ready.");
        return;
      }
      const ctrl = freshCtrl();
      const toMaster = directRef.current;
      // Practice speech is taken as the target language with the expected
      // phrases as hints; a direct request is the native language, no hints.
      const locales = (toMaster ? [nativeLocale] : [locale, nativeLocale]).filter((l): l is string => !!l);
      const { text } = await transcribe(wav, locales, ctrl.signal, toMaster ? [] : expectedPhrases(entriesRef.current), toMaster ? undefined : convRef.current?.id, !toMaster && mode === "adult" ? coachingRef.current : undefined);
      if (ctrl.signal.aborted || gen !== genRef.current) return;
      // The take this transcript came from: its line's tone marks play it.
      takeRef.current = toMaster || !text ? null : { text, wav };
      if (!text) {
        setPhase("idle");
        setNotice("Couldn't make out any words — try again.");
        return;
      }
      // A request to the dojo master with a practice answer already drafted
      // in the box goes straight out: the tag covers the whole box, so
      // joining them would send the draft to the dojo master too.
      const draft = composerTextRef.current.trim();
      // Left Go while it was transcribing: the words wait in the box rather
      // than starting a turn on a hidden tab.
      const away = !activeRef.current;
      // …but a request to the dojo master doesn't join a practice answer
      // already drafted there (the tag would cover both): it waits on its
      // own, one tap to send.
      if (away && toMaster && draft && !directTagRef.current) {
        setPhase("idle");
        heldTake.current.add(text, wav);
        setHeldRequest((was) => (was ? `${was} ${text}` : text));
        setNotice(HELD_NOTICE);
        return;
      }
      const intoBox = away || (settingsRef.current?.review && !(toMaster && draft && !directTagRef.current));
      if (intoBox) {
        boxTake.current.add(text, wav);
        setComposer((c) => (c.trim() ? `${c.trim()} ${text}` : text));
        if (toMaster) setDirect(true);
        setPhase("idle");
        if (away) setNotice("Your words are in the box — send them when you're ready.");
        else window.setTimeout(() => composerRef.current?.focus(), 0);
        return;
      }
      if (!draft || !toMaster) setDirect(false);
      await runTurn(toMaster ? `${DIRECT} ${text}` : text, gen, wav);
    } catch (e) {
      if (gen !== genRef.current) return;
      setPhase("idle");
      setError(isAbort(e) ? CUT_OFF : errText(e));
    }
  }

  /** Skip ("[skip]": move on), Help ("[help]": what's asked, plus a hint
   *  that grows each time) or Explain ("[explain]": more on what was just
   *  said). Like Send, either cuts off speech, and it
   *  drops a recording in progress. */
  function control(message: string) {
    if (phase !== "idle" && phase !== "speaking" && phase !== "recording") return;
    stopAll();
    void runTurn(message);
  }

  /** Sending while the dojo master is still talking cuts them off, the
   *  same as Talk does: the learner never has to wait out a long line. */
  function sendComposer() {
    const text = composer.trim();
    if (!text || (phase !== "idle" && phase !== "speaking")) return;
    stopAll();
    setComposer("");
    setDirect(false);
    void runTurn(direct ? `${DIRECT} ${text}` : text, genRef.current, boxTake.current.send(text));
  }

  /** A tapped check-in answer ("Keep going") goes to the dojo master as a
   *  direct request, not as a practice answer to correct; a phrase offered
   *  in a practice question is the answer to it. */
  function choose(label: string, byKeyboard: boolean) {
    if (!canAct) return;
    stopAll();
    // The choices disappear with this turn. A keyboard user's focus goes
    // somewhere that stays (Help) rather than falling to the page; a tap
    // moves no focus, since focusing the text box would pop up a phone's
    // keyboard just as the dojo master starts talking.
    if (byKeyboard) toolbarRef.current?.querySelector<HTMLElement>('[data-testid="voice-help"]')?.focus();
    // A phrase or word in the target language answers the practice question;
    // anything else is a request about the session.
    const said = spokenChoice(label);
    void runTurn(said != null ? `${PICK} ${said}` : `${DIRECT} ${label}`);
  }

  /** A part of the session tapped on the timeline: the dojo master goes
   *  straight there ("[jump] <id>"). */
  function jump(item: VoicePlanItem) {
    if (!canAct || item.id === stage) return;
    stopAll();
    setPicked(null);
    void runTurn(`${JUMP} ${item.id}`);
  }

  /** The Dojo master button: the narrator answers "yes?" in the learner's
   *  own language, then the mic opens for a direct request. The "yes?" is a
   *  fixed line in the narrator's voice (cached after the first time), not a
   *  model turn: it has to be instant. With a native language other than
   *  English there is no fixed line to say, so the mic just opens. */
  async function askMaster() {
    if (!canAct || !sttReady) return;
    stopAll();
    const gen = genRef.current;
    if (/^english$/i.test(langs.native ?? "") && castRef.current) {
      const ctrl = freshCtrl();
      const line: VoiceLine = { speaker: "narrator", gender: castRef.current.narratorGender, text: MASTER_ACK, segments: [{ lang: "native", text: MASTER_ACK }] };
      try {
        setPhase("speaking");
        setVoice("making");
        // In the narrator's voice as it is now. Unlike a turn's lines it
        // doesn't wait for a draw still on its way: "yes?" has to be
        // instant, and a slow draw must not hold the mic. The clip is cached
        // per voice (audioFor), so a new narrator voice gets its own.
        const person = personFor(entriesRef.current.length, 0, line);
        const clip = audioFor(`ack:${castRef.current.provider}:${castRef.current.narratorGender}`, line, line.segments[0], ctrl.signal, speakAs(person, line));
        const url = await within((s) => until(clip, s), ACK_TIMEOUT_MS, "", ctrl.signal);
        if (ctrl.signal.aborted || gen !== genRef.current) return;
        if (url) await playUrl(url, ctrl.signal);
      } catch {
        // A "yes?" that can't be spoken is not worth an error: just listen.
      }
      if (ctrl.signal.aborted || gen !== genRef.current) return;
      setPhase("idle");
    }
    await startListening(true);
  }

  /** ▶ on a line: say it again. It borrows the floor (playback.ts): the
   *  reply being delivered waits and then goes on from its first unheard
   *  line, and a turn or a transcription on its way isn't touched. Only the
   *  mic can't be shared: a recording is dropped, as it would record the
   *  replay, and hands-free opens it again after. */
  function replay(entryIdx: number, lineIdx: number, lines: VoiceLine[]) {
    // Someone who hasn't spoken since the provider changed has no voice yet.
    const then = peopleNow(entriesRef.current.slice(0, entryIdx + 1));
    const all = sceneCast(entriesRef.current);
    if (all.some((p) => then.has(p.key) && !heldBy.current.has(p.key))) recast(all, then);
    return borrowFloor(
      (signal) => playLines(entryIdx, lines, { from: lineIdx, only: true, signal }),
      () => {
        // Before the floor is given back: the reply goes on from here.
        if (talk.delivery) talk.delivery.next = nextAfterReplay(talk.delivery, entryIdx, lineIdx);
        setRest((was) => was && restOf({ idx: was.idx, next: nextAfterReplay({ idx: was.idx, next: was.line }, entryIdx, lineIdx) }, was.idx === entryIdx ? lines.length : Infinity, was.why));
      },
    );
  }

  /** One phrase said again, from the phrase list, a definition or the sound
   *  guide (ld-o7tv, src/say.ts): it borrows the floor as a line does. */
  async function sayPhrase(text: string, at: string, pace: ModelPace) {
    // Said where it was pressed (SayButtons), which may be over this panel.
    await borrowAside((signal) => playPhrase(phraseClip(text, at, pace), signal));
  }

  /** The learner's own line again (HearBack): their recording, the narrator
   *  saying its words, or one and then the other. */
  async function hearBack(take: Take | null, what: HearWhat, say: string | null) {
    const mine = what === "me" || what === "both" ? take : null;
    // Asked for at once, so that Both goes on without a wait.
    const clip = what !== "me" && say && locale ? phraseClip(say, locale, what === "slow" ? "careful" : "natural") : null;
    await borrowAside(async (signal) => {
      if (mine) {
        const url = URL.createObjectURL(mine.wav);
        try {
          await playUrl(url, signal, 0, true);
        } finally {
          URL.revokeObjectURL(url);
        }
        if (clip) await until(new Promise((r) => window.setTimeout(r, 300)), signal);
      }
      if (clip && !signal.aborted) await playPhrase(clip, signal);
    });
  }

  async function playPhrase(asked: ReturnType<typeof phraseClip>, signal: AbortSignal) {
    setVoice("making");
    const clip = await until(asked, signal);
    if (!clip || signal.aborted) return;
    const url = URL.createObjectURL(clip.blob);
    if (clip.playbackRate !== 1) rates.current.set(url, clip.playbackRate);
    try {
      await playUrl(url, signal);
    } finally {
      rates.current.delete(url);
      URL.revokeObjectURL(url);
    }
  }

  /** Borrow the floor for something that is no line of the reply; a failure
   *  is the presser's to show. */
  async function borrowAside(play: (signal: AbortSignal) => Promise<void>) {
    const failure: { e?: unknown } = {};
    await borrowFloor(
      (signal) => {
        // The line it interrupts is not the one being said now.
        setPlaying(null);
        return play(signal);
      },
      undefined,
      (e) => (failure.e = e),
    );
    if (failure.e) throw failure.e;
  }

  async function borrowFloor(play: (signal: AbortSignal) => Promise<unknown>, heard?: () => void, failed: (e: unknown) => void = (e) => setError(isAbort(e) ? CUT_OFF : errText(e))) {
    const p = phaseRef.current;
    const mic = p === "recording" || p === "opening";
    const reopen = mic && !directRef.current;
    // Nor does the "yes?" wait: it is only there to open the mic.
    if (mic || (p === "speaking" && !talk.delivery)) stopAll();
    const gen = genRef.current;
    setNotice(null);
    setError(null);
    const turn = talk.take();
    setReplaying(true);
    setVoice("audible");
    try {
      await play(turn.signal);
      if (turn.signal.aborted) return;
      heard?.();
    } catch (e) {
      if (!turn.signal.aborted) failed(e);
    } finally {
      if (turn.release()) {
        setReplaying(false);
        setPlaying(null);
        if ((reopen || micHold.current.want) && gen === genRef.current && phaseRef.current === "idle") listenAgain();
      }
    }
  }

  function restart() {
    stopAll();
    // A new session is a new conversation: this one ends (and goes to
    // History); the next Start makes the next.
    sessionEpoch.current += 1;
    closeConversation();
    unsavedFrom.current = null;
    // A random scene is drawn again for the next session.
    drawnRef.current = null;
    continuesRef.current = null;
    answeredRef.current = null;
    setPlayedScene(null);
    setOpenAgain(false);
    onDrawn?.(null);
    onBuildsOn?.(null);
    setSaving(null);
    setEnded(false);
    setRecapId(null);
    for (const p of urls.current.values()) void p.then(URL.revokeObjectURL, () => {});
    urls.current.clear();
    rates.current.clear();
    // "Characters spoken" is per session; keys start from 0 again.
    counted.current.clear();
    setChars(0);
    heldBy.current.clear();
    drawFails.current.clear();
    drawing.current.clear();
    drawsRef.current?.reset();
    retrying.current.clear();
    deferred.current.clear();
    castEpoch.current += 1;
    setDirect(false);
    // A new session draws a new cast.
    castRef.current = null;
    setCast(null);
    setVoiceNames({});
    setSession([]);
    setTones(new Map());
    takeRef.current = null;
    setTakes(new Map());
    boxTake.current.clear();
    heldTake.current.clear();
    setPicked(null);
    setPlan([]);
    startedAtRef.current = null;
    setStartedAt(null);
    setExtraMinutes(0);
    setComposer("");
    setHeldRequest(null);
    setError(null);
    setNotice(null);
    setRest(null);
  }

  // Draw another (ld-k23): a random scene's session whose learner hasn't
  // spoken yet. The server swaps the conversation for one drawn afresh (never
  // the scene shown) and deletes this one, opening included; the screen is
  // reset as Restart does and the new scene's opening is asked for.
  const [redrawing, setRedrawing] = useState(false);
  const [openAgain, setOpenAgain] = useState(false);
  async function drawAnother() {
    const c = convRef.current;
    if (!c || redrawing) return;
    setRedrawing(true);
    stopAll();
    // The session as it is now, as conversationFor reads it: the answer is
    // adopted only if it is still this session and Go is still showing.
    const epoch = sessionEpoch.current;
    const life = closes.current;
    try {
      const { conversation } = await redrawConversation(c.id, { mode, pack, title: titleRef.current });
      forget(c.id);
      if (!redrawAdopted({ madeInEpoch: epoch, epochNow: sessionEpoch.current, live: activeRef.current && closes.current === life })) {
        // Left Go, switched learner or language, Restart or End came first:
        // the old conversation is already gone and nothing will use the new.
        void endOnce({ id: conversation.id, start: 0, page: c.page });
        return;
      }
      // The old conversation is gone on the server: nothing to end.
      convRef.current = null;
      restart();
      convRef.current = { id: conversation.id, start: 0, page: c.page };
      continuesRef.current = conversation.id;
      drawnRef.current = conversation.scenarioId;
      onDrawn?.(conversation.scenarioId);
      onBuildsOn?.(conversation.buildsOn, true);
      setSaving({ on: true });
      setOpenAgain(true);
    } catch (e) {
      // Ended or restarted meanwhile: the failed swap is no longer news.
      if (sessionEpoch.current === epoch) setError(errText(e));
    } finally {
      setRedrawing(false);
    }
  }

  /** End: the session is over. The conversation is ended (and so listed in
   *  History as finished); the transcript stays on screen to read and copy
   *  until the next session starts. */
  function endSession(): "end" | "restart" {
    const action = endAction({ shown: entriesRef.current, partial: partial.current, redrawing });
    if (action === "restart") {
      restart();
      return action;
    }
    stopAll();
    sessionEpoch.current += 1;
    // Leaving Go has already closed the conversation (End from Home, or on
    // coming back without another turn): the recap is that one's.
    const id = recapConversation({ answered: answeredRef.current, open: convRef.current?.id ?? null, latest: continuesRef.current });
    setRecapId(id);
    if (id) setSaving((s) => s ?? { on: true });
    closeConversation();
    setHeldRequest(null);
    setComposer("");
    boxTake.current.clear();
    heldTake.current.clear();
    setDirect(false);
    setNotice(null);
    setRest(null);
    setEnded(true);
    return action;
  }
  // Its conversation was deleted (in History, on another device): there is
  // no recap to wait for, and it isn't in History.
  const recapGone = useCallback(() => {
    setRecapId(null);
    setSaving((s) => (s?.on ? null : s));
  }, []);

  // End it and pick another, from Home (ld-1rx4): each press ends once.
  const endSeen = useRef(endSeq);
  useEffect(() => {
    if (endSeq === endSeen.current) return;
    endSeen.current = endSeq;
    if (!ended) endSession();
    // endSession is this render's; the bump makes it run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endSeq]);
  // End on Go: the dock it was pressed in is gone, so what comes next is
  // brought into view, with focus on it.
  const endedRef = useRef<HTMLDivElement>(null);
  const showEnded = useRef(false);
  useEffect(() => {
    if (!ended || !showEnded.current) return;
    showEnded.current = false;
    endedRef.current?.scrollIntoView({ block: "center" });
    endedRef.current?.focus({ preventScroll: true });
  }, [ended]);
  function endHere() {
    showEnded.current = endSession() === "end";
    // Back at Start: the pressed button is gone, so focus goes to that one.
    if (!showEnded.current) window.setTimeout(() => document.querySelector<HTMLElement>('[data-testid="voice-start"]')?.focus(), 0);
  }

  const provider = settings?.tts ?? "elevenlabs";
  const ttsReady = !!reply?.configured[provider];
  const sttReady = !!settings && !!reply?.configured[settings.stt];

  // Space toggles the mic (outside text fields and buttons, where it types or
  // clicks). Re-bound each render so it sees the current phase.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!active || e.code !== "Space" || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, button, [contenteditable]") || t.isContentEditable)) return;
      // Nothing drawn over the app (the Switch learner picker, ld-8eq) is
      // the session's: a Space there is that page's, never the talk key.
      if (t?.closest("[data-over-app]")) return;
      if (!entriesRef.current.length || !sttReady || ended || redrawing) return;
      e.preventDefault();
      if (phase === "recording") void finishListening("tap");
      else if (phase === "idle" || phase === "speaking") void startListening();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // No voice has to be chosen first: Random slots are filled by the cast at
  // Start.
  const canStart = !!settings && !!locale && ttsReady;
  const started = entries.length > 0;
  const busy = phase === "thinking" || phase === "transcribing" || phase === "opening" || redrawing;
  // Draw another's reset has landed: ask for the new scene's opening, once.
  useEffect(() => {
    if (!openAgain || entries.length > 0 || busy) return;
    setOpenAgain(false);
    void runTurn("");
    // runTurn is this render's; the flag makes it run once, after the reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAgain, entries.length, busy]);
  // Start the scene (the page's one button; VoicePanel's `starting`): the
  // opening turn as soon as the voice settings are in, with no second click.
  // Never over a session that is going. One that has ended makes way first,
  // as Restart does (it is in History), and its opening is asked for on the
  // next pass, once `ended` is false. Where the scene can't start (no voice
  // set up, no locale, an empty random pool, the settings not loading) the
  // request is dropped: the card says why, beside its own Start. Dropped too
  // when Go has been left while the settings were still on their way: a
  // scene never starts behind another tab.
  useEffect(() => {
    if (!startRequest) return;
    if (!active) {
      onStartHandled();
      return;
    }
    if (!reply) {
      if (loadError) onStartHandled();
      return;
    }
    if (ended && !busy) {
      restart();
      return;
    }
    onStartHandled();
    if (!started && !busy && canStart && !blocked) void runTurn("");
    // restart and runTurn are this render's; the request makes it run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startRequest, active, reply, loadError, ended, started, busy, canStart, blocked]);
  // What the page's buttons say: a scene going is gone back to, not started.
  // The opening on its way counts as going (nothing is on the transcript
  // yet), and so does Draw another's swap, whose screen is empty for a moment.
  const status: SceneStatus = ended ? "ended" : started || phase === "thinking" || redrawing || openAgain ? "live" : "idle";
  useEffect(() => {
    onStatus?.(status);
  }, [status, onStatus]);
  // Close (and a switch away) leaves no session at all.
  useEffect(() => () => onStatus?.("idle"), [onStatus]);
  // Quick requests may cut off speech or a recording, like Talk does, but
  // not a turn already on its way.
  // Not while Draw another is swapping the conversation: a line spoken then
  // would go to the id being deleted.
  const canAct = (phase === "idle" || phase === "speaking" || phase === "recording") && !redrawing;
  // Check-in answers belong to the latest turn only: once anything else is
  // said, they are stale.
  const lastEntry = entries[entries.length - 1];
  const lastChoices = lastEntry?.role === "master" ? (lastEntry.choices ?? []) : [];
  const answerChoices = lastChoices.some((c) => spokenChoice(c) != null);
  // From the latest question on stays in view: it is what's being answered.
  const lastMaster = entries.findLastIndex((e) => e.role === "master");
  const veiled = practising && hideOn && !ended && liftedIn !== stage ? Math.max(0, lastMaster) : 0;
  const hasPractice = plan.some((p) => p.kind === PRACTICE_KIND);
  const live = started && !ended;
  // The closing part (a debrief, a kids ending) is the last there is: the
  // way out is offered where the eyes are. Never sooner, and never by
  // itself: the dojo master may still have more to say in it.
  // With the mic open too: hands-free opens it as soon as the goodbye ends.
  const offerEnd = live && !redrawing && !replaying && (phase === "idle" || phase === "opening" || phase === "recording") && lastEntry?.role === "master" && inClosingPart(plan, stage);
  // With nothing going on: what is left to hear of the last reply, or that
  // it is the learner's turn.
  const quiet = live && !now && !redrawing;
  const left = quiet && rest && rest.idx === entries.length - 1 ? rest : null;
  const leftText = !left ? "" : left.why === "away" ? "A reply arrived while you were away." : mode === "kids" ? "There's more to hear!" : left.why === "failed" ? "The rest of the reply didn't play. Try it again, or say the next thing." : "You stopped the reply early. Hear the rest, or say the next thing.";
  const yourTurn = quiet && !left && !notice && !error && lastEntry?.role === "master" ? (!sttReady ? "Your turn: type your answer." : mode === "kids" ? "Your turn! Tap the wave to talk." : "Your turn: tap the wave to talk, or type.") : "";
  // On a phone the box to type in opens from its button, and by itself when
  // there is something in it to check or send.
  const boxOpen = typing || !!composer.trim() || direct;

  // The timeline is its own column beside the session card (above it on
  // narrow screens), scrolling on its own, so it never squeezes or
  // lengthens the transcript.
  return (
    // Before Start there is only a button and settings: they keep the page's
    // reading width rather than stretching across a wide screen.
    <HoldMicContext.Provider value={onHoldMic}>
    <SayContext.Provider value={onSay}>
    <div className={`flex flex-col gap-3 lg:flex-row lg:items-start ${started ? "" : "mx-auto w-full max-w-3xl"}`}>
    {started && plan.length > 0 && (
      // Sticky only works within the session's row. The column is kept
      // short enough that, scrolled to the page's end (save and export sit
      // below the session), it still clears the top bars rather than being
      // pushed up under them; its list scrolls on its own.
      <aside className={`shrink-0 lg:sticky lg:top-(--below-bars) lg:flex lg:max-h-[calc(100dvh-var(--below-bars)-var(--below-session))] lg:flex-col ${timelineOpen ? "lg:w-60" : "lg:w-8"}`}>
        <SessionTimeline
          plan={plan}
          stage={stage}
          open={timelineOpen}
          onToggle={toggleTimeline}
          onJump={jump}
          disabled={!canAct || ended}
          clock={budget != null && startedAt != null ? { minutes: budget, startedAt } : null}
          onExtend={() => setExtraMinutes((x) => x + EXTEND_MINUTES)}
        />
      </aside>
    )}
    <Card className="tatami flex min-w-0 flex-1 flex-col gap-4 border-line-strong/60" data-testid="voice-panel">
      {/* The buttons drop below the title on a phone rather than squeezing it. */}
      <div className="flex flex-wrap items-start gap-3">
        <Mochi size={56} className="shrink-0" mood={mochiMood(now, started)} title={`Sensei Mochi, ${MOOD_LABEL[mochiMood(now, started)]}`} />
        <div className="flex min-w-40 flex-1 flex-col gap-0.5 pt-1">
        <h2 className="text-xl font-semibold text-fg">Your scene</h2>
        {reply && (
          <span className="text-sm text-fg-3 sm:text-xs">
            {PROVIDER_LABEL[provider]}
            {locale ? ` · ${locale}` : ""}
            {chars > 0 && ` · ${chars.toLocaleString()} characters spoken`}
            {saving?.on && <span data-testid="voice-saved">{` · ${ended ? "saved" : "saving"} to History`}</span>}
            {cast && Object.keys(cast.cast).length > 0 && (
              // On a phone it keeps to two lines until tapped open (a touch
              // screen has no tooltip).
              <span className="flex items-start gap-1">
                <span ref={castLineRef} id="voice-cast" className={`${castOpen ? "" : "line-clamp-2"} sm:line-clamp-none`} data-testid="voice-cast" title={`Voices this session: ${castSummary(cast, shownPeople, voiceNames, usedSlots, drill, guests)}. Random slots draw new voices each session; Restart draws again.`}>
                  Voices this session: {castSummary(cast, shownPeople, voiceNames, usedSlots, drill, guests)}
                </span>
                {castClamps && (
                <button
                  type="button"
                  className="shrink-0 rounded-md px-1 text-fg-3 underline decoration-dotted underline-offset-2 hover:text-fg sm:hidden"
                  aria-expanded={castOpen}
                  aria-controls="voice-cast"
                  onClick={() => setCastOpen((o) => !o)}
                  data-testid="voice-cast-more"
                >
                  {castOpen ? "less" : "more"}
                </button>
                )}
              </span>
            )}
          </span>
        )}
        </div>
        <div className="flex shrink-0 items-center gap-1 pt-1">
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-fg-2 hover:bg-panel/70 hover:text-fg"
          aria-expanded={showSettings}
          onClick={() => setShowSettings((o) => !o)}
        >
          Voice settings <Chevron open={showSettings} />
        </button>
        {/* Not while a scene is going: End is the one way out of it then,
            with its recap and what to do next (ld-1rx4). */}
        {!live && <Button
          variant="ghost"
          onClick={() => {
            stopAll();
            dropped.current = true;
            keeper.drop();
            void closeConversation(true);
            onClose();
          }}
        >
          Close
        </Button>}
        </div>
      </div>

      {loadError && <p className="text-sm text-err">Could not load voice settings: {loadError}</p>}
      {reply && !locale && (
        <p className="rounded-md bg-warn-soft p-3 text-sm text-warn">
          No voice locale is known for “{langs.variant || langs.target || "no target language"}”. Pick a target language in the menu under your picture.
        </p>
      )}

      {reply && settings && (showSettings || !canStart) && (
        <SettingsBlock reply={reply} settings={settings} locale={locale} slots={slots} onChange={update} />
      )}

      {/* A start on its way while the voice settings load: the button below
          isn't there yet, and the card shouldn't sit blank. */}
      {startRequest && !reply && !loadError && (
        <p className="text-sm text-fg-2" role="status" data-testid="voice-starting">
          Starting…
        </p>
      )}
      {canStart && !started && (
        <div className="flex flex-col gap-2">
          <Button variant="primary" className="justify-center self-stretch px-5 py-2.5 text-base sm:self-start" onClick={() => void runTurn("")} disabled={busy || !!blocked || startRequest} data-testid="voice-start">
            {phase === "thinking" || startRequest ? "Starting…" : "Start the scene"}
          </Button>
          {blocked && (
            <p role="alert" className="text-sm text-err" data-testid="voice-start-blocked">
              {blocked}
            </p>
          )}
          <p className="text-sm text-fg-3 sm:text-xs">
            The dojo master speaks first. {settings?.turn === "pause" ? `Your turn ends after ${(settings.silenceMs / 1000).toFixed(1)} s of quiet.` : "Tap the wave to answer, and ■ when you're done."}
            {!sttReady && " No speech-to-text provider is set up, so type your answers."}
          </p>
        </div>
      )}

      {/* Pinyin / zhuyin over the transcript's Chinese (nothing for other languages). */}
      {(started || (canStart && showDial)) && (
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 self-stretch">
          {showDial && <CoachingDial value={coaching} onChange={setCoaching} words={dialKind === "words"} />}
          {live && hasPractice && (
            <button
              type="button"
              className="rounded-full border border-line bg-panel px-3 py-1 text-sm text-fg-2 hover:bg-raised hover:text-fg"
              aria-pressed={hideOn}
              title="Blur the earlier lines while you practise the warm-up's phrases, so you answer from memory"
              onClick={toggleHide}
              data-testid="voice-hide-toggle"
            >
              🙈 Hide while recalling: {hideOn ? "on" : "off"}
            </button>
          )}
          {live && (
            <button
              type="button"
              className="rounded-full border border-line bg-panel px-3 py-1 text-sm text-fg-2 hover:bg-raised hover:text-fg"
              aria-pressed={showHints}
              title="Keep the phrases you learn in this scene in view while you talk"
              onClick={toggleHints}
              data-testid="voice-hints-toggle"
            >
              💡 Phrase hints: {showHints ? "on" : "off"}
            </button>
          )}
          {started && <RubyToggle locale={locale} />}
          {started && <TextSizeControl />}
          {started && (
            <div role="group" aria-label="Playback speed" className="flex flex-wrap items-center gap-1" data-testid="scene-speed">
              <span className="text-sm text-fg-3 sm:text-xs" aria-hidden="true">
                Speed
              </span>
              {SCENE_SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={speed === s}
                  className={`min-h-7 rounded-full border px-2 py-0.5 text-sm tabular-nums sm:text-xs ${speed === s ? "border-accent bg-accent-soft text-accent" : "border-line text-fg-2 hover:bg-raised"}`}
                  onClick={() => setSpeed(s)}
                  data-testid={`scene-speed-${s}`}
                >
                  {speedLabel(s)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {started && (
        <Transcript
          tones={tones}
          takes={takes}
          onHear={onHear}
          kids={mode === "kids"}
          entries={entries}
          plan={plan}
          playing={playing}
          picked={picked}
          translations={translations}
          glosses={glosses}
          locale={locale}
          trLabel={trLabel}
          showTr={anyTranslation}
          onPick={pick}
          onClosePick={closePick}
          onReplay={onReplay}
          canStar={canStar}
          veiled={veiled}
          onLift={() => setLiftedIn(stage)}
          className={live ? "h-[calc(100dvh-var(--below-bars)-var(--dock)-1rem)] min-h-40 flex-none scroll-mt-(--below-bars) lg:h-auto lg:min-h-48 lg:flex-1 lg:max-h-[max(28rem,calc(100dvh-26rem))]" : undefined}
        />
      )}
      {glosses.length > 0 && (
        <p className="text-xs text-fg-3">
          Tap an underlined word for its meaning{anyTranslation ? `; ${trLabel} beside a line translates it.` : "."}
        </p>
      )}

      {/* What a screen reader hears of the status: always in the page, so its
          changes are announced, and only who is doing what, never the
          seconds or the voice that can be heard. */}
      <p className="sr-only" role="status" data-testid="voice-say">
        {now ? now.say : [leftText, notice, yourTurn].filter(Boolean).join(" ")}
      </p>

      {(live || now || notice || error || (saving && !saving.on)) && (
      // The learner's side of the conversation, always in reach: fixed to the
      // screen's bottom on a phone or tablet, stuck to the card's on a wide
      // screen, with the conversation scrolling above it. Before Start and
      // after End it is only whatever there is to say, in place.
      <div ref={dockRef} className={`flex flex-col gap-2 ${live ? "talk-dock" : ""}`} data-testid={live ? "voice-dock" : undefined}>
      {live && showHints && <PhraseHints dock hints={hints} locale={locale} veiled={veiled > 0} onShow={() => setLiftedIn(stage)} />}
      {lastChoices.length > 0 && canAct && !ended && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick answers" data-testid="voice-choices">
          {lastChoices.map((c, k) => (
            <QuickButton key={`${k}:${c}`} variant="choice" onClick={(e) => choose(c, e.detail === 0)}>
              {spokenChoice(c) != null ? <span lang={locale ?? undefined}>{spokenChoice(c)}</span> : c}
            </QuickButton>
          ))}
          {/* A practice question is answered with Talk; telling the dojo
              master something is for a check-in. */}
          {!answerChoices && (
            <QuickButton variant="choice" onClick={() => void askMaster()} disabled={!sttReady}>
              🎙 I'll tell you
            </QuickButton>
          )}
        </div>
      )}
      {(now || yourTurn) && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-fg-2" data-testid="voice-status">
          <span aria-hidden="true">{now ? now.icon : "👉"}</span>
          {!replaying && phase === "recording" && (
            <span className="inline-block h-2 w-16 overflow-hidden rounded bg-raised" aria-hidden="true">
              <span ref={levelElRef} className="block h-full bg-accent transition-[width]" style={{ width: "0%" }} />
            </span>
          )}
          <span className="max-w-[calc(100%-2rem)] min-w-0">{now ? now.text : yourTurn}</span>
          {now?.resume && (
            <QuickButton
              variant="choice"
              onClick={() => {
                resumeAudio();
                // This button is about to go: keep keyboard focus on a
                // control that stays.
                focusAfterAction();
              }}
              testid="voice-resume"
            >
              {now.resume}
            </QuickButton>
          )}
        </p>
      )}
      {offerEnd && !left && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-fg-2" data-testid="voice-last-part">
          {mode === "kids" ? "That's the last part! All done?" : "This is the last part. Finished?"}
          <QuickButton variant="choice" onClick={endHere} testid="voice-end-now">
            End the scene
          </QuickButton>
        </p>
      )}
      {!now && notice && (
        <p className="text-sm text-fg-2" data-testid="voice-notice">
          {notice}
        </p>
      )}
      {left && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-fg-2" data-testid="voice-rest">
          {leftText}
          <QuickButton
            variant="choice"
            onClick={() => {
              // Never heard yet: a voice that landed meanwhile applies to it.
              if (left.why === "away") applyDeferred();
              void playReply(left.idx, left.line);
              focusAfterAction();
            }}
            testid="voice-play-rest"
          >
            {left.why === "away" ? "▶ Play the reply" : "▶ Play the rest"}
          </QuickButton>
        </p>
      )}
      {error && (
        <p className="rounded-md bg-err-soft p-3 text-sm text-err" role="alert" data-testid="voice-error">
          {error}
        </p>
      )}
      {live && phase === "idle" && !redrawing && lastEntry?.role === "learner" && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-fg-2" data-testid="voice-unanswered">
          Your last line has no answer yet.
          <QuickButton
            onClick={() => {
              void askAgain();
              focusAfterAction();
            }}
            testid="voice-ask-again"
          >
            Ask again
          </QuickButton>
        </p>
      )}
      {saving && !saving.on && !ended && (
        <p className="rounded-md bg-warn-soft p-3 text-sm text-warn" data-testid="voice-unsaved">
          This session isn't being saved ({saving.why}). The scene goes on; the next turn tries again. Copy transcript keeps it.
        </p>
      )}

      {live && (
        <div className="flex flex-col gap-2">
          {heldRequest && (
            <div className="flex flex-wrap items-center gap-1.5 self-start rounded-2xl bg-accent-soft py-1 pr-1 pl-3 text-sm text-fg" data-testid="voice-held-request">
              <span className="min-w-0 [overflow-wrap:anywhere]">💬 To the dojo master: “{heldRequest}”</span>
              <QuickButton
                onClick={() => {
                  const text = heldRequest;
                  if (!text || !canAct) return;
                  stopAll();
                  setHeldRequest(null);
                  void runTurn(`${DIRECT} ${text}`, genRef.current, heldTake.current.send(text));
                  // The chip goes: focus to Stop while the turn runs.
                  focusAfterAction();
                }}
                disabled={!canAct}
                testid="voice-held-send"
              >
                Send them
              </QuickButton>
              <button
                type="button"
                className="rounded-full px-1.5 text-fg-3 hover:bg-raised hover:text-fg"
                onClick={(e) => {
                  setHeldRequest(null);
                  heldTake.current.clear();
                  setNotice((was) => (was === HELD_NOTICE ? null : was));
                  // A keyboard user's focus goes to the box (the chip is
                  // gone); a tap moves none, so a phone's keyboard doesn't
                  // pop up (as choose() does). detail is 0 for Enter/Space.
                  if (e.detail === 0) composerRef.current?.focus();
                }}
                aria-label="Drop these words to the dojo master"
                title="Drop them"
              >
                ×
              </button>
            </div>
          )}
          {/* A message for the dojo master waiting in the box is tagged, not
              a mode: ▶ sends it to the dojo master; × makes it an answer in the scene. */}
          {direct && (
            <span className="flex items-center gap-1 self-start rounded-full bg-accent-soft py-0.5 pr-1 pl-2.5 text-sm text-fg sm:text-xs" data-testid="voice-direct-tag">
              💬 To the dojo master · {langs.native || "your language"}
              <button
                type="button"
                className="rounded-full px-1.5 text-fg-3 hover:bg-raised hover:text-fg"
                onClick={() => setDirect(false)}
                aria-label="Send it as your answer in the scene instead"
                title="Send it as your answer in the scene instead"
              >
                ×
              </button>
            </span>
          )}
          {/* Quick requests: one tap each, no recording needed (except the
              dojo master, which opens the mic after its "yes?"). On a phone
              only Help, Stop and End are always out; ⋯ opens the rest. */}
          <div ref={toolbarRef} className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Quick requests">
            <QuickButton onClick={() => control(HELP)} disabled={!canAct} title="What am I being asked? Get a hint — ask again for a bigger one" testid="voice-help">
              💡 Help
            </QuickButton>
            {/* A hand, not ■: that one ends the learner's own recording.
                Always there (aria-disabled when there's nothing to stop): a
                button that vanished once used would drop keyboard focus. */}
            <QuickButton onClick={stopAll} disabled={!replaying && (phase === "idle" || phase === "recording")} title="Stop what's playing or on its way" testid="voice-stop">
              ✋ Stop
            </QuickButton>
            {/* Always out, on a phone too (ld-1rx4): the way to be done with
                a scene must not have to be looked for. */}
            <QuickButton onClick={endHere} title="Finish this scene; it stays in History" testid="voice-end" label="End scene">
              🏁
              <span>
                End<span className="hidden sm:inline"> scene</span>
              </span>
            </QuickButton>
            <button
              type="button"
              className="ml-auto inline-flex min-h-9 min-w-11 items-center justify-center rounded-full border border-line bg-panel px-3 text-fg-2 hover:bg-raised hover:text-fg sm:hidden"
              aria-expanded={moreOpen}
              aria-controls="voice-more"
              aria-label={moreOpen ? "Fewer controls" : "More controls"}
              onClick={() => setMoreOpen((o) => !o)}
              data-testid="voice-more-toggle"
            >
              ⋯
            </button>
            {/* Closed by what's picked in it (not Copy, whose "Copied" shows
                there). Focus goes back to ⋯, which stays. */}
            <div
              id="voice-more"
              onClick={(e) => {
                const b = (e.target as HTMLElement).closest("button");
                if (!moreOpen || !b || b.dataset.testid === "voice-copy") return;
                setMoreOpen(false);
                if (e.detail === 0 && b.contains(document.activeElement)) toolbarRef.current?.querySelector<HTMLElement>('[data-testid="voice-more-toggle"]')?.focus();
              }}
              className={`${moreOpen ? "flex" : "hidden"} w-full flex-wrap items-center gap-1.5 sm:flex sm:w-auto sm:flex-1`}
            >
              <QuickButton onClick={() => void askMaster()} disabled={!sttReady || !canAct} title={`Talk straight to the dojo master in ${langs.native || "your language"}: change the scene, redo something, ask a question`} testid="voice-direct">
                <Mochi size={18} /> Dojo master
              </QuickButton>
              <QuickButton onClick={() => control(EXPLAIN)} disabled={!canAct} title="Explain what was just said: the meaning, the key words, any local note" testid="voice-explain">
                🔎 Explain
              </QuickButton>
              <QuickButton onClick={() => control(SKIP)} disabled={!canAct} title="Skip this exercise and move on" testid="voice-skip">
                ⏭ Skip
              </QuickButton>
              <span className="hidden flex-1 sm:block" />
              {/* "Copy" on a phone, so Restart shares its row with Stop rather
                  taking a third one. */}
              <Button variant="ghost" className="px-2 py-1" onClick={() => copy(transcriptText(entries))} data-testid="voice-copy" aria-label={copyStatus === "copied" ? "Copied" : "Copy transcript"}>
                {copyStatus === "copied" ? "Copied" : (
                  // One child, so the button's gap never lands inside the label.
                  <span>
                    Copy<span className="hidden sm:inline"> transcript</span>
                  </span>
                )}
              </Button>
              {pack.random_scene && saving?.on && !redrawing && !busy && !entries.some((e) => e.role === "learner") && (
                <Button variant="ghost" className="px-2 py-1" onClick={() => void drawAnother()} title="Swap this scene for another one from the pool, before you speak" data-testid="voice-draw-another">
                  Draw another
                </Button>
              )}
              <Button variant="ghost" className="px-2 py-1" onClick={restart} title="Start over: this session ends and is kept in History">
                Restart
              </Button>
            </div>
          </div>
          <form
            className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:flex sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              sendComposer();
            }}
          >
            <div className={`${boxOpen ? "flex" : "hidden"} col-span-3 items-end gap-2 sm:contents`}>
              <textarea
                ref={composerRef}
                aria-label="Your answer"
                className={`${inputClass} max-h-48 min-h-11 flex-1 resize-none overflow-y-auto`}
                rows={1}
                placeholder={
                  direct
                    ? `To the dojo master, in ${langs.native || "your language"}: change the scene, redo that, slower please…`
                    : settings?.review
                      ? "Your words land here to check before sending — or type"
                      : "Type an answer, or tap the wave to speak"
                }
                value={composer}
                onChange={(e) => {
                  setComposer(e.target.value);
                  // An emptied box is no longer a message to the dojo master.
                  // What was recorded went with it.
                  if (!e.target.value.trim()) {
                    setDirect(false);
                    boxTake.current.clear();
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendComposer();
                  }
                }}
              />
              <RoundButton type="submit" variant="secondary" disabled={!composer.trim() || (phase !== "idle" && phase !== "speaking")} label="Send what's in the box" testid="voice-send" className="sm:order-4">
                <SendIcon />
              </RoundButton>
            </div>
            <RoundButton
              variant="ghost"
              className="sm:hidden"
              onClick={() => {
                // With something in it the box stays: there is something to
                // send (or clear) first.
                const open = !typing || !!composer.trim() || direct;
                setTyping(open);
                if (open) window.setTimeout(() => composerRef.current?.focus(), 0);
              }}
              label={boxOpen && !composer.trim() && !direct ? "Hide the box to type in" : "Type instead"}
              expanded={boxOpen}
              testid="voice-type"
            >
              <span className="text-3xl leading-none" aria-hidden="true">⌨</span>
            </RoundButton>
            {phase === "recording" ? (
              <>
                <RoundButton variant="ghost" onClick={stopAll} label="Cancel the recording" testid="voice-cancel" className="order-3 justify-self-end sm:order-1">
                  ×
                </RoundButton>
                <RoundButton ref={doneRef} big onClick={() => void finishListening("tap")} label={settings?.review ? "Done — put my words in the box" : "Done — send what I said"} testid="voice-done" className="order-2">
                  <StopIcon />
                </RoundButton>
              </>
            ) : (
              <RoundButton ref={talkRef} big onClick={() => void startListening()} disabled={!sttReady || busy} label={sttReady ? "Talk — Space also works" : "Set up a speech-to-text provider first"} testid="voice-talk" className="order-2">
                <VoiceWave />
              </RoundButton>
            )}
          </form>
        </div>
      )}
      </div>
      )}

      {started && ended && (
        // After End: the transcript stays to read; the session is over.
        <div ref={endedRef} tabIndex={-1} className="flex flex-wrap items-center gap-2 focus:outline-none" data-testid="voice-ended">
          <span className="text-sm text-fg-2">
            Scene ended.{saving?.on ? " It's in your History, on the Library tab." : saving ? ` Some of it wasn't saved (${saving.why}). Copy transcript keeps it.` : ""}
          </span>
          <span className="flex-1" />
          <Button variant="ghost" className="px-2 py-1" onClick={() => copy(transcriptText(entries))}>
            {copyStatus === "copied" ? "Copied" : "Copy transcript"}
          </Button>
          {/* One press, like every other start: the ended session makes way
              and the next one's opening is asked for (the start request).
              With an empty pool it still clears the recap, as it always
              did, and the card's Start then says why it can't go on. */}
          <Button variant={onPickScene ? "ghost" : "primary"} className="px-3 py-1" onClick={onStartRequest} data-testid="voice-new-session">
            {againLabel(playedScene, packScene(pack))}
          </Button>
          {onPickScene && (
            <Button variant="primary" className="px-3 py-1" onClick={onPickScene} data-testid="voice-pick-another">
              Pick another scene
            </Button>
          )}
        </div>
      )}
      {/* A kids session's stickers, to place, ahead of its recap (ld-j09.2). */}
      {started && ended && recapId && mode === "kids" && <SessionStickers conversationId={recapId} />}
      {started && ended && recapId && <SessionRecap id={recapId} justEnded locale={locale} onGone={recapGone} />}
    </Card>
    {live && showHints && (
      // Its own column, as the timeline's, only where a screen has the room
      // for three (below that it is a row of the talk dock).
      <aside className="shrink-0 max-xl:hidden xl:sticky xl:top-(--below-bars) xl:flex xl:max-h-[calc(100dvh-var(--below-bars)-var(--below-session))] xl:w-60 xl:flex-col xl:has-data-folded:w-8">
        <PhraseHints hints={hints} locale={locale} veiled={veiled > 0} onShow={() => setLiftedIn(stage)} />
      </aside>
    )}
    </div>
    </SayContext.Provider>
    </HoldMicContext.Provider>
  );
}



function slotLabel(slot: VoiceSlot): string {
  const [speaker, gender] = slot.split(":") as [VoiceSpeaker, VoiceGender];
  return `${SPEAKER_LABEL[speaker]} · ${GENDER_LABEL[gender]}`;
}


/* ------------------------------- settings ------------------------------- */

function SettingsBlock({
  reply,
  settings,
  locale,
  slots,
  onChange,
}: {
  reply: VoiceSettingsReply;
  settings: VoiceSettings;
  locale: string | null;
  slots: VoiceSlot[];
  onChange: (patch: Partial<VoiceSettings>) => void;
}) {
  const { configured } = reply;
  const missing = (["elevenlabs", "azure"] as const).filter((p) => !configured[p]);
  const label = "flex flex-col gap-1 text-sm text-fg-2";
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-line bg-panel p-4" data-testid="voice-settings">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Voices
          <select className={inputClass} value={settings.tts} onChange={(e) => onChange({ tts: e.target.value as TtsProvider })}>
            {(["elevenlabs", "azure", "system"] as const).map((p) => (
              <option key={p} value={p} disabled={!configured[p]}>
                {PROVIDER_LABEL[p]}
                {configured[p] ? "" : " (not set up)"}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Listening (speech to text)
          <select className={inputClass} value={settings.stt} onChange={(e) => onChange({ stt: e.target.value as VoiceSettings["stt"] })}>
            {(["elevenlabs", "azure"] as const).map((p) => (
              <option key={p} value={p} disabled={!configured[p]}>
                {PROVIDER_LABEL[p]}
                {configured[p] ? "" : " (not set up)"}
              </option>
            ))}
          </select>
        </label>
        {settings.tts === "elevenlabs" && (
          <label className={label}>
            ElevenLabs model
            <select className={inputClass} value={settings.elevenModel} onChange={(e) => onChange({ elevenModel: e.target.value })}>
              {reply.elevenModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} — {m.note}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={label}>
          Dojo master model
          <select className={inputClass} value={settings.model} onChange={(e) => onChange({ model: e.target.value })}>
            {reply.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.note}
              </option>
            ))}
          </select>
        </label>
      </div>

      {locale && configured[settings.tts] && (
        <VoicePickers provider={settings.tts} locale={locale} slots={slots} settings={settings} onChange={onChange} />
      )}

      <fieldset className="flex flex-col gap-2 text-sm text-fg-2">
        <legend className="mb-1">When does your turn end?</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="turn" checked={settings.turn === "tap"} onChange={() => onChange({ turn: "tap" })} />
          When I tap Done (best for thinking out loud, and for kids)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="turn" checked={settings.turn === "pause"} onChange={() => onChange({ turn: "pause" })} />
          After a pause of
          <input
            type="range"
            aria-label="Pause length"
            min={reply.silence.min}
            max={reply.silence.max}
            step={100}
            value={settings.silenceMs}
            disabled={settings.turn !== "pause"}
            onChange={(e) => onChange({ silenceMs: Number(e.target.value) })}
          />
          <span className="tabular-nums">{(settings.silenceMs / 1000).toFixed(1)} s</span>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={settings.review} onChange={(e) => onChange({ review: e.target.checked })} />
          Let me check (and fix) what it heard before sending
        </label>
        <label className={`flex items-center gap-2 ${settings.turn === "pause" ? "" : "opacity-50"}`}>
          <input type="checkbox" checked={settings.handsFree} disabled={settings.turn !== "pause"} onChange={(e) => onChange({ handsFree: e.target.checked })} />
          Start listening again as soon as the dojo master finishes
        </label>
      </fieldset>

      {missing.length > 0 && (
        <p className="text-sm text-fg-3 sm:text-xs">
          To set up {missing.map((p) => PROVIDER_LABEL[p]).join(" or ")}, add{" "}
          {missing.map((p) => (p === "elevenlabs" ? "ELEVENLABS_API_KEY" : "AZURE_SPEECH_KEY and AZURE_SPEECH_REGION")).join(", or ")} to{" "}
          <code className="font-mono">{reply.envFile}</code> (gitignored). No restart needed.
        </p>
      )}
    </div>
  );
}

/** One voice select per slot (each speaker as a woman and as a man), from
 *  the provider's list for the target locale. Empty slots get defaults the
 *  first time the list loads — natives first, matching gender, all distinct —
 *  so a fresh setup can start right away. ElevenLabs adds a browser for the
 *  whole Voice Library. */
function VoicePickers({
  provider,
  locale,
  slots,
  settings,
  onChange,
}: {
  provider: TtsProvider;
  locale: string;
  slots: VoiceSlot[];
  settings: VoiceSettings;
  onChange: (patch: Partial<VoiceSettings>) => void;
}) {
  const [voices, setVoices] = useState<VoiceChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);
  // Bumped after a library voice is added, to re-list the account's voices.
  const [listVersion, setListVersion] = useState(0);
  const current: Record<string, string | undefined> = settings.voices[provider]?.[locale] ?? {};
  // The latest voices, for merges that land after an await (a library add):
  // the render that started it may be older than a pick made meanwhile.
  const voicesRef = useRef(settings.voices);
  useEffect(() => {
    voicesRef.current = settings.voices;
  }, [settings.voices]);

  useEffect(() => {
    const ctrl = new AbortController();
    listVoices(provider, locale, ctrl.signal).then(
      (r) => {
        setError(null);
        setVoices(r.voices);
      },
      (e) => !ctrl.signal.aborted && setError(errText(e)),
    );
    return () => ctrl.abort();
  }, [provider, locale, listVersion]);

  const setVoice = useCallback(
    (patch: Record<string, string>) => {
      const all = voicesRef.current;
      const byLocale = { ...(all[provider] ?? {}) };
      byLocale[locale] = { ...(byLocale[locale] ?? {}), ...patch };
      const next = { ...all, [provider]: byLocale };
      // Update the ref now too, so two merges in one tick both survive.
      voicesRef.current = next;
      onChange({ voices: next });
    },
    [provider, locale, onChange],
  );

  // An empty slot is Random: the session's cast draws a native voice of that
  // gender each time (/api/voice/cast), so nothing is auto-picked here.

  if (error) return <p className="text-sm text-err">Could not list voices: {error}</p>;
  if (!voices) return <p className="text-sm text-fg-3">Loading voices…</p>;
  const natives = voices.filter((v) => v.match);
  const others = voices.filter((v) => !v.match);
  const option = (v: VoiceChoice) => (
    <option key={v.id} value={v.id}>
      {v.name}
      {v.gender ? ` · ${v.gender.toLowerCase()}` : ""}
      {v.note ? ` · ${v.note}` : ""}
    </option>
  );
  return (
    <div className="flex flex-col gap-3">
      {voices.length === 0 ? (
        <p className="text-sm text-warn">
          {provider === "system"
            ? `No macOS voice for ${locale} is installed. Add one in System Settings → Accessibility → Spoken Content → System voice → Manage Voices.`
            : provider === "elevenlabs"
              ? "Your ElevenLabs account has no voices yet — browse the Voice Library below."
              : `Azure has no voices for ${locale}.`}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2" data-testid="voice-pickers">
          {slots.map((slot) => (
            <label key={slot} className="flex flex-col gap-1 text-sm text-fg-2">
              <span title={slot.startsWith("character:") ? "Anyone else of that gender in the scene gets a different voice" : undefined}>{slotLabel(slot)}</span>
              <select className={inputClass} value={current[slot] ?? ""} onChange={(e) => setVoice({ [slot]: e.target.value })}>
                <option value="">🎲 Random — a new native voice each session</option>
                {natives.length > 0 && <optgroup label={`Speaks ${locale}`}>{natives.map(option)}</optgroup>}
                {others.length > 0 && <optgroup label={natives.length ? "Other voices" : "Voices"}>{others.map(option)}</optgroup>}
                {current[slot] && !voices.some((v) => v.id === current[slot]) && <option value={current[slot]}>{current[slot]} (saved)</option>}
              </select>
            </label>
          ))}
        </div>
      )}
      {provider === "elevenlabs" && (
        <>
          <Button className="self-start" onClick={() => setBrowsing((b) => !b)} aria-expanded={browsing} data-testid="library-toggle">
            {browsing ? "Hide the Voice Library" : `Browse the Voice Library for ${locale} voices`}
          </Button>
          {browsing && (
            <LibraryBrowser
              key={locale}
              locale={locale}
              slots={slots}
              current={current}
              onUse={(slot, voiceId) => {
                setVoice({ [slot]: voiceId });
                setListVersion((n) => n + 1);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

const SORTS: { id: LibrarySort; label: string }[] = [
  { id: "usage_character_count_1y", label: "Most used this year" },
  { id: "trending", label: "Trending" },
  { id: "cloned_by_count", label: "Most added" },
  { id: "created_date", label: "Newest" },
];

/** The ElevenLabs Voice Library, narrowed to native speakers of the target
 *  locale: search, gender, popularity, a description and a preview for each,
 *  and "Use as…" a slot — which adds the voice to the ElevenLabs account
 *  (that is how the API lets you synthesize with a library voice). */
function LibraryBrowser({
  locale,
  slots,
  current,
  onUse,
}: {
  locale: string;
  slots: VoiceSlot[];
  current: Record<string, string | undefined>;
  onUse: (slot: VoiceSlot, voiceId: string) => void;
}) {
  // Adding a voice changes the owner's ElevenLabs account: an admin's call
  // (the server refuses anyone else). Others can use voices already added.
  const isAdmin = useContext(IsAdmin);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [gender, setGender] = useState("");
  const [sort, setSort] = useState<LibrarySort>("usage_character_count_1y");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<LibraryVoice[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  // Voices being added, by id: each row stays busy until its own add settles.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const busyRef = useRef(new Set<string>());
  const [previewing, setPreviewing] = useState<string | null>(null);
  const previewRef = useRef<HTMLAudioElement | null>(null);

  // A new search starts over; "More" appends the next page. "Loading" is
  // derived: the search on screen is not yet the one that has answered.
  const searchKey = JSON.stringify([locale, gender, query, sort, page]);
  const [answered, setAnswered] = useState<string | null>(null);
  const loading = answered !== searchKey;
  useEffect(() => {
    const ctrl = new AbortController();
    searchLibrary({ locale, gender, q: query, sort, page }, ctrl.signal).then(
      (r) => {
        setRows((prev) => (page === 0 ? r.voices : [...prev, ...r.voices]));
        setHasMore(r.hasMore);
        setTotal(r.total);
        setError(null);
        setAnswered(searchKey);
      },
      (e) => {
        if (ctrl.signal.aborted) return;
        setError(errText(e));
        // A failed first page leaves no rows from the previous search for
        // "More voices" to append to; a failed later page keeps what loaded.
        if (page === 0) setRows([]);
        setHasMore(false);
        setAnswered(searchKey);
      },
    );
    return () => ctrl.abort();
  }, [locale, gender, query, sort, page, searchKey]);

  useEffect(() => () => previewRef.current?.pause(), []);

  function restartWith(fn: () => void) {
    fn();
    setPage(0);
  }

  function preview(v: LibraryVoice) {
    const old = previewRef.current;
    if (old) {
      old.onended = null;
      old.pause();
    }
    previewRef.current = null;
    if (previewing === v.id || !v.previewUrl) {
      setPreviewing(null);
      return;
    }
    const a = new Audio(v.previewUrl);
    previewRef.current = a;
    // Pausing a sample that is still loading rejects its play() with an
    // AbortError; only the sample that is still current may reset the button.
    const done = () => previewRef.current === a && setPreviewing(null);
    a.onended = done;
    setPreviewing(v.id);
    a.play().catch(done);
  }

  async function use(v: LibraryVoice, slot: VoiceSlot) {
    if (busyRef.current.has(v.id)) return;
    busyRef.current.add(v.id);
    setBusy(new Set(busyRef.current));
    setStatus(null);
    try {
      const id = v.added ? v.id : (await addLibraryVoice({ ownerId: v.ownerId, voiceId: v.id, name: v.name })).voiceId;
      setRows((rs) => rs.map((r) => (r.id === v.id ? { ...r, added: true } : r)));
      onUse(slot, id);
      setStatus(`${slotLabel(slot)} now speaks as ${v.name}${v.added ? "" : " (added to your ElevenLabs voices)"}.`);
    } catch (e) {
      setStatus(`Could not use ${v.name}: ${errText(e)}`);
    } finally {
      busyRef.current.delete(v.id);
      setBusy(new Set(busyRef.current));
    }
  }

  const inUse = new Map<string, string[]>();
  for (const slot of slots) {
    const id = current[slot];
    if (id) inUse.set(id, [...(inUse.get(id) ?? []), slotLabel(slot)]);
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-line p-3" data-testid="library">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          restartWith(() => setQuery(q.trim()));
        }}
      >
        <input className={`${inputClass} min-w-40 flex-1`} placeholder="Search: warm, older, storyteller…" aria-label="Search voices" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={`${inputClass} w-auto`} aria-label="Gender" value={gender} onChange={(e) => restartWith(() => setGender(e.target.value))}>
          <option value="">Women and men</option>
          <option value="female">Women</option>
          <option value="male">Men</option>
        </select>
        <select className={`${inputClass} w-auto`} aria-label="Sort" value={sort} onChange={(e) => restartWith(() => setSort(e.target.value as LibrarySort))}>
          {SORTS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
        <Button type="submit">Search</Button>
      </form>
      <p className="text-sm text-fg-3 sm:text-xs">
        Native {locale} speakers from the ElevenLabs Voice Library{total != null ? ` · ${total.toLocaleString()} voices` : ""}. ▶ plays the sharer's sample;{" "}
        {isAdmin ? '"Use as" adds the voice to your ElevenLabs account.' : '"Use as" works for voices already added; only an admin can add one.'}
      </p>
      {status && (
        <p className="text-sm text-accent" role="status">
          {status}
        </p>
      )}
      {error && <p className="text-sm text-err">Could not search the library: {error}</p>}
      <ul className="flex max-h-[32rem] flex-col divide-y divide-line overflow-y-auto" aria-label="Library voices">
        {rows.map((v) => (
          <li key={v.id} className="flex flex-col gap-1 py-2" data-testid="library-voice">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="shrink-0 rounded border border-line px-2 py-0.5 text-sm text-fg-2 hover:bg-raised disabled:opacity-40"
                onClick={() => preview(v)}
                disabled={!v.previewUrl}
                aria-label={previewing === v.id ? `Stop the sample of ${v.name}` : `Play a sample of ${v.name}`}
              >
                {previewing === v.id ? "■" : "▶"}
              </button>
              <span className="font-medium text-fg">{v.name}</span>
              <span className="text-sm text-fg-3 sm:text-xs">
                {[v.gender, v.age, v.accent, v.useCase].filter(Boolean).join(" · ")}
              </span>
              <span className="flex-1" />
              <span className="text-sm text-fg-3 tabular-nums sm:text-xs" title={`${v.usage1y.toLocaleString()} characters this year · ${v.clonedBy.toLocaleString()} adds`}>
                {compact.format(v.usage1y)} chars/yr · {compact.format(v.clonedBy)} adds
              </span>
            </div>
            {v.description && <p className="line-clamp-2 text-sm text-fg-2">{v.description}</p>}
            <div className="flex flex-wrap items-center gap-2">
              {(isAdmin || v.added) && (
              <select
                className={`${inputClass} w-auto`}
                aria-label={`Use ${v.name} as`}
                value=""
                disabled={busy.has(v.id)}
                onChange={(e) => e.target.value && void use(v, e.target.value as VoiceSlot)}
              >
                <option value="">{busy.has(v.id) ? "Adding…" : "Use as…"}</option>
                {[...slots]
                  .sort((a, b) => Number(b.endsWith(`:${v.gender}`)) - Number(a.endsWith(`:${v.gender}`)))
                  .map((slot) => (
                    <option key={slot} value={slot}>
                      {slotLabel(slot)}
                    </option>
                  ))}
              </select>
              )}
              {inUse.has(v.id) && <span className="text-sm text-accent sm:text-xs">In use: {inUse.get(v.id)!.join(", ")}</span>}
              {v.added && !inUse.has(v.id) && <span className="text-sm text-fg-3 sm:text-xs">In your voices</span>}
            </div>
          </li>
        ))}
      </ul>
      {loading && <p className="text-sm text-fg-3">Loading…</p>}
      {!loading && rows.length === 0 && !error && <p className="text-sm text-fg-3">No voices match.</p>}
      {hasMore && !loading && (
        <Button className="self-start" onClick={() => setPage((p) => p + 1)}>
          More voices
        </Button>
      )}
    </div>
  );
}

/** The target-language phrases of the dojo master's last two turns, newest
 *  first: what the learner is most likely about to say. Sent as hints for
 *  speech to text, capped so the URL stays short. */
function expectedPhrases(history: VoiceHistoryItem[]): string[] {
  const out: string[] = [];
  // The query string must stay well under Node's 16 KB header limit, and
  // CJK text grows ~9x when URL-encoded: cap the encoded total, not a count.
  let budget = 6000;
  const masters = history.filter((h): h is Extract<VoiceHistoryItem, { role: "master" }> => h.role === "master").slice(-2).reverse();
  for (const h of masters) {
    for (const line of h.lines) {
      for (const g of line.segments ?? []) {
        if (g.lang !== "target") continue;
        const phrase = g.text.slice(0, 300);
        const cost = encodeURIComponent(phrase).length + 6;
        if (cost > budget) return out;
        budget -= cost;
        out.push(phrase);
      }
    }
  }
  return out;
}

/** A voice someone in the scene has had: the cast entry, its fallback, and
 *  the age it was drawn (or kept) for. */
/** A person's voice. `tentative`: the slot's voice when their draw began,
 *  used until it lands (or after it fails), but not yet theirs for good. */
type HeldVoice = { voice: VoiceCastReply["cast"][string]; fallback?: string; asked?: VoiceAge; tentative?: true };

/** The voice a clip is made in, and the account voice for a refusal. */
type SpeakAs = { voice?: string; fallback?: string };

/** Each person's voice by its name, for the header. */
const namesOf = (held: ReadonlyMap<string, HeldVoice>): Record<string, string> => Object.fromEntries([...held].map(([k, h]) => [k, h.voice.name]));

/** The voice id this session's cast gives a line: its speaker and gender's
 *  slot. An untagged narrator line takes the session's narrator gender; an
 *  untagged character line, whichever of the speaker's slots exists. */
function castSlotFor(cast: VoiceCastReply | null, line: VoiceLine): string | undefined {
  if (!cast) return undefined;
  // The narrator keeps the session's voice even when a line's tag says
  // otherwise: one narrator, one voice.
  const g = line.speaker === "narrator" ? cast.narratorGender : line.gender;
  if (g) return `${line.speaker}:${g}`;
  return [`${line.speaker}:female`, `${line.speaker}:male`].find((k) => cast.cast[k]);
}

function castVoiceFor(cast: VoiceCastReply | null, line: VoiceLine): string | undefined {
  const slot = castSlotFor(cast, line);
  return slot ? cast?.cast[slot]?.id : undefined;
}

/** The account voice to say a line in if its cast voice is refused (a
 *  free plan and a library voice). */
function castFallbackFor(cast: VoiceCastReply | null, line: VoiceLine): string | undefined {
  const slot = castSlotFor(cast, line);
  return slot ? cast?.fallbacks?.[slot] : undefined;
}

const AGE_LABEL: Record<VoiceAge, string> = { child: "a child", young: "young", middle: "middle-aged", old: "old" };

/** "Narrator Marlene · Doña Carmen, old: voice Rosa · Beto, young: voice
 *  Alejandro": the narrator for the gender this session uses, then everyone
 *  in the scene so far with the voice they have. A tag heard with nobody
 *  named on it is listed by its role. A drill (First steps) has the narrator
 *  alone. */
/** A kept session's voices by person. A key that is nobody's here is an older
 *  version's (heldKey). */
function restoredVoices(held?: [string, unknown][], entries: VoiceHistoryItem[] = []): Map<string, HeldVoice> {
  const here = new Set(sceneCast(entries).map((p) => p.key));
  return new Map((held ?? []).map(([k, h]) => [here.has(k) ? k : heldKey(k), h as HeldVoice]));
}

function castSummary(cast: VoiceCastReply, people: Person<VoiceAge>[], voices: Record<string, string>, used?: Set<string>, drill = false, guests?: Map<string, string>): string {
  const parts: string[] = [];
  const narrator = `narrator:${cast.narratorGender}`;
  if (cast.cast[narrator]) parts.push(`Narrator ${voices[personKey(narrator, "")] ?? cast.cast[narrator].name}`);
  if (drill) return parts.join(" · ");
  for (const [slot, v] of Object.entries(cast.cast)) {
    const [speaker, gender] = slot.split(":");
    if (speaker === "narrator") continue;
    const role = `${speaker[0].toUpperCase()}${speaker.slice(1)} (${gender === "female" ? "woman" : "man"})`;
    const here = people.filter((p) => p.slot === slot);
    for (const p of here) parts.push(`${[guests?.get(p.key) ?? (personLabel(p.name) || role), p.age && AGE_LABEL[p.age]].filter(Boolean).join(", ")}: voice ${voices[p.key] ?? v.name}`);
    // Only the voices heard so far: kids mode has six slots, most unused.
    if (!here.length && (!used || used.has(slot))) parts.push(`${role} ${v.name}`);
  }
  return parts.join(" · ");
}

/** Size the composer to its text (up to its max height, then it scrolls). */
function fitComposer(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
}

/** Sensei Mochi follows the session: talking only while a voice can be
 *  heard, listening while the mic is open, thinking while anything is on its
 *  way, and a calm bow otherwise. */
function mochiMood(status: Status | null, started: boolean): MochiMood {
  if (status && status.mood !== "idle") return status.mood;
  return started ? "happy" : "idle";
}

const MOOD_LABEL: Record<MochiMood, string> = {
  idle: "ready to begin",
  happy: "waiting for you",
  thinking: "thinking",
  talking: "speaking",
  listening: "listening",
};

/** The Talk button's icon: a sound wave, the usual mark for "talk to the
 *  assistant" in voice apps, rather than a microphone. */
function VoiceWave() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M3 8.5v3M7 5.5v9M11 3v14M15 6.5v7M19 9v2" />
    </svg>
  );
}

/** The dial's three settings, each with the note shown beside it. */
const COACHING_CHOICES: { value: Coaching; label: string; note: string }[] = [
  { value: "off", label: "Off", note: "No tone checks: nothing is scored, shown or kept." },
  { value: "light", label: "Light", note: "Tone marks under your lines; the dojo master steps in briefly on a clear miss, at most once a turn." },
  { value: "strict", label: "Strict", note: "As light, and the dojo master asks you to say a missed word again." },
];

/** The dial's notes where words are checked, not tones (ld-ne0.17). */
const WORD_COACHING_CHOICES: typeof COACHING_CHOICES = [
  { value: "off", label: "Off", note: "No pronunciation checks: nothing is sent for checking or shown." },
  { value: "light", label: "Light", note: "Word marks under your lines; the dojo master steps in briefly on a word that clearly didn't sound right, at most once a turn." },
  { value: "strict", label: "Strict", note: "As light, and the dojo master asks you to say that word again." },
];

/** The session's coaching dial (adults; tones in Mandarin, words in a
 *  language the word check measures): the same pill group as the readings
 *  toggle beside it. Takes effect from the next recording. */
function CoachingDial({ value, onChange, words = false }: { value: Coaching; onChange: (c: Coaching) => void; words?: boolean }) {
  const choices = words ? WORD_COACHING_CHOICES : COACHING_CHOICES;
  const note = choices.find((c) => c.value === value)?.note ?? "";
  const label = words ? "Pronunciation coaching" : "Tone coaching";
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1" data-testid="voice-coaching">
      <span className="text-sm text-fg-3 sm:text-xs" aria-hidden="true" title={note}>
        {label}
      </span>
      <span className="sr-only">{note}</span>
      {choices.map((c) => (
        <button
          key={c.value}
          type="button"
          aria-pressed={value === c.value}
          title={c.note}
          className={`rounded-full border px-2.5 py-0.5 text-sm sm:text-xs ${value === c.value ? "border-accent bg-accent-soft text-accent" : "border-line text-fg-2 hover:bg-raised"}`}
          onClick={() => onChange(c.value)}
          data-testid={`voice-coaching-${c.value}`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

/** A quick-request chip above the composer, or a check-in answer. */
function QuickButton({ onClick, disabled, title, testid, label, variant = "quick", children }: { label?: string; onClick: (e: MouseEvent<HTMLButtonElement>) => void; disabled?: boolean; title?: string; testid?: string; variant?: "quick" | "choice"; children: ReactNode }) {
  const look = variant === "choice"
    ? "border-accent bg-accent-soft text-fg hover:bg-accent hover:text-accent-ink"
    : "border-line bg-panel text-fg-2 hover:bg-raised hover:text-fg";
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-[family-name:var(--font-display)] text-sm transition-colors aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${look}`}
      // aria-disabled, not disabled: a disabled button drops keyboard focus
      // to the page while a turn runs, and the next Space would open the mic.
      onClick={(e) => {
        if (!disabled) onClick(e);
      }}
      aria-disabled={disabled || undefined}
      title={title}
      aria-label={label}
      data-testid={testid}
    >
      {children}
    </button>
  );
}

/** Talk, Done and Send beside the composer: round icon buttons, like a
 *  chat app's. The label is the accessible name and the tooltip. */
function RoundButton({ ref, onClick, disabled, label, testid, type = "button", variant = "primary", big, expanded, className = "", children }: { big?: boolean; expanded?: boolean; className?: string; ref?: Ref<HTMLButtonElement>; onClick?: () => void; disabled?: boolean; label: string; testid?: string; type?: "button" | "submit"; variant?: "primary" | "secondary" | "ghost"; children: ReactNode }) {
  const look = {
    primary: "border-accent-edge bg-accent text-accent-ink shadow-[0_3px_0_var(--accent-edge)]",
    secondary: "border-line bg-panel text-fg shadow-[0_3px_0_var(--line)]",
    ghost: "border-transparent text-fg-3 text-xl",
  }[variant];
  // A disabled button doesn't light up or press down.
  const live = disabled
    ? ""
    : {
        primary: "hover:bg-accent-hover active:translate-y-[2px] active:shadow-[0_1px_0_var(--accent-edge)]",
        secondary: "hover:bg-raised active:translate-y-[2px] active:shadow-[0_1px_0_var(--line)]",
        ghost: "hover:bg-raised hover:text-fg",
      }[variant];
  return (
    <button
      ref={ref}
      type={type}
      className={`mb-[3px] inline-flex ${big ? "size-16 sm:size-11" : "size-11"} shrink-0 items-center justify-center rounded-full border transition-[background-color,transform,box-shadow] duration-75 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${look} ${live} ${className}`}
      aria-expanded={expanded}
      // aria-disabled, not disabled: a disabled button drops keyboard focus
      // to the page (after Send, say), and the next Space would open the mic
      // over the dojo master. A submit that is "disabled" doesn't submit.
      onClick={(e) => {
        if (disabled) {
          e.preventDefault();
          return;
        }
        onClick?.();
      }}
      aria-disabled={disabled || undefined}
      aria-label={label}
      title={label}
      data-testid={testid}
    >
      {children}
    </button>
  );
}

function StopIcon() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
      <rect x="4" y="4" width="12" height="12" rx="2.5" fill="currentColor" />
    </svg>
  );
}

/** A right-facing triangle: send. */
function SendIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <path d="M5 3.5 17 10 5 16.5Z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}


