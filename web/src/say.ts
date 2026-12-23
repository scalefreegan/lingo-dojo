import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { phraseAudio, soundEpochNow, type SpokenClip } from "./api";
import { within } from "./playback";
import { correctionsNow } from "./script/ruby.tsx";
import type { ModelPace } from "./types";

/* Saying one phrase again (ld-o7tv, docs/VOICE.md §Hearing a phrase again):
 * ▶ and Slow in the phrase list, the definition box and the
 * sound guide. In a scene the session's own speaker plays it (SayContext,
 * VoicePanel), so the narrator waits and then goes on; anywhere else it is
 * played here, one at a time. */

const CLIPS_MAX = 120;
/** A phrase that takes longer than this is given up: in a scene the
 *  narrator waits for it. */
const PHRASE_TIMEOUT_MS = 40_000;
const clips = new Map<string, Promise<SpokenClip>>();

/** The clip of `text`, asked for once while the page is open. */
export function phraseClip(text: string, locale: string, pace: ModelPace): Promise<SpokenClip> {
  // Another learner or new voice settings: another epoch, another clip. So
  // is a corrected Mandarin reading, which the server says differently.
  const key = JSON.stringify([soundEpochNow(), correctionsNow(), locale, text, pace]);
  let clip = clips.get(key);
  if (!clip) {
    if (clips.size >= CLIPS_MAX) clips.delete(clips.keys().next().value!);
    // Not cancelled by the next press: it is paid for, and kept.
    clip = within((s) => phraseAudio({ text, locale, ...(pace === "careful" ? { pace } : {}) }, s), PHRASE_TIMEOUT_MS, "The voice took too long to answer.", new AbortController().signal);
    clips.set(key, clip);
    // A failure isn't kept: the next press tries again.
    clip.catch(() => clips.delete(key));
  }
  return clip;
}

/** Plays a phrase to its end (or until something else takes over). Rejects
 *  when it can't be said. */
export type SayFn = (text: string, locale: string, pace: ModelPace) => Promise<void>;
export const SayContext = createContext<SayFn | null>(null);

/** Keeps the scene's mic closed until the returned function is called: the
 *  sound guide is for trying sounds aloud, which are no answer to the
 *  narrator. Null outside a scene. */
export const HoldMicContext = createContext<(() => () => void) | null>(null);

let current: (() => void) | null = null;
let seq = 0;
/** Stop the phrase playing outside a scene. */
export function stopSaying(): void {
  seq++;
  current?.();
}
const sayHere: SayFn = async (text, locale, pace) => {
  stopSaying();
  const mine = seq;
  const { blob, playbackRate } = await phraseClip(text, locale, pace);
  if (mine !== seq) return;
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.preservesPitch = true;
  audio.playbackRate = playbackRate;
  try {
    await new Promise<void>((resolve, reject) => {
      current = () => {
        audio.pause();
        resolve();
      };
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error("the browser could not play that audio"));
      audio.play().catch((e: unknown) => ((e as Error)?.name === "AbortError" ? resolve() : reject(e)));
    });
  } finally {
    if (mine === seq) current = null;
    URL.revokeObjectURL(url);
  }
};

/** `say`, with which press is playing (`busy`) and the last failure. */
export function useSay() {
  const session = useContext(SayContext);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gone = useRef(false);
  const press = useRef(0);
  useEffect(() => {
    const presses = press;
    gone.current = false;
    return () => {
      gone.current = true;
      // A phrase whose button is gone stops, outside a scene; in one, the
      // session decides (a new line re-draws the list while it plays).
      if (presses.current && !session) stopSaying();
    };
  }, [session]);
  const say = useCallback(
    async (text: string, locale: string, pace: ModelPace = "natural") => {
      const mine = ++press.current;
      setError(null);
      setBusy(`${pace}:${text}`);
      try {
        await (session ?? sayHere)(text, locale, pace);
      } catch (e) {
        if (!gone.current && mine === press.current) setError(String((e as Error)?.message || e));
      } finally {
        if (!gone.current && mine === press.current) setBusy(null);
      }
    },
    [session],
  );
  return { say, busy, error };
}
