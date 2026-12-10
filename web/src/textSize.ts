/* How big the target language's words are drawn in a scene (the dojo
 * master's and characters' lines, the learner's own, the phrase hints):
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

/** A kept value as a size: anything this build doesn't know is Normal. */
export function readTextSize(raw: string | null | undefined): TextSize {
  return TEXT_SIZES.find((s) => s.id === raw)?.id ?? "normal";
}

export function textScale(size: TextSize): number {
  return TEXT_SIZES.find((s) => s.id === size)?.scale ?? 1;
}
