// What a First steps drill makes of a short word (ld-b0cv; docs/VOICE.md
// §Hearing a drill's words): the pure half. The narrator names the word it
// asked for (an ASK line, voice.mjs); when speech-to-text heard something
// else, Azure scores the recording against that word, and how firmly the
// narrator may react depends on how likely the word is to be heard right at
// all. Used by web/server/drillHearing.ts; node --test covers it directly.

import { fold } from "./keyterms.mjs";
import { unspaced } from "./phrases.mjs";
import { ownLanguageLine } from "./pronunciation-live.mjs";

const letters = (t) => [...t].filter((c) => /\p{L}/u.test(c));
const wordsOf = (t) => t.split(/[^\p{L}\p{M}'-]+/u).filter(Boolean);
/** ё is as often written е. */
const same = (t) => fold(t).replace(/ё/g, "е");
/** Only letters: how two spellings of what was said are compared. */
const bare = (t) => same(t).replace(/[^\p{L}\p{M}]/gu, "");

/**
 * How likely speech recognition is to get `text` right when it is all the
 * learner says:
 *  - "hard": next to nothing to go on ("un", "eau", "deux", "è"): often
 *    heard as a filler, whoever says it;
 *  - "fair": one short word ("trois", "quatre", "agua");
 *  - "clear": a longer word or several.
 * Counted from the spelling, so a rough guess: vowel groups stand for
 * syllables, and scripts that don't write their vowels go by letters.
 */
export function hearability(text, locale) {
  const t = fold(text);
  const n = letters(t).length;
  if (unspaced(locale)) return n <= 1 ? "hard" : n <= 2 ? "fair" : "clear";
  if (wordsOf(t).length > 1) return "clear";
  // Without accents: é and ё count as the vowels they are.
  const plain = t.normalize("NFD").replace(/\p{M}/gu, "");
  // A Hangul letter is a syllable already.
  if (/\p{Script=Hangul}/u.test(t)) return n <= 1 ? "hard" : n <= 2 ? "fair" : "clear";
  if (/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]/u.test(plain)) {
    const syllables = (plain.match(/[aeiouyæøœаеиоуыэюяαεηιουω]+/gu) ?? []).length;
    return n > 6 ? "clear" : n <= 4 && syllables <= 1 ? "hard" : "fair";
  }
  // Hindi writes its vowels as signs on the letters: पानी is two syllables.
  const signs = (t.match(/[\u093E-\u094C]/g) ?? []).length;
  return n + signs <= 2 ? "hard" : n + signs <= 4 ? "fair" : "clear";
}

/** Whether the transcript is the word asked for (alone or with more). */
export function heardAsked(transcript, asked, locale) {
  const want = bare(asked);
  if (!want) return false;
  if (unspaced(locale)) return bare(transcript).includes(want);
  return bare(transcript) === want || ` ${wordsOf(same(transcript)).join(" ")} `.includes(` ${wordsOf(same(asked)).join(" ")} `);
}

/** A number written in digits ("2." for "deux"): the narrator can read it,
 *  but it can't be compared with a word here. */
export const inDigits = (t) => /\p{N}/u.test(t) && !/\p{L}/u.test(t);

/** Whether the transcript has a word this drill taught that isn't in the one
 *  asked for: a real answer, just the wrong one ("dix, dix" or "le dix" for
 *  "six", also when it was taught as "dix cafés"). */
function anotherTaught(transcript, asked, taught, locale) {
  if (unspaced(locale)) {
    const said = bare(transcript);
    const want = bare(asked);
    return taught.map(bare).some((t) => t && ((said.includes(t) && !want.includes(t)) || (t.includes(said) && !want.includes(said))));
  }
  const want = new Set(wordsOf(same(asked)));
  const known = new Set(taught.flatMap((t) => wordsOf(same(t))).filter((w) => !want.has(w)));
  return wordsOf(same(transcript)).some((w) => known.has(w));
}

/**
 * Whether to ask Azure about the recording: only when the transcript isn't
 * the word, holds no other word this drill taught (`taught`; null when that
 * isn't known, and then nothing is checked), is as short as a mishearing
 * would be, and the word is one recognition gets wrong. A "clear" word is
 * left to the transcript: Azure is lenient on phrases ("du lait" passed as
 * "de l'eau" at 80). Two words of the learner's own language ("Don't know")
 * are what they said; one alone ("Deal" for "deux", "Cat" for "quatre") is
 * the usual mishearing.
 */
export function worthChecking({ transcript, asked, taught, locale, nativeLocale = "" }) {
  if (!taught || hearability(asked, locale) === "clear" || heardAsked(transcript, asked, locale)) return false;
  const said = bare(transcript);
  if (!said || anotherTaught(transcript, asked, taught, locale)) return false;
  if (unspaced(locale)) return letters(said).length <= 4;
  const n = wordsOf(same(transcript)).length;
  return n === 1 || (n === 2 && !ownLanguageLine(transcript, locale, nativeLocale));
}

/** The least score at which the recording counts as the word. In the test
 *  (47 synthetic clips, 2026-12-22: un, eau, deux, è, sì) every right word by
 *  a native voice scored 78 or more with no error, "euh" scored 0 for each
 *  French one, and every wrong word said alone 50 or less, always with an
 *  error. */
export const ACCEPT_SCORE = 60;

/** Whether Azure's assessment (azurePronunciationResult) says the recording
 *  is the word it was given: every word of it heard, without an error, and
 *  nothing else said ("don't know" is not "no"). */
export function matchesAsked(azure) {
  const words = azure?.words ?? [];
  return words.length > 0 && words.every((w) => (w.error ?? "None") === "None" && Number.isFinite(w.score) && w.score >= ACCEPT_SCORE);
}

export const HEARING_OPEN = "[HEARING CHECK]";
export const HEARING_CLOSE = "[END OF HEARING CHECK]";

/** How the narrator reacts, by how likely the word is to be heard right
 *  (`hearability`) and what is known: "miss" (Azure compared the recording
 *  with the word and it didn't match) or "unknown" (no comparison made). */
const GUIDE = {
  adult: {
    hard: {
      miss: "It may still have been right, so don't call it wrong or right. Say the word once more and offer one more go, this time inside a tiny phrase with a word that is easy to hear, telling them what the phrase means. If they have already had two goes at this word, move on instead and come back to it later.",
      unknown: "Take it that they said it: say the word once more yourself and move on.",
    },
    fair: {
      miss: "Say that it didn't come through as the word, not that they said it badly. Say the word once more and offer one more go. If they have already had two goes at it, move on and come back to it later.",
      unknown: "If the transcript could be a mishearing of the word, take it that they said it and move on. If not, say it didn't come through, say the word once more and offer one more go.",
    },
    clear: "If the transcript is plainly something else, say kindly which word or phrase you were after, say it once more and offer one more go. If only a small part differs, take it as said and move on.",
  },
  kids: "Cheer the try, say the word once more yourself, happily, and move on. Never say it was wrong or that it didn't come through, and never ask for it again.",
};
const HOW_SURE = {
  hard: "It is so short that speech recognition often gets it wrong even for a native speaker: the transcript says almost nothing about whether they said it.",
  fair: "It is a short word, which speech recognition sometimes gets wrong: the transcript is a hint, not proof.",
  clear: "It is long enough that speech recognition usually gets it right: the transcript can mostly be trusted.",
};

/** The turn's hearing block, or "": the transcript isn't the word the
 *  narrator asked for, and this is how sure anyone can be. */
export function hearingBlock({ asked, locale, measured = "unknown", mode = "adult" }) {
  const word = readAsk(asked);
  if (!word) return "";
  const sure = hearability(word, locale);
  const guide = mode === "kids" ? GUIDE.kids : sure === "clear" ? GUIDE.adult.clear : GUIDE.adult[sure][measured === "miss" ? "miss" : "unknown"];
  return [
    HEARING_OPEN,
    `You asked for "${word}" and the transcript isn't written the same. ${HOW_SURE[sure]}${measured === "miss" ? " The app also compared the recording with the word, and it didn't clearly match." : ""}`,
    HEARING_CLOSE,
    `First, if it is only another spelling of your word, they said it: go on. If their words are a question, a request or "I don't know", answer that instead. If they are another word from this drill, say kindly which one it was${mode === "kids" ? " and move on" : " and ask for yours again"}. Otherwise: ${guide} Never quote the misheard words back.`,
  ].join("\n");
}

/** An ASK line's word as it may be used: one short phrase of letters, or
 *  null. It goes to Azure and back into a prompt, so nothing else passes. */
export function readAsk(raw) {
  const t = String(raw ?? "").normalize("NFC").replace(/<[^>]*>/g, "").replace(/[*_`"“”«»„「」]/g, "").replace(/’/g, "'").trim().replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, "");
  return t.length <= 40 && /\p{L}/u.test(t) && /^[\p{L}\p{M}\p{Zs},，、،'-]+$/u.test(t) && wordsOf(t).length <= 6 ? t : null;
}
