// Roman spelling and the sound guide (ld-o7tv; docs/VOICE.md §Roman
// spelling): web/shared/roman.ts, the GLOSS line in voice.mjs, hints.ts
// settleRoman, where a spelling is drawn (web/src/script/roman.ts) and the
// guide's own contents (roman-sounds.ts).
//   node --test scripts/tests/roman.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanRoman, dirOf, romanFor, romanMode, romanRule, splitTail } from "../../web/shared/roman.ts";
import { ROMAN_SOUNDS, soundsIn } from "../../web/src/script/roman-sounds.ts";
import { romanLayout } from "../../web/src/script/roman.ts";
import { settleRoman } from "../../web/server/hints.ts";
import { parseGlosses, replayReading, voiceAdapter, voiceTurnPrompt } from "../voice.mjs";

test("which languages get one, and the default shows it on phrases only", () => {
  for (const l of ["ar-SA", "ar-EG", "hi-IN", "ja-JP", "ko-KR", "ru-RU", "el-GR"]) assert.ok(romanFor(l), l);
  for (const l of ["zh-CN", "zh-TW", "zh-HK", "fr-FR", "en-US", "", null]) assert.equal(romanFor(l), null, String(l));
  assert.equal(romanMode(null, "ar-SA"), "phrases");
  assert.equal(romanMode("everywhere", "ar-SA"), "everywhere");
  assert.equal(romanMode("pinyin", "hi-IN"), "phrases", "another script's choice is no choice");
  assert.equal(romanMode("everywhere", "zh-CN"), "off");
  assert.equal(dirOf("ar-SA"), "rtl");
  assert.equal(dirOf("hi-IN"), undefined);
  assert.deepEqual(splitTail("مرحبا.", "ar-SA"), ["مرحبا", "."]);
  assert.deepEqual(splitTail("كيف؟", "ar-SA"), ["كيف؟", ""]);
  assert.deepEqual(splitTail("पानी.", "hi-IN"), ["पानी.", ""]);
});

test("only those languages' prompts carry the rule", () => {
  for (const mode of ["adult", "kids"]) {
    assert.equal(romanRule("fr-FR"), "");
    assert.equal(voiceAdapter(mode, { roman: romanRule("zh-CN") }), voiceAdapter(mode));
    assert.ok(voiceAdapter(mode, { roman: romanRule("ar-SA") }).includes("ṣabāḥ al-khayr"));
  }
});

test("cleanRoman: Latin spelling of a term in the script, tidied; anything else is none", () => {
  assert.equal(cleanRoman("مرحبا", "marḥaban", "ar-SA"), "marḥaban");
  assert.equal(cleanRoman("عمل", "‘amal", "ar-SA"), "ʿamal");
  assert.equal(cleanRoman("كيف حالك؟", "Kayfa ḥāluk?", "ar-SA"), "Kayfa ḥāluk");
  assert.equal(cleanRoman("हाँ", "hā̃", "hi-IN"), "hā̃".normalize("NFC"));
  assert.equal(cleanRoman("きんえん", "kin’en", "ja-JP"), "kin'en");
  assert.equal(cleanRoman("попробовать", "popróbovatʹ", "ru-RU"), "popróbovat'");
  assert.equal(cleanRoman("水", "mizu", "ja-JP"), "mizu");
  for (const [term, raw, loc] of [["مرحبا", "مرحبا", "ar-SA"], ["hello", "hello", "ar-SA"], ["مرحبا", "", "ar-SA"], ["مرحبا", undefined, "ar-SA"], ["مرحبا", "x | y = z", "ar-SA"], ["не", "a".repeat(80), "ru-RU"], ["Здравствуйте", "z", "ru-RU"], ["oui", "wi", "fr-FR"]]) {
    assert.equal(cleanRoman(term, raw, loc), null, `${term} / ${raw}`);
  }
});

test("a GLOSS line's spelling is read off the term, kept with it, and replayed", () => {
  const line = "GLOSS: صباح الخير [ṣabāḥ al-khayr] = good morning | قهوة = coffee | शुक्रिया [shukriyā = thanks";
  const got = parseGlosses(line, { roman: true });
  assert.deepEqual(got[0], { term: "صباح الخير", meaning: "good morning", reading: "ṣabāḥ al-khayr" });
  assert.deepEqual(got[1], { term: "قهوة", meaning: "coffee" });
  assert.equal(parseGlosses(line)[0].term, "صباح الخير [ṣabāḥ al-khayr]", "only where asked");
  assert.deepEqual(settleRoman([{ term: "قهوة", meaning: "coffee", reading: "قهوة" }], "ar-SA"), [{ term: "قهوة", meaning: "coffee" }]);
  for (const ok of ["ṣabāḥ al-khayr", "kin'en", "popróbovat' éto", "brat'"]) assert.equal(replayReading(ok), ok);
  for (const bad of ["a] = b", "a | b", "a\nb", "-", "a--b"]) assert.equal(replayReading(bad), "");
  const prompt = voiceTurnPrompt([{ role: "master", lines: [{ speaker: "narrator", gender: "female", text: "x" }], glosses: [got[0]] }], "hi");
  assert.ok(prompt.includes("صباح الخير [ṣabāḥ al-khayr] = good morning"));
});

test("Everywhere: a spelling for each word over it; whole under the line where they can't be matched", () => {
  const g = (term, reading, meaning = "m") => ({ term, meaning, reading });
  const cut = (text, r) => r.spans.map((s) => [text.slice(s.start, s.end), s.reading]);
  const ar = "كيف حالك اليوم يا سام؟";
  assert.deepEqual(cut(ar, romanLayout(ar, [g("كيف حالك اليوم يا سام؟", "kayfa ḥāluk al-yawm yā Sām")], "ar-SA")), [["كيف", "kayfa"], ["حالك", "ḥāluk"], ["اليوم", "al-yawm"], ["يا", "yā"], ["سام", "Sām"]]);
  const short = romanLayout(ar, [g("كيف حالك اليوم يا سام؟", "kayfa ḥāluk")], "ar-SA");
  assert.deepEqual(short, { spans: [], lines: ["kayfa ḥāluk"] });
  const ja = "試食してもいいですか？";
  assert.deepEqual(romanLayout(ja, [g(ja, "shishoku shite mo ii desu ka"), g("試食", "shishoku")], "ja-JP"), { spans: [], lines: ["shishoku shite mo ii desu ka"] });
  assert.deepEqual(cut("水", romanLayout("水", [g("水", "mizu")], "ja-JP")), [["水", "mizu"]]);
  assert.deepEqual(romanLayout("un café", [g("un café", "x y")], "fr-FR"), { spans: [], lines: [] });
});

test("the sound guide: every entry is in its script, spelled as the app spells, with a word to hear", () => {
  for (const [lang, set] of Object.entries(ROMAN_SOUNDS)) {
    const r = romanFor(lang);
    const words = [...set.groups.flatMap((x) => x.sounds.map((s) => s.word)), ...set.pairs.flatMap((p) => p.words)];
    for (const x of words) {
      assert.equal(cleanRoman(x.text, x.roman, lang), x.roman.normalize("NFC"), `${lang} ${x.text}`);
      assert.ok(x.meaning && r.script.test(x.text));
    }
    for (const s of set.groups.flatMap((x) => x.sounds)) {
      const flat = (t) => (["ru", "el"].includes(lang) ? t.normalize("NFD").replace(/\u0301/g, "") : t).normalize("NFC").replace(/^-/, "");
      assert.ok(flat(s.word.roman).includes(flat(s.roman)), `${lang}: ${s.roman} is in ${s.word.roman}`);
      assert.ok(s.how);
    }
    for (const p of set.pairs) assert.notEqual(p.words[0].roman, p.words[1].roman, p.about);
    assert.ok(set.pairs.length >= 3);
  }
  assert.deepEqual(soundsIn("ar", "marḥaban").map((s) => s.roman), ["ḥ"]);
  assert.deepEqual(soundsIn("hi", "ṭhaṇḍā").map((s) => s.roman), ["ā", "ḍ", "ṇ", "ṭh"], "ṭh is not also ṭ");
  assert.deepEqual(soundsIn("ko", "bap"), []);
  assert.deepEqual(soundsIn("ru", "yábloko").map((s) => s.roman), ["ó", "ya"]);
  assert.deepEqual(soundsIn("el", "dhéka").map((s) => s.roman), ["é", "dh"]);
});
