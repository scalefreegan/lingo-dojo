// Pure rules about a learner for the picker (no React), tested by
// scripts/tests/learners-speaks.test.mjs.

/** What a learner speaks: every language their languages are learned from
 *  (each has its own, ld-6uq; blank is the learner's), in order, joined as
 *  "English and German" or "English, German and French". */
export function speaks(l: { native_language: string; languages: { native_language: string }[] }): string {
  const all = [...new Set((l.languages.length ? l.languages.map((g) => g.native_language.trim() || l.native_language) : [l.native_language]).map((n) => n.trim()).filter(Boolean))];
  return all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
}
