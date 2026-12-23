import type { Roman } from "../../shared/roman.ts";

/* The sound guide's contents (ld-o7tv, docs/VOICE.md §Sound guide): for each
 * language with a Roman spelling (web/shared/roman.ts), the letters and marks
 * that spelling uses, how each sound is made, and a word to hear it in; then
 * pairs of words one sound apart, for the ear trainer. Written by hand and
 * fixed: only the clips are made, when played. A sound is always heard in a
 * word, never as a bare letter: a voice given one says the letter's name. */

export interface Sound {
  /** As the Roman spelling writes it. */
  roman: string;
  /** The letter in the language's own script. */
  native: string;
  how: string;
  word: Word;
}
export interface Word {
  text: string;
  roman: string;
  meaning: string;
}
export interface SoundSet {
  /** Something that holds for the whole list (a dialect's difference). */
  note?: string;
  groups: { title: string; note?: string; sounds: Sound[] }[];
  pairs: { about: string; words: [Word, Word] }[];
}

const s = (roman: string, native: string, how: string, text: string, spelled: string, meaning: string): Sound => ({ roman, native, how, word: { text, roman: spelled, meaning } });
const w = (text: string, roman: string, meaning: string): Word => ({ text, roman, meaning });

export const ROMAN_SOUNDS: Record<Roman["lang"], SoundSet> = {
  ar: {
    note: "These are the standard sounds. Dialects change a few: in Cairo ج is a hard g, and in Egypt and much of the Levant ق is often just a catch in the throat (ʾ).",
    groups: [
      {
        title: "Sounds from the throat",
        sounds: [
          s("ʿ", "ع", "Say “ah” and squeeze low in your throat, keeping your voice on.", "عين", "ʿayn", "eye"),
          s("ʾ", "ء", "The catch in the middle of “uh-oh”.", "سؤال", "suʾāl", "question"),
          s("ḥ", "ح", "A strong, whispery h, as if fogging up a mirror.", "مرحبا", "marḥaban", "hello"),
          s("h", "ه", "A plain English h, light and soft.", "هنا", "hunā", "here"),
          s("kh", "خ", "The scrape at the end of Scottish “loch”.", "خبز", "khubz", "bread"),
          s("gh", "غ", "The same place as kh with your voice on: a soft gargle, close to a French r.", "غرفة", "ghurfa", "room"),
          s("q", "ق", "A k made as far back as you can.", "قلب", "qalb", "heart"),
        ],
      },
      {
        title: "Heavy letters (a dot below)",
        note: "Say the plain letter with the back of your tongue raised. The vowels beside it turn darker too, and that is what you hear most.",
        sounds: [
          s("ṣ", "ص", "A heavy s.", "صباح", "ṣabāḥ", "morning"),
          s("ḍ", "ض", "A heavy d.", "ضوء", "ḍawʾ", "light"),
          s("ṭ", "ط", "A heavy t, with no puff of air.", "طعام", "ṭaʿām", "food"),
          s("ẓ", "ظ", "A heavy version of the th in “this”; many people say a heavy z.", "ظهر", "ẓuhr", "noon"),
        ],
      },
      {
        title: "Long and doubled",
        note: "Length changes the word, so hold these for about twice as long.",
        sounds: [
          s("ā", "ا", "A long “aa”.", "باب", "bāb", "door"),
          s("ī", "ي", "A long “ee”.", "كبير", "kabīr", "big"),
          s("ū", "و", "A long “oo”.", "سوق", "sūq", "market"),
          s("kk", "ّ", "A doubled consonant: hold it, then let go. The script shows it with a small mark, if at all.", "سُكَّر", "sukkar", "sugar"),
        ],
      },
      {
        title: "Two letters, one sound",
        sounds: [
          s("sh", "ش", "As in “ship”.", "شمس", "shams", "sun"),
          s("th", "ث", "As in “three”.", "ثلاثة", "thalātha", "three"),
          s("dh", "ذ", "The th of “this”.", "هذا", "hādhā", "this"),
          s("r", "ر", "Tapped or rolled with the tip of the tongue.", "رجل", "rajul", "man"),
        ],
      },
    ],
    pairs: [
      { about: "q and k", words: [w("قلب", "qalb", "heart"), w("كلب", "kalb", "dog")] },
      { about: "ṭ and t", words: [w("طين", "ṭīn", "clay"), w("تين", "tīn", "figs")] },
      { about: "ṣ and s", words: [w("صيف", "ṣayf", "summer"), w("سيف", "sayf", "sword")] },
      { about: "ʿ and ʾ", words: [w("عَمَل", "ʿamal", "work"), w("أَمَل", "ʾamal", "hope")] },
      { about: "a and ā", words: [w("جَمَل", "jamal", "camel"), w("جَمال", "jamāl", "beauty")] },
    ],
  },
  hi: {
    groups: [
      {
        title: "Long vowels (a line above)",
        note: "Hold them about twice as long as the short ones.",
        sounds: [
          s("a", "अ", "Short, like the u in “but”.", "अब", "ab", "now"),
          s("ā", "आ", "A long “aa”, as in “father”.", "आम", "ām", "mango"),
          s("ī", "ई", "A long “ee”.", "पानी", "pānī", "water"),
          s("ū", "ऊ", "A long “oo”.", "दूध", "dūdh", "milk"),
        ],
      },
      {
        title: "Curled-tongue sounds (a dot below)",
        note: "Curl the tip of your tongue back to touch the roof of your mouth. Plain t and d are the opposite: the tongue touches the teeth.",
        sounds: [
          s("ṭ", "ट", "A t with the tongue curled back.", "टमाटर", "ṭamāṭar", "tomato"),
          s("t", "त", "A soft t, tongue on the teeth.", "तीन", "tīn", "three"),
          s("ḍ", "ड", "A d with the tongue curled back.", "डर", "ḍar", "fear"),
          s("d", "द", "A soft d, tongue on the teeth.", "दिन", "din", "day"),
          s("ṛ", "ड़", "Curl the tongue back, then flap it forward once.", "बड़ा", "baṛā", "big"),
          s("ṇ", "ण", "An n with the tongue curled back.", "गणित", "gaṇit", "maths"),
        ],
      },
      {
        title: "Breathy sounds (an h after)",
        note: "The h is a puff of air on the same consonant, not a sound of its own. So th is never the th of “think”, and ph is not f.",
        sounds: [
          s("kh", "ख", "k with a puff of air.", "खाना", "khānā", "food"),
          s("gh", "घ", "g with a breath in it.", "घर", "ghar", "home"),
          s("chh", "छ", "ch with a puff of air.", "छह", "chhah", "six"),
          s("th", "थ", "The soft t with a puff of air.", "थोड़ा", "thoṛā", "a little"),
          s("ṭh", "ठ", "The curled t with a puff of air.", "ठंडा", "ṭhaṇḍā", "cold"),
          s("ph", "फ", "p with a puff of air.", "फल", "phal", "fruit"),
          s("bh", "भ", "b with a breath in it.", "भाई", "bhāī", "brother"),
        ],
      },
      {
        title: "Other marks",
        sounds: [
          s("ā̃", "ँ", "A wavy line: let the vowel come through your nose.", "हाँ", "hā̃", "yes"),
          s("ś", "श", "The sh of “ship”.", "शहर", "śahar", "city"),
          s("ṣ", "ष", "Also sh; most people say it just like ś.", "भाषा", "bhāṣā", "language"),
          s("ch", "च", "As in “chair”, with no puff of air.", "चाय", "chāy", "tea"),
        ],
      },
    ],
    pairs: [
      { about: "d and ḍ", words: [w("दाल", "dāl", "lentils"), w("डाल", "ḍāl", "branch")] },
      { about: "p and ph", words: [w("पल", "pal", "moment"), w("फल", "phal", "fruit")] },
      { about: "t and ṭh", words: [w("सात", "sāt", "seven"), w("साठ", "sāṭh", "sixty")] },
      { about: "a and ā", words: [w("कम", "kam", "less"), w("काम", "kām", "work")] },
    ],
  },
  ja: {
    groups: [
      {
        title: "Length",
        note: "Japanese keeps an even beat, and a long sound gets two of them. Length changes the word.",
        sounds: [
          s("ō", "おう", "A long “oh”, two beats.", "とうきょう", "tōkyō", "Tokyo"),
          s("ū", "うう", "A long “oo”, two beats.", "くうき", "kūki", "air"),
          s("ā", "ああ", "A long “ah”, two beats.", "おかあさん", "okāsan", "mother"),
          s("tt", "っ", "A doubled consonant: stop for one beat, then say it.", "きって", "kitte", "postage stamp"),
        ],
      },
      {
        title: "Sounds unlike English",
        sounds: [
          s("r", "ら", "One light tap, like the tt in American “butter”: between r, l and d.", "らいねん", "rainen", "next year"),
          s("f", "ふ", "Blow gently between your lips; the teeth don't touch.", "ふゆ", "fuyu", "winter"),
          s("ts", "つ", "As in “cats”, but it can start a word.", "つき", "tsuki", "moon"),
          s("n", "ん", "A beat of its own, hummed.", "ほん", "hon", "book"),
          s("n'", "ん", "The mark keeps n apart from the vowel after it.", "きんえん", "kin'en", "no smoking"),
          s("u", "う", "Said with relaxed lips, not rounded.", "うみ", "umi", "sea"),
          s("su", "す", "At the end of a word the u almost disappears: “dess”.", "そうです", "sō desu", "that's right"),
          s("ryo", "りょ", "The tap and y together, one beat: never “ree-yo”.", "りょこう", "ryokō", "travel"),
        ],
      },
    ],
    pairs: [
      { about: "a and ā", words: [w("おばさん", "obasan", "aunt"), w("おばあさん", "obāsan", "grandmother")] },
      { about: "u and ū", words: [w("ゆき", "yuki", "snow"), w("ゆうき", "yūki", "courage")] },
      { about: "o and ō", words: [w("ここ", "koko", "here"), w("こうこう", "kōkō", "high school")] },
      { about: "t and tt", words: [w("きて", "kite", "come"), w("きって", "kitte", "postage stamp")] },
    ],
  },
  ko: {
    note: "This spelling uses no marks, but some of its letter pairs aren't what they look like in English.",
    groups: [
      {
        title: "Vowels",
        sounds: [
          s("eo", "어", "One sound: an open “uh”, near the u in “sun”.", "어머니", "eomeoni", "mother"),
          s("eu", "으", "One sound: say “oo” with your lips spread flat.", "음악", "eumak", "music"),
          s("ae", "애", "As in “bed”.", "개", "gae", "dog"),
          s("oe", "외", "Like “weh”.", "외국", "oeguk", "foreign country"),
          s("ui", "의", "The flat eu gliding quickly into “ee”.", "의사", "uisa", "doctor"),
        ],
      },
      {
        title: "Three kinds of consonant",
        note: "Korean has three where English has two: plain, breathy and tight.",
        sounds: [
          s("b", "ㅂ", "Plain: soft, between b and p. g, d and j work the same way.", "불", "bul", "fire"),
          s("p", "ㅍ", "Breathy: a strong puff of air. Also k, t and ch.", "풀", "pul", "grass"),
          s("pp", "ㅃ", "Tight: tense your throat, no air at all. Also kk, tt, jj and ss.", "뿔", "ppul", "horn"),
        ],
      },
      {
        title: "Ends and in-betweens",
        sounds: [
          s("r", "ㄹ", "Between vowels, a light tap like the tt in American “butter”.", "사람", "saram", "person"),
          s("l", "ㄹ", "The same letter at the end of a syllable is an l.", "물", "mul", "water"),
          s("ng", "ㅇ", "As in “sing”.", "방", "bang", "room"),
          s("-p", "ㅂ", "At the end of a word, close your lips and stop: no puff.", "밥", "bap", "rice, a meal"),
        ],
      },
    ],
    pairs: [
      { about: "b and p", words: [w("불", "bul", "fire"), w("풀", "pul", "grass")] },
      { about: "b and pp", words: [w("불", "bul", "fire"), w("뿔", "ppul", "horn")] },
      { about: "d and t", words: [w("달", "dal", "moon"), w("탈", "tal", "mask")] },
      { about: "d and tt", words: [w("달", "dal", "moon"), w("딸", "ttal", "daughter")] },
    ],
  },
  ru: {
    groups: [
      {
        title: "Stress (a mark over the vowel)",
        note: "One syllable is much stronger than the rest, and Russian writing doesn't show which.",
        sounds: [
          s("ó", "о", "A stressed o is a full “o”. An unstressed one weakens towards “a”, so this sounds like “malakó”.", "молоко", "molokó", "milk"),
          s("e", "е", "An unstressed e, as here, weakens towards “i”.", "сестра", "sestrá", "sister"),
        ],
      },
      {
        title: "Soft and hard",
        sounds: [
          s("'", "ь", "Not a sound itself: it softens the consonant before it, as if a tiny y followed.", "день", "den'", "day"),
          s("y", "ы", "Between vowels of “bit” and “boot”: say “ee” with the tongue pulled back.", "сыр", "syr", "cheese"),
        ],
      },
      {
        title: "Consonants",
        sounds: [
          s("kh", "х", "The scrape at the end of Scottish “loch”, softer.", "хлеб", "khleb", "bread"),
          s("zh", "ж", "The s in “measure”.", "журнал", "zhurnál", "magazine"),
          s("sh", "ш", "A dark sh, tongue low.", "школа", "shkóla", "school"),
          s("shch", "щ", "A long, bright sh: one sound, not sh plus ch.", "борщ", "borshch", "beetroot soup"),
          s("ts", "ц", "As in “cats”.", "цена", "tsená", "price"),
          s("r", "р", "Rolled with the tip of the tongue.", "рыба", "rýba", "fish"),
          s("ya", "я", "y and a vowel in one letter; also yu, yo, ye.", "яблоко", "yábloko", "apple"),
        ],
      },
    ],
    pairs: [
      { about: "a hard and a soft t", words: [w("брат", "brat", "brother"), w("брать", "brat'", "to take")] },
      { about: "a hard and a soft l", words: [w("угол", "úgol", "corner"), w("уголь", "úgol'", "coal")] },
      { about: "y and i", words: [w("был", "byl", "was"), w("бил", "bil", "was hitting")] },
    ],
  },
  el: {
    groups: [
      {
        title: "Stress (a mark over the vowel)",
        note: "Greek writes it too: the strong syllable is the one with the mark.",
        sounds: [s("é", "έ", "Say the marked syllable louder; moving it can change the word.", "καλημέρα", "kaliméra", "good morning")],
      },
      {
        title: "Sounds with two letters here",
        sounds: [
          s("dh", "δ", "The th of “this”.", "δέκα", "dhéka", "ten"),
          s("th", "θ", "The th of “think”.", "θάλασσα", "thálassa", "sea"),
          s("gh", "γ", "A soft gargle, g without closing the throat.", "γάλα", "ghála", "milk"),
          s("y", "γ", "The same letter before an e or i sound is a y.", "γη", "yi", "earth"),
          s("kh", "χ", "The scrape of Scottish “loch”; before e and i, a hissed h.", "χαρά", "khará", "joy"),
        ],
      },
      {
        title: "Others",
        sounds: [
          s("ps", "ψ", "p and s together, even at the start of a word.", "ψωμί", "psomí", "bread"),
          s("r", "ρ", "Tapped with the tip of the tongue.", "νερό", "neró", "water"),
          s("i", "η, υ, ει, οι", "“ee”: Greek has several ways to write this one sound.", "σπίτι", "spíti", "house"),
        ],
      },
    ],
    pairs: [
      { about: "dh and th", words: [w("δέμα", "dhéma", "parcel"), w("θέμα", "théma", "topic")] },
      { about: "with and without kh", words: [w("χώρα", "khóra", "country"), w("ώρα", "óra", "hour")] },
      { about: "where the stress falls", words: [w("νόμος", "nómos", "law"), w("νομός", "nomós", "county")] },
    ],
  },
};

/** The guide's sounds that `roman` uses, longest spelling first claimed (ṭh
 *  before ṭ), in the guide's order. Plain letters English readers know
 *  already (h, t, d…) are left out unless spelled with more than one. */
export function soundsIn(lang: Roman["lang"], roman: string): Sound[] {
  const all = ROMAN_SOUNDS[lang].groups.flatMap((g) => g.sounds).filter((x) => /[^a-z]/.test(x.roman) || x.roman.length > 1);
  // Russian and Greek mark only the stress so: one entry explains it, on
  // whichever vowel it stands, and the letters are looked for without it.
  const stress = lang === "ru" || lang === "el";
  const bare = (t: string) => (stress ? t.normalize("NFD").replace(/\u0301/g, "") : t).normalize("NFC").toLowerCase();
  const stressed = (t: string) => stress && t.normalize("NFD").includes("\u0301");
  let rest = bare(roman);
  const found = new Set<Sound>();
  for (const x of [...all].sort((a, b) => b.roman.length - a.roman.length)) {
    if (stressed(x.roman)) {
      if (stressed(roman)) found.add(x);
      continue;
    }
    const key = bare(x.roman);
    if (key.startsWith("-") || !rest.includes(key)) continue;
    found.add(x);
    rest = rest.split(key).join(" ");
  }
  return all.filter((x) => found.has(x));
}
