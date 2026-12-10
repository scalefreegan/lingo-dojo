/* How big the target language's words are drawn in a scene (the dojo
 * master's and characters' lines, the learner's own; the phrase hints have
 * their own, below):
 * one kept choice per language profile (`text-size`, docs/DATA.md §Kept
 * choices), because the need is the language's: Mandarin characters at the
 * page's 14px hide their strokes, Spanish at that size reads fine. Only the
 * target words scale (and the readings over them, which are sized in em),
 * so the English around them, the speaker labels and the controls keep
 * their size and the page keeps its shape. */

export const TEXT_SIZES = [
  { id: "normal", label: "Normal", scale: 1 },
  { id: "large", label: "Large", scale: 1.3 },
  { id: "larger", label: "Larger", scale: 1.65 },
  { id: "largest", label: "Largest", scale: 2.1 },
] as const;

export type TextSize = (typeof TEXT_SIZES)[number]["id"];

/* The phrase hints have their own size (`hints-size`), starting at Normal:
 * they sit in a side column or the talk dock, and at the dialogue's
 * Largest they crowded it (user, 2026-12-10). Same steps, own choice. */

/** A kept value as a size: anything this build doesn't know is Normal. */
export function readTextSize(raw: string | null | undefined): TextSize {
  return TEXT_SIZES.find((s) => s.id === raw)?.id ?? "normal";
}

export function textScale(size: TextSize): number {
  return TEXT_SIZES.find((s) => s.id === size)?.scale ?? 1;
}

/* A learner's line carries no language marks (the dojo master's segments
 * do), and it may be English: a question to the dojo master, a word they
 * didn't know. So only its runs in a script other than Latin are drawn at
 * the text size: Chinese, Japanese, Korean, Cyrillic and the rest, with the
 * punctuation inside or right after them (你好！). A Latin-script target
 * (Spanish, French) can't be told apart from English this way, and reads
 * at the page's size already, so its lines stay as they are. */
const SCALED = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}\\p{Script=Bopomofo}\\p{Script=Cyrillic}\\p{Script=Greek}\\p{Script=Arabic}\\p{Script=Hebrew}\\p{Script=Thai}\\p{Script=Devanagari}";
const RUN = new RegExp(`[${SCALED}](?:[${SCALED}\\u3000-\\u303f\\uff00-\\uffef\\s\\d,.!?;:'"()«»…-]*[${SCALED}\\u3000-\\u303f\\uff00-\\uffef!?.…])?`, "gu");

/** `text` cut into pieces, `scaled` where it is in a non-Latin script. */
export function scaledRuns(text: string): { text: string; scaled: boolean }[] {
  const out: { text: string; scaled: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(RUN)) {
    const start = m.index ?? 0;
    if (start > at) out.push({ text: text.slice(at, start), scaled: false });
    out.push({ text: m[0], scaled: true });
    at = start + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), scaled: false });
  return out;
}
