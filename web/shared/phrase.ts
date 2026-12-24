/* What a voice is asked to say for one phrase (docs/VOICE.md §Hearing a
 * phrase again): the server's rule, shared so the page offers no button the
 * route would refuse. */

/** The longest phrase /api/voice/phrase says: a gloss's term (parseGlosses). */
export const MAX_PHRASE_CHARS = 200;

/** A phrase as it is said: one line, without a closing note in brackets ("la
 *  vuelta (el cambio)"), or "" when nothing is left to say. A number alone
 *  counts: "25" is how transcription writes a spoken one. */
export function phraseToSay(text: unknown): string {
  if (typeof text !== "string" || text.length > MAX_PHRASE_CHARS) return "";
  const t = text.replace(/[\r\n|]+/g, " ").trim().replace(/\s*[(（][^()（）]*[)）]\s*$/u, "").trim();
  return /[\p{L}\p{N}]/u.test(t) ? t : "";
}
