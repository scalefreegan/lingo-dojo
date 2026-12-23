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
  /** When a looked-up word has this sound, where its spelling alone can't
   *  say (soundsIn): `find` in the Roman spelling, `term` in the word. */
  when?: { find?: RegExp; term?: RegExp };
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

const s = (roman: string, native: string, how: string, text: string, spelled: string, meaning: string, when?: Sound["when"]): Sound => ({ roman, native, how, word: { text, roman: spelled, meaning }, ...(when ? { when } : {}) });
/** By the word alone: its script says which sound it is, its spelling not. */
const inTerm = (term: RegExp) => ({ find: /./, term });
const w = (text: string, roman: string, meaning: string): Word => ({ text, roman, meaning });

export const ROMAN_SOUNDS: Record<Roman["lang"], SoundSet> = {
  ar: {
    note: "These are the standard sounds. Dialects change a few: in Cairo ج is a hard g, and in Egypt and much of the Levant ق is often just a catch in the throat (ʾ). Often too ث is a t or s, ذ a d or z and ظ a heavy z, and ay and aw become a long ē and ō (bēt for bayt, house).",
    groups: [
      {
        title: "Sounds from the throat",
        sounds: [
          s("ʿ", "ع", "Say “ah” and squeeze low in your throat, keeping your voice on.", "عين", "ʿayn", "eye"),
          s("ʾ", "ء", "The catch in the middle of “uh-oh”. Not written at the start of a word.", "سؤال", "suʾāl", "question"),
          s("ḥ", "ح", "A strong, whispery h, as if fogging up a mirror.", "مرحبا", "marḥaban", "hello"),
          s("h", "ه", "A plain English h, light and soft.", "هنا", "hunā", "here"),
          s("kh", "خ", "The scrape at the end of Scottish “loch”.", "خبز", "khubz", "bread", { term: /خ/ }),
          s("gh", "غ", "The same place as kh with your voice on: a soft gargle, close to a French r.", "غرفة", "ghurfa", "room", { term: /غ/ }),
          s("q", "ق", "A k made as far back as you can.", "قلب", "qalb", "heart", { find: /q/ }),
        ],
      },
      {
        title: "Heavy letters (a dot below)",
        note: "Say the plain letter with the back of your tongue raised. The vowels beside it turn darker too, and that is what you hear most.",
        sounds: [
          s("ṣ", "ص", "A heavy s.", "صباح", "ṣabāḥ", "morning"),
          s("ḍ", "ض", "A heavy d.", "ضوء", "ḍawʾ", "light"),
          s("ṭ", "ط", "A heavy t, with no puff of air.", "طعام", "ṭaʿām", "food"),
          s("ẓ", "ظ", "A heavy version of the th in “this”; many people say a heavy z.", "نظيف", "naẓīf", "clean"),
        ],
      },
      {
        title: "Long and doubled",
        note: "Length changes the word, so hold these for about twice as long.",
        sounds: [
          s("ā", "ا", "A long “aa”.", "باب", "bāb", "door"),
          s("ī", "ي", "A long “ee”.", "كبير", "kabīr", "big"),
          s("ū", "و", "A long “oo”.", "سوق", "sūq", "market"),
          s("kk", "ّ", "A doubled consonant: hold it, then let go. The script shows it with a small mark, if at all.", "سُكَّر", "sukkar", "sugar", { find: /(sh|th|dh|kh|gh|[bdfghjklmnqrstwyzḥṣḍṭẓʿʾ])-?\1/ }),
        ],
      },
      {
        title: "Two letters, one sound",
        sounds: [
          s("sh", "ش", "As in “ship”.", "شمس", "shams", "sun", { term: /ش/ }),
          s("th", "ث", "As in “three”.", "ثلاثة", "thalātha", "three", { term: /ث/ }),
          s("dh", "ذ", "The th of “this”.", "هذا", "hādhā", "this", { term: /ذ/ }),
          s("r", "ر", "Tapped or rolled with the tip of the tongue.", "رَجُل", "rajul", "man"),
        ],
      },
    ],
    pairs: [
      { about: "q and k", words: [w("قلب", "qalb", "heart"), w("كلب", "kalb", "dog")] },
      { about: "ṭ and t", words: [w("طين", "ṭīn", "clay"), w("تين", "tīn", "figs")] },
      { about: "ṣ and s", words: [w("صيف", "ṣayf", "summer"), w("سيف", "sayf", "sword")] },
      { about: "with and without ʿ", words: [w("عَمَل", "ʿamal", "work"), w("أَمَل", "amal", "hope")] },
      { about: "a and ā", words: [w("جَمَل", "jamal", "camel"), w("جَمال", "jamāl", "beauty")] },
    ],
  },
  hi: {
    groups: [
      {
        title: "Vowels",
        note: "A line above means long: hold it about twice as long as the short one.",
        sounds: [
          s("a", "अ", "Short, like the u in “but”.", "अब", "ab", "now"),
          s("ā", "आ", "A long “aa”, as in “father”.", "आम", "ām", "mango"),
          s("ī", "ई", "A long “ee”.", "पानी", "pānī", "water"),
          s("ū", "ऊ", "A long “oo”.", "दूध", "dūdh", "milk"),
          s("ai", "ऐ", "The vowel of “bed”, held longer: not the one in “high”.", "है", "hai", "is"),
          s("au", "औ", "Like the “aw” in “law”.", "और", "aur", "and"),
        ],
      },
      {
        title: "Curled-tongue sounds (a dot below)",
        note: "Curl the tip of your tongue back to touch the roof of your mouth. Plain t and d are the opposite: the tongue touches the teeth.",
        sounds: [
          s("ṭ", "ट", "A t with the tongue curled back.", "टमाटर", "ṭamāṭar", "tomato"),
          s("t", "त", "A soft t, tongue on the teeth.", "तीन", "tīn", "three", { find: /t(?!h)/ }),
          s("ḍ", "ड", "A d with the tongue curled back.", "डर", "ḍar", "fear"),
          s("d", "द", "A soft d, tongue on the teeth.", "दिन", "din", "day", { find: /d(?!h)/ }),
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
          s("chh", "छ", "ch with a puff of air.", "छोटा", "chhoṭā", "small"),
          s("th", "थ", "The soft t with a puff of air.", "थोड़ा", "thoṛā", "a little"),
          s("dh", "ध", "The soft d with a breath in it.", "धन्यवाद", "dhanyavād", "thank you"),
          s("jh", "झ", "j with a breath in it.", "झंडा", "jhaṇḍā", "flag"),
          s("ṭh", "ठ", "The curled t with a puff of air.", "ठंडा", "ṭhaṇḍā", "cold"),
          s("ḍh", "ढ", "The curled d with a breath in it.", "ढाई", "ḍhāī", "two and a half"),
          s("ṛh", "ढ़", "The flapped ṛ with a breath in it.", "पढ़ना", "paṛhnā", "to read"),
          s("ph", "फ", "p with a puff of air.", "फल", "phal", "fruit"),
          s("bh", "भ", "b with a breath in it.", "भाई", "bhāī", "brother"),
        ],
      },
      {
        title: "Other marks",
        sounds: [
          s("ā̃", "ँ", "A wavy line: let the vowel come through your nose.", "हाँ", "hā̃", "yes", { find: /ã|ĩ|ũ|ẽ|õ|\u0303/ }),
          s("ś", "श", "The sh of “ship”.", "शहर", "śahar", "city"),
          s("ṣ", "ष", "Also sh; most people say it just like ś.", "भाषा", "bhāṣā", "language"),
          s("ch", "च", "As in “chair”, with no puff of air.", "चाय", "chāy", "tea"),
        ],
      },
    ],
    pairs: [
      { about: "d and ḍ", words: [w("दाल", "dāl", "lentils"), w("डाल", "ḍāl", "branch")] },
      { about: "p and ph", words: [w("पल", "pal", "moment"), w("फल", "phal", "fruit")] },
      { about: "t and ṭ", words: [w("मोती", "motī", "pearl"), w("मोटी", "moṭī", "fat (of a woman)")] },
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
          s("ē", "ー", "A long “eh”. In borrowed words this bar makes any vowel long.", "ケーキ", "kēki", "cake", { find: /[ēī]/ }),
          s("ei", "えい", "Usually said like a long “eh” too, two beats.", "せんせい", "sensei", "teacher"),
          s("tt", "っ", "A doubled consonant: stop for one beat, then say it.", "きって", "kitte", "postage stamp", { find: /([kstpcgzdbjf])\1|tch/ }),
        ],
      },
      {
        title: "Sounds unlike English",
        sounds: [
          s("r", "ら", "One light tap, like the tt in American “butter”: between r, l and d.", "らいねん", "rainen", "next year", { find: /r(?!y)/ }),
          s("f", "ふ", "Blow gently between your lips; the teeth don't touch.", "ふゆ", "fuyu", "winter", { find: /f/ }),
          s("ts", "つ", "As in “cats”, but it can start a word.", "つき", "tsuki", "moon"),
          s("n", "ん", "A beat of its own, hummed.", "ほん", "hon", "book"),
          s("n'", "ん", "The mark keeps n apart from the vowel after it.", "きんえん", "kin'en", "no smoking"),
          s("u", "う", "Said with relaxed lips, not rounded.", "うみ", "umi", "sea"),
          s("su", "す", "At the end of desu and -masu the u almost disappears: “dess”.", "そうです", "sō desu", "that's right", { find: /(?:de|ma)su(?!\p{L})/u }),
          s("ryo", "りょ", "The tap and y together, one beat: never “ree-yo”.", "りょこう", "ryokō", "travel", { find: /ry/ }),
        ],
      },
    ],
    pairs: [
      { about: "a and ā", words: [w("おばさん", "obasan", "aunt"), w("おばあさん", "obāsan", "grandmother")] },
      { about: "u and ū", words: [w("雪", "yuki", "snow"), w("勇気", "yūki", "courage")] },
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
          s("eo", "어", "One sound: an open “uh”, near the u in “sun”.", "어머니", "eomeoni", "mother", inTerm(/\u1165/)),
          s("eu", "으", "One sound: say “oo” with your lips spread flat.", "음악", "eumak", "music", inTerm(/\u1173/)),
          s("ae", "애", "As in “bed”.", "개", "gae", "dog", inTerm(/\u1162/)),
          s("oe", "외", "Like “weh”.", "외국", "oeguk", "foreign country", inTerm(/\u116C/)),
          s("ui", "의", "The flat eu gliding quickly into “ee”.", "의사", "uisa", "doctor", inTerm(/\u1174/)),
        ],
      },
      {
        title: "Three kinds of consonant",
        note: "Korean has three where English has two: plain, breathy and tight. At the start of a word listen to the pitch too: a plain one starts low, the other two higher. A plain one often tightens after another consonant, which this spelling leaves out: hakgyo (school) sounds like “hakkyo”.",
        sounds: [
          s("b", "ㅂ", "Plain: soft, between b and p. g, d and j work the same way.", "불", "bul", "fire", inTerm(/[\u1100\u1103\u1107\u110C]/)),
          s("p", "ㅍ", "Breathy: a strong puff of air. Also k, t and ch.", "풀", "pul", "grass", inTerm(/[\u110E-\u1111]/)),
          s("pp", "ㅃ", "Tight: tense your throat, no puff of air. Also kk, tt, jj and ss.", "뿔", "ppul", "horn", inTerm(/[\u1101\u1104\u1108\u110A\u110D]/)),
        ],
      },
      {
        title: "Ends and in-betweens",
        sounds: [
          s("r", "ㄹ", "Between vowels, a light tap like the tt in American “butter”.", "사람", "saram", "person", inTerm(/(?<!\u11AF)\u1105|\u11AF\u110B/)),
          s("l", "ㄹ", "The same letter at the end of a syllable is an l.", "물", "mul", "water", inTerm(/\u11AF(?!\u110B)/)),
          s("ng", "ㅇ", "As in “sing”.", "방", "bang", "room", inTerm(/\u11BC/)),
          s("-p", "ㅂ", "At the end of a word, close your lips and stop: no puff. -t and -k stop short the same way.", "밥", "bap", "rice, a meal", inTerm(/[\u11A8\u11A9\u11AE\u11B8\u11BA\u11BB\u11BD-\u11C1](?!\p{L})/u)),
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
          s("'", "ь", "Not a sound itself: it softens the consonant before it, as if a tiny y followed. The rare hard sign ъ is written the same: it only keeps the y after it apart.", "день", "den'", "day", { term: /[ьъ]/i }),
          s("y", "ы", "Between vowels of “bit” and “boot”: say “ee” with the tongue pulled back.", "сыр", "syr", "cheese", { find: /y/, term: /ы/i }),
          s("y", "й", "The same letter here, another sound: the short y that ends “boy”.", "мой", "moy", "my", { find: /y/, term: /й/i }),
        ],
      },
      {
        title: "Consonants",
        sounds: [
          s("kh", "х", "The scrape at the end of Scottish “loch”, softer.", "хорошо", "khoroshó", "good, OK", { term: /х/i }),
          s("zh", "ж", "The s in “measure”.", "журнал", "zhurnál", "magazine", { term: /ж/i }),
          s("sh", "ш", "A dark sh, tongue low.", "школа", "shkóla", "school", { term: /ш/i }),
          s("shch", "щ", "A long, bright sh: one sound, not sh plus ch.", "борщ", "borshch", "beetroot soup", { term: /щ/i }),
          s("ts", "ц", "As in “cats”.", "цена", "tsená", "price", { term: /ц/i }),
          s("r", "р", "Rolled with the tip of the tongue.", "рыба", "rýba", "fish"),
          s("ya", "я", "At the start of a word or after a vowel, y and a vowel in one letter; also yu, yo, ye. After a consonant it softens that consonant instead.", "яблоко", "yábloko", "apple", inTerm(/(?:^|[^\p{L}]|[аеёиоуыэюяьъ])[яюёе]/iu)),
          s("-b", "б", "At the end of a word b, d, g, v, z and zh lose their voice: said p, t, k, f, s and sh.", "хлеб", "khleb", "bread", inTerm(/[бвгджз]ь?(?!\p{L})/iu)),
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
          s("y", "γ", "The same letter before an e or i sound is a y.", "γη", "yi", "earth", { find: /y/ }),
          s("kh", "χ", "The scrape of Scottish “loch”; before e and i, a hissed h.", "χαρά", "khará", "joy"),
          s("u", "ου", "Two letters, one sound: “oo”.", "σούπα", "súpa", "soup", { find: /u/ }),
          s("b", "μπ", "How Greek writes b; often mb inside a word.", "μπίρα", "bíra", "beer", { find: /b/ }),
          s("d", "ντ", "How Greek writes d; often nd inside a word. γκ is g in the same way.", "ντομάτα", "domáta", "tomato", { find: /d(?!h)/ }),
        ],
      },
      {
        title: "Others",
        sounds: [
          s("v", "β", "Looks like a b, but it is a v. αυ and ευ have one too: av, ev, or af, ef.", "βιβλίο", "vivlío", "book", { find: /v/ }),
          s("ks", "ξ", "k and s together, even at the start of a word.", "ξένος", "ksénos", "foreigner"),
          s("ps", "ψ", "p and s together, even at the start of a word.", "ψωμί", "psomí", "bread"),
          s("r", "ρ", "Tapped with the tip of the tongue.", "νερό", "neró", "water"),
          s("i", "ι, η, υ, ει, οι", "“ee”: Greek has several ways to write this one sound.", "τυρί", "tirí", "cheese"),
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

/** The guide's sounds in one word: `term`, spelled `roman`, longest spelling
 *  first claimed (ṭh before ṭ), in the guide's order. A sound the spelling
 *  can't be trusted to show has its own rule (`when`): hanguk (한국) has no
 *  ng. Plain letters English readers know already (h, m, d…) are left out
 *  unless they have one. */
export function soundsIn(lang: Roman["lang"], roman: string, term: string): Sound[] {
  const all = ROMAN_SOUNDS[lang].groups.flatMap((g) => g.sounds).filter((x) => x.when?.find || /[^a-z]/.test(x.roman) || x.roman.length > 1);
  // Russian and Greek mark only the stress so: one entry explains it, on
  // whichever vowel it stands, and the letters are looked for without it.
  const stress = lang === "ru" || lang === "el";
  const bare = (t: string) => (stress ? t.normalize("NFD").replace(/\u0301/g, "") : t).normalize("NFC").toLowerCase();
  const stressed = (t: string) => stress && t.normalize("NFD").includes("\u0301");
  const spelled = bare(roman);
  // A Korean syllable is looked at as its letters.
  const written = term.normalize(lang === "ko" ? "NFD" : "NFC");
  let rest = spelled;
  const found = new Set<Sound>();
  for (const x of [...all].sort((a, b) => b.roman.length - a.roman.length)) {
    if (stressed(x.roman)) {
      if (stressed(roman)) found.add(x);
      continue;
    }
    if (x.when?.term && !x.when.term.test(written)) continue;
    if (x.when?.find) {
      if (x.when.find.test(spelled)) found.add(x);
      continue;
    }
    const key = bare(x.roman);
    if (!rest.includes(key)) continue;
    found.add(x);
    rest = rest.split(key).join(" ");
  }
  return all.filter((x) => found.has(x));
}
