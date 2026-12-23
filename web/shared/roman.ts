/* Roman spelling beside a native script (ld-o7tv, docs/VOICE.md §Roman
 * spelling): which languages get one, how it is written, and what counts as
 * one. The dojo master writes it on the GLOSS line: rules can't, where a
 * script leaves its vowels out (Arabic) or a character has several readings
 * (Japanese). Mandarin is apart: pinyin and zhuyin come from its own reader
 * (web/src/script/zh.ts). Pure; shared by the server, the page and tests. */

/** What the Readings switch offers for these languages. */
export type RomanMode = "off" | "phrases" | "everywhere";
export const ROMAN_MODES: readonly { mode: RomanMode; label: string }[] = [
  { mode: "off", label: "Off" },
  { mode: "phrases", label: "Phrases" },
  { mode: "everywhere", label: "Everywhere" },
];

export interface Roman {
  lang: "ar" | "hi" | "ja" | "ko" | "ru" | "el";
  /** Letters of the language's own script. */
  script: RegExp;
  /** The spelling, told to the dojo master: precise (a sound a letter, with
   *  marks where English has none) and as said aloud. The sound guide
   *  (web/src/script/roman-sounds.ts) explains the same letters. */
  scheme: string;
  example: string;
  /** Written right to left. */
  rtl?: boolean;
  /** Written without spaces: no word-by-word match with its spelling. */
  unspaced?: boolean;
}

const ROMAN: readonly Roman[] = [
  {
    lang: "ar",
    script: /\p{Script=Arabic}/u,
    scheme: "ā ī ū for long vowels; ḥ ṣ ḍ ṭ ẓ with dots; ʿ for ع and ʾ for a hamza inside or at the end of a word, never at its start (never a plain ' for either); kh gh th dh sh q j; a doubled consonant written twice. Write the vowels the script leaves out, and write it as said aloud in the variety you are teaching: ash-shams, not al-shams; no case ending that isn't said",
    example: "صباح الخير [ṣabāḥ al-khayr] = good morning",
    rtl: true,
  },
  {
    lang: "hi",
    script: /\p{Script=Devanagari}/u,
    scheme: "ā ī ū for long vowels; ṭ ḍ ṇ with dots for the curled-tongue sounds, and ṛ ṛh for ड़ ढ़ (paṛhnā); h after a consonant for the breathy ones (kh, ph, ṭh); ch for च and chh for छ; ś for श and ṣ for ष; a tilde on a nasal vowel (hā̃, maĩ); ai for ऐ and au for औ; ri for ऋ (kripayā); gy for ज्ञ; z and f for ज़ and फ़. Leave out an a that isn't said: ghar, not ghara",
    example: "पानी चाहिए [pānī chāhie] = I need water",
  },
  {
    lang: "ja",
    script: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,
    scheme: "Hepburn: ō ū ā for long vowels, ī and ē for the long ones of borrowed words (kōhī, kēki), ii and ei as written; a doubled consonant for っ, but tch before ch (matcha); n' only before a vowel or y (kin'en, but sensei); particles as said (wa, o, e). Put a space between words",
    example: "水をください [mizu o kudasai] = water, please",
    unspaced: true,
  },
  {
    lang: "ko",
    script: /\p{Script=Hangul}/u,
    scheme: "Revised Romanization, with sounds changed as they are said (감사합니다 gamsahamnida) but tightening left out (학교 hakgyo, not hakkyo), eo for ㅓ and eu for ㅡ always (한글 hangeul), no hyphens",
    example: "물 주세요 [mul juseyo] = water, please",
  },
  {
    lang: "ru",
    script: /\p{Script=Cyrillic}/u,
    scheme: "zh kh ts ch sh shch y (for ы and й) ya yu yo; е is ye at the start of a word and after a vowel or a sign, else e; ' for a soft or a hard sign; and an acute accent on the stressed vowel of every word of two or more syllables. Spell the letters written, not the weakened vowels or final consonants: khoroshó, khleb. But write what is said where a letter stands for another or for nothing: v for г in -ого, -его and сегодня (sevódnya), sh in что (shto), no silent letters (zdrávstvuyte)",
    example: "доброе утро [dóbroye útro] = good morning",
  },
  {
    lang: "el",
    script: /\p{Script=Greek}/u,
    scheme: "as said, not as spelled: i for every ι η υ ει οι, e for αι, u for ου, αυ and ευ as af ef before a voiceless consonant (aftó, efkharistó), else av ev, v for β, b d g for μπ ντ γκ (mb nd ng inside a word), ks for ξ, ps for ψ, dh for δ, th for θ, kh for χ, gh for γ (y before an e or i sound); and an acute accent on the stressed vowel of every word of two or more syllables",
    example: "ευχαριστώ πολύ [efkharistó polí] = thank you very much",
  },
];

const langOf = (locale: string | null | undefined) => String(locale ?? "").trim().split(/[-_]/)[0].toLowerCase();

/** The Roman spelling `locale` gets, or null (Latin script, Mandarin). */
export const romanFor = (locale: string | null | undefined): Roman | null => ROMAN.find((r) => r.lang === langOf(locale)) ?? null;

/** Right to left for a script that is written so, else undefined. */
export const dirOf = (locale: string | null | undefined): "rtl" | undefined => (romanFor(locale)?.rtl ? "rtl" : undefined);

/** A target-language piece of a mixed line, and the English full stop or comma
 *  after it, apart: inside a right-to-left piece it would be drawn on the
 *  left, before the words. Whole where the script runs left to right. */
export function splitTail(text: string, locale: string | null | undefined): [string, string] {
  const tail = dirOf(locale) ? (/[.,;:!]+$/.exec(text)?.[0] ?? "") : "";
  return tail.length === text.length ? [text, ""] : [text.slice(0, text.length - tail.length), tail];
}

/** The mode shown: the kept choice (the `ruby` pref, per language), else
 *  Phrases: under a phrase and in its definition, never over the
 *  conversation, so the script itself is still read there. */
export function romanMode(stored: string | null | undefined, locale: string | null | undefined): RomanMode {
  if (!romanFor(locale)) return "off";
  return ROMAN_MODES.find((m) => m.mode === stored)?.mode ?? "phrases";
}

/** The rule a session in one of these languages adds to the prompt, or "". */
export function romanRule(locale: string | null | undefined): string {
  const r = romanFor(locale);
  if (!r) return "";
  return `- In the GLOSS line, every entry, whole sentences too, carries its Roman spelling in square brackets right after the target-language text, for a learner who can't read the script yet: ${r.example}. Spell it precisely: ${r.scheme}. ${r.unspaced ? "" : "Exactly one Roman word for each written word, in the same order. "}Lower case, no punctuation but the marks named here and hyphens, only Roman letters, and a number in digits stays in digits. The app shows it; it is never spoken, so never write Roman spelling in a spoken line.`;
}

/** The longest spelling kept (parseGlosses cuts nothing longer to fit). */
export const ROMAN_CHARS = 300;

/** The form of a kept spelling or reading hint: words of letters, marks,
 *  digits and apostrophes, one space or hyphen between them. The replay and
 *  the phrase bank ask the same (scripts/voice.mjs replayReading), so what is
 *  shown in the scene is what is kept. */
export const isSpelling = (s: string): boolean => s.length <= ROMAN_CHARS && /^[\p{L}\p{M}\p{N}']+(?:[- ][\p{L}\p{M}\p{N}']+)*$/u.test(s) && /\p{L}/u.test(s);

/** An Arabic spelling's plain ' as the letter it stands for, by the word it
 *  is in where the words pair up: ʿ for ع, ʾ for a hamza that isn't the
 *  word's first letter. With both or neither it can't be told: dropped,
 *  rather than shown as a third mark the sound guide doesn't have. */
function arabicMarks(term: string, s: string): string {
  if (!s.includes("'")) return s;
  const written = term.split(/\s+/).filter((x) => /\p{L}/u.test(x));
  const said = s.split(" ");
  const one = (roman: string, native: string) => {
    const ayn = native.includes("ع") && !roman.includes("ʿ");
    const hamza = /\p{L}.*[ءأإآؤئ]/u.test(native) && !roman.includes("ʾ");
    return roman.replace(/'/g, ayn === hamza ? "" : ayn ? "ʿ" : "ʾ");
  };
  return written.length === said.length ? said.map((x, i) => one(x, written[i])).join(" ") : one(s, term);
}

/** A spelling the dojo master wrote for `term`, tidied, or null when it isn't
 *  one: only Latin letters (with marks, ʿ ʾ, hyphens, apostrophes, digits), for a
 *  term in the language's own script, of a believable length. Shown as
 *  written otherwise: nothing here can tell a wrong vowel from a right one. */
export function cleanRoman(term: string, raw: unknown, locale: string | null | undefined): string | null {
  const r = romanFor(locale);
  if (!r || typeof raw !== "string" || !r.script.test(term)) return null;
  const quotes: Record<string, string> = r.lang === "ar" ? { "‘": "ʿ", "’": "ʾ", "ʻ": "ʿ", "ʼ": "ʾ", "`": "ʿ" } : { "‘": "'", "’": "'", "ʼ": "'", "ʹ": "'", "`": "'" };
  // Russian's signs come as primes too, the hard one doubled.
  const signs = r.lang === "ru" ? raw.replace(/(?<=\p{L})["ʺ″′]/gu, "'") : raw;
  let s = signs
    .normalize("NFC")
    .replace(/[‘’ʻʼʹ`]/g, (c) => quotes[c] ?? "'")
    .replace(/[.,;:!?…"“”«»()¿¡/؟،؛।॥·。、？！]+/g, " ")
    .replace(/[‐‑]/g, "-")
    // A dash between words is punctuation; a hyphen inside one is kept.
    .replace(/[–—]|-{2,}|(?<![^\s])-+|-+(?!\S)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (r.lang === "ar") s = arabicMarks(term, s);
  if (!isSpelling(s) || !/^(?:\p{Script=Latin}|\p{M}|\p{N}|[ʿʾ' -])+$/u.test(s) || !/\p{Script=Latin}/u.test(s)) return null;
  const letters = [...term].filter((c) => /\p{L}/u.test(c)).length;
  const own = [...s.normalize("NFD")].filter((c) => /\p{L}/u.test(c)).length;
  return own >= letters * 0.5 && own <= letters * 8 + 4 ? s : null;
}
