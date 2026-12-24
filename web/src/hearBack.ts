import { phraseToSay } from "../shared/phrase.ts";

/* Hearing the learner's own line again (docs/VOICE.md §Hearing yourself):
 * their recording, and the narrator saying what the line says. No React and
 * no DOM here, so `node --test` covers it (scripts/tests/hear-back.test.mjs). */

/** A recording and the exact message its transcript became. Held in the
 *  page's memory only: never stored, never sent anywhere again. */
export interface Take {
  text: string;
  wav: Blob;
}

/** What a press plays: the recording, the narrator (or slowly), or the
 *  recording and then the narrator. */
export type HearWhat = "me" | "heard" | "slow" | "both";

/** The take that is `message`'s own, or null: words edited, joined to others
 *  or typed since are not what was recorded. */
export function takeFor(take: Take | null | undefined, message: string): Take | null {
  return take && take.text === message ? take : null;
}

/** The recording behind words that wait to be sent (the box, a held request).
 *  It stays with them until they are sent or dropped, whatever else is said
 *  or pressed meanwhile, and is given only for exactly its own words. */
export class WaitingTake {
  #take: Take | null = null;
  /** `text` was recorded and added to what waits. The first one is kept
   *  until `send` or `clear`: its words are its own again if the rest is
   *  deleted. */
  add(text: string, wav: Blob): void {
    this.#take ??= { text, wav };
  }
  /** The words are sent: their recording, or null; either way it is let go. */
  send(text: string): Blob | null {
    const wav = takeFor(this.#take, text)?.wav ?? null;
    this.#take = null;
    return wav;
  }
  /** The words are dropped. */
  clear(): void {
    this.#take = null;
  }
}

/** What a learner's line offers. `said` is its words without any tag;
 *  `direct`, that it was a request to the dojo master in the learner's own
 *  language, which the narrator has no reason to say back. */
export function hearOffers({ said, direct, recorded }: { said: string; direct: boolean; recorded: boolean }): { me: boolean; say: string | null; both: boolean } {
  const say = direct ? null : phraseToSay(said) || null;
  return { me: recorded, say, both: recorded && !!say };
}
