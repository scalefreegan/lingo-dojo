/* Who has the floor in a voice session, and what is heard next (ld-2w2,
 * docs/VOICE.md §Playback: replays, pauses and who is speaking). Three
 * things can want the speaker: the reply being delivered, an old line
 * replayed over it, and the learner, who always wins (Talk and Send stop
 * both). A replay only borrows the floor: it never cancels the turn on its
 * way, and the reply goes on from its first unheard line afterwards.
 *
 * No React and no DOM here, so `node --test` covers it
 * (scripts/tests/playback.test.mjs). */

/** A reply being spoken: where it is, and the first line not yet heard. */
export interface Delivery {
  /** Its transcript entry. */
  idx: number;
  /** The first line not heard to its end. */
  next: number;
}

/** `p`, or null as soon as `signal` aborts (whatever `p` does then). */
export function until<T>(p: Promise<T>, signal: AbortSignal): Promise<T | null> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      p.catch(() => {});
      return resolve(null);
    }
    const stop = () => resolve(null);
    signal.addEventListener("abort", stop, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

/** `run`, given up after `ms` with `message`: its own signal is aborted then,
 *  or with `signal`. */
export async function within<T>(run: (signal: AbortSignal) => Promise<T>, ms: number, message: string, signal: AbortSignal): Promise<T> {
  const c = new AbortController();
  const stop = () => c.abort();
  if (signal.aborted) c.abort();
  signal.addEventListener("abort", stop, { once: true });
  let late = false;
  const t = setTimeout(() => {
    late = true;
    c.abort();
  }, ms);
  try {
    return await run(c.signal);
  } catch (e) {
    throw late && !signal.aborted ? new Error(message) : e;
  } finally {
    clearTimeout(t);
    signal.removeEventListener("abort", stop);
  }
}

/** `p`, with `tell` called every `everyMs` until it settles. For saying that
 *  a wait is silent: asked again and again, not once, as the last clip's
 *  tail (an overlap) may still be playing when the wait begins. */
export async function tellWhile<T>(p: Promise<T>, tell: () => void, everyMs: number): Promise<T> {
  const t = setInterval(tell, everyMs);
  try {
    return await p;
  } finally {
    clearInterval(t);
  }
}

/** What names a clip in the session's cache: its place in the transcript and
 *  everything asked of the voice. The place alone isn't enough: a reply
 *  stopped or failed part-way leaves the transcript, and the next one's lines
 *  take the same places with other words. `fallback` is left out: it is only
 *  for a voice that is refused, and a change of it isn't worth a new clip. */
export function clipKey(at: string, ask: { text: string } & Record<string, unknown>): string {
  return `${at}@${JSON.stringify({ ...ask, fallback: undefined })}`;
}

/** The one speaker, shared by the reply being delivered and a replay. */
export interface Floor {
  /** The reply being delivered, or null. */
  readonly delivery: Delivery | null;
  /** Whether a replay has the floor. */
  readonly replaying: boolean;
  /** Speak a reply: `play(from, cut)` plays its lines from `from` on, moving
   *  `d.next` as each is heard, until they end or `cut` aborts. While a
   *  replay has the floor it waits, then goes on from `d.next`. Resolves when
   *  the reply is over or `signal` aborts; rejects as `play` does. */
  deliver(d: Delivery, signal: AbortSignal, play: (from: number, cut: AbortSignal) => Promise<void>): Promise<void>;
  /** Take the floor for a replay: cuts the reply's line, and an earlier
   *  replay for good. `release` gives it back (true when it was still ours). */
  take(): { signal: AbortSignal; release: () => boolean };
  /** End any replay. The reply is the turn's: its own signal ends it. */
  clear(): void;
}

export function floor(): Floor {
  let delivery: Delivery | null = null;
  let cut: AbortController | null = null;
  let replay: { ctrl: AbortController; over: Promise<void>; end: () => void } | null = null;
  const drop = () => {
    const was = replay;
    replay = null;
    was?.ctrl.abort();
    was?.end();
  };
  return {
    get delivery() {
      return delivery;
    },
    get replaying() {
      return replay !== null;
    },
    async deliver(d, signal, play) {
      delivery = d;
      try {
        for (;;) {
          // A second replay may have taken over from the first: look again.
          while (replay && !signal.aborted) await until(replay.over, signal);
          if (signal.aborted) return;
          const mine = new AbortController();
          const stop = () => mine.abort();
          signal.addEventListener("abort", stop, { once: true });
          cut = mine;
          try {
            await play(d.next, mine.signal);
          } finally {
            signal.removeEventListener("abort", stop);
            if (cut === mine) cut = null;
          }
          if (signal.aborted || !mine.signal.aborted) return;
        }
      } finally {
        if (delivery === d) delivery = null;
      }
    },
    take() {
      drop();
      let end = () => {};
      const over = new Promise<void>((r) => (end = r));
      const mine = { ctrl: new AbortController(), over, end };
      replay = mine;
      cut?.abort();
      return {
        signal: mine.ctrl.signal,
        release: () => {
          const ours = replay === mine;
          if (ours) replay = null;
          mine.end();
          return ours;
        },
      };
    },
    clear: drop,
  };
}

/** The first unheard line after line `line` of entry `idx` was replayed to
 *  its end: the replay counts as hearing it only when it was the next one.
 *  A line further on doesn't move it, or the ones between would be lost. */
export function nextAfterReplay(at: Delivery, idx: number, line: number): number {
  return at.idx === idx && at.next === line ? line + 1 : at.next;
}

/** A reply not heard to its end, offered under the transcript. `line` is the
 *  first unheard one. */
export interface Rest {
  idx: number;
  line: number;
  /** Stopped (by Stop or by opening the mic), failed, or came while Go was hidden. */
  why: "stopped" | "failed" | "away";
}

/** What is left of a reply of `lines` lines, or null when all was heard. */
export function restOf(d: Delivery | null, lines: number, why: Rest["why"]): Rest | null {
  return d && d.next < lines ? { idx: d.idx, line: d.next, why } : null;
}

/* ------------------------------- the status ------------------------------- */

export type Phase = "idle" | "opening" | "recording" | "transcribing" | "thinking" | "speaking";

/** What a voice is doing while something is being spoken:
 *  - `more`: the next line is still being written
 *  - `finding`: a voice is being drawn for a new person
 *  - `making`: the audio is asked for; nothing can be heard
 *  - `audible`: it is playing (or in the short gap between two lines)
 *  - `paused`: stopped from outside the page (a headset, a media key, a call)
 *  - `blocked`: the browser won't play until the learner presses something */
export type Voice = "more" | "finding" | "making" | "audible" | "paused" | "blocked";

export interface StatusInput {
  phase: Phase;
  voice: Voice;
  /** An old line is being replayed over whatever `phase` says. */
  replaying: boolean;
  kids: boolean;
  /** Seconds in the current wait (`waiting`). */
  secs: number;
  /** While recording: how it ends, and for whom ("English"), when it's the dojo master's. */
  ends?: string;
  direct?: string | null;
}

export interface Status {
  /** A shape as well as words, so nothing hangs on colour. */
  icon: string;
  text: string;
  /** For a screen reader: only on a change of who is doing what, never the
   *  seconds. "" while a voice can be heard: it speaks for itself. */
  say: string;
  mood: "idle" | "thinking" | "talking" | "listening";
  /** Whether it is a wait worth counting. */
  waiting: boolean;
  /** The button that sets a held voice going again. */
  resume?: string;
}

/** A wait for a voice this long is slow: say that talking is possible. */
export const SLOW_SECS = 8;

/** The status line, or null when nothing is going on. */
export function sessionStatus({ phase, voice, replaying, kids, secs, ends = "", direct = null }: StatusInput): Status | null {
  // Talk and Send wait for a turn or a transcription on its way (Stop ends
  // that): a replay over one mustn't promise them.
  const canTalk = phase === "idle" || phase === "speaking";
  const who = kids ? "Sensei Mochi" : "The dojo master";
  const wait = (icon: string, text: string): Status => ({ icon, text: secs > 0 ? `${text}… ${secs}s` : `${text}…`, say: `${text}…`, mood: "thinking", waiting: true });
  if (replaying || phase === "speaking") {
    const back = !replaying || phase === "idle" ? "" : phase === "transcribing" ? " Your words are on their way." : " Then back to the scene.";
    switch (voice) {
      case "paused":
        return { icon: "⏸", text: kids || !canTalk ? "Paused." : "Paused. Resume, or just say the next thing.", say: "Paused.", mood: "idle", waiting: false, resume: "▶ Resume" };
      case "blocked":
        return { icon: "🔇", text: kids ? "The sound is waiting for you." : "Your browser is holding the sound.", say: "The sound is held. Press Play to hear it.", mood: "idle", waiting: false, resume: "▶ Play" };
      case "audible":
        return replaying
          ? { icon: "🔁", text: `Playing that line again.${back}`, say: "", mood: "talking", waiting: false }
          : { icon: "🔊", text: `${who} is talking. Listen!`, say: "", mood: "talking", waiting: false };
      case "more":
        return wait("💭", `${who} is thinking of what comes next`);
      case "finding":
        return wait("⏳", "Finding a voice");
      case "making": {
        const s = wait("⏳", kids ? "Getting the voice ready" : "Getting the voice ready, no sound yet");
        return secs >= SLOW_SECS ? { ...s, text: `${s.text} · it's slow${kids ? " today" : canTalk ? "; you can go on without it" : ""}` } : s;
      }
    }
  }
  switch (phase) {
    case "opening":
      return wait("🎙", "Opening your microphone");
    case "recording": {
      const text = `Your turn: recording you${direct ? ` in ${direct}, for the dojo master` : ""}`;
      return { icon: "🎙", text: `${text}${ends}`, say: `${text}${ends}`, mood: "listening", waiting: false };
    }
    case "transcribing":
      return wait("✍️", "Writing down what you said");
    case "thinking":
      return wait("💭", `${who} is thinking`);
    default:
      return null;
  }
}
