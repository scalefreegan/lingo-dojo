import type { VoiceGloss } from "../../shared/wire";
import { isSpan, layout } from "../gloss.ts";
import { romanFor } from "../../shared/roman.ts";

/* Where a line's Roman spelling goes in "Everywhere" (ld-o7tv): over each
 * word, when the dojo master's spelling has one word for each written one;
 * else under the line, whole (Japanese, written without spaces). Pure. */

export interface RomanSpan {
  start: number;
  end: number;
  reading: string;
}

/** `text`'s written words: UTF-16 [start, end), punctuation left out. */
function wordsAt(text: string, from: number, to: number): { start: number; end: number }[] {
  return [...text.slice(from, to).matchAll(/\S+/gu)].flatMap((m) => {
    const inner = /[\p{L}\p{N}](?:.*[\p{L}\p{M}\p{N}])?/u.exec(m[0]);
    return inner ? [{ start: from + m.index + inner.index, end: from + m.index + inner.index + inner[0].length }] : [];
  });
}

export function romanLayout(text: string, glosses: VoiceGloss[], locale: string | null | undefined): { spans: RomanSpan[]; lines: string[] } {
  const r = romanFor(locale);
  const spans: RomanSpan[] = [];
  const lines: string[] = [];
  if (!r) return { spans, lines };
  const place = (g: VoiceGloss, start: number, end: number): boolean => {
    if (!g.reading) return false;
    const said = g.reading.split(" ");
    const written = wordsAt(text, start, end);
    if (!r.unspaced && written.length === said.length) spans.push(...written.map((x, i) => ({ ...x, reading: said[i] })));
    else if (written.length === 1 && !isSpan({ start, end, gloss: g, inner: [] }, locale ?? undefined)) spans.push({ ...written[0], reading: g.reading });
    else return false;
    return true;
  };
  for (const o of layout(text, glosses, locale ?? undefined)) {
    if (place(o.gloss, o.start, o.end)) continue;
    if (o.gloss.reading) lines.push(o.gloss.reading);
    else for (const i of o.inner) place(i.gloss, i.start, i.end);
  }
  return { spans, lines };
}
