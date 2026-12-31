/* A spoken Practice answer that may be corrected by hand before Check
 * (ld-vco6): the rules PracticeView's speak-it and said cloze share. Pure,
 * tested in scripts/tests/spoken-answer.test.mjs. */

/** One answer as sent: its words, whether they were typed over what was
 *  heard, and the recording they came from. */
export interface SentAnswer {
  text: string;
  edited: boolean;
  take: Blob;
}

/** The words of an answer: the box wraps, so a pasted line break is a space. */
export function answerWords(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

export function wasEdited(heard: string, box: string): boolean {
  return answerWords(heard) !== answerWords(box);
}

/**
 * Which of a card's answers its result is about. Normally the last one sent.
 * A replay is about whichever the server recorded: an earlier one when its
 * reply was lost and the words were corrected before Check was pressed again.
 * `superseded`: the last answer sent is not the one recorded.
 */
export function recordedAnswer(sent: readonly SentAnswer[], result: { replayed: boolean; review: { answer: string | null } } | null): { answer: SentAnswer | null; superseded: boolean } {
  const last = sent.at(-1) ?? null;
  if (!last || !result?.replayed) return { answer: last, superseded: false };
  const recorded = answerWords(result.review.answer ?? "");
  if (answerWords(last.text) === recorded) return { answer: last, superseded: false };
  const earlier = sent.findLast((s) => answerWords(s.text) === recorded);
  return earlier ? { answer: earlier, superseded: true } : { answer: last, superseded: false };
}
