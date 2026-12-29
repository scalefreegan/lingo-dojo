// Pure rule for a voice drawn by a retry (VoicePanel's applyDeferred). Import-
// free so `node --test` runs it directly.

/** Whether a retry's voice must not be taken up for `key`: another person
 *  already holds it on this tag (`held`: every person's voice by key,
 *  "character:female|doña carmen"), or another slot's cast voice or
 *  fallback is it (`others`). A first draw that went ahead without waiting
 *  for the retry (it avoided only what it knew) may have got the same voice
 *  from a small pool; the person then keeps the voice they have. */
export function deferredVoiceTaken(o: { key: string; slot: string; voiceId: string; held: Iterable<[string, string | undefined]>; others: Iterable<string | undefined> }): boolean {
  for (const [k, id] of o.held) if (k !== o.key && k.startsWith(`${o.slot}|`) && id === o.voiceId) return true;
  for (const id of o.others) if (id === o.voiceId) return true;
  return false;
}

/* ---------------------------- who is speaking ---------------------------- */

// The people of a scene (docs/VOICE.md §The cast, "People and names"). A
// voice tag ("character:female") says only a role and a gender, and two
// women can share a scene: each person is their name on the tag, so each
// has their own label and their own voice. Used by the parser
// (scripts/voice.mjs), the turn route and the page.

/** Each tag's people, the one who spoke (or came in) last at the end. */
export type People = Record<string, string[]>;

interface CastNoteLike { slot: string; who: string }
interface LineLike { speaker: string; gender?: string | null; name?: string; unmet?: boolean; text?: string }
interface EntryLike { role: string; lines?: LineLike[]; castNotes?: CastNoteLike[] }

// Accents off Latin letters only (their marks are U+0300–036F), so "Dona
// Carmen" is Doña Carmen; the vowel signs of other scripts stay.
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLocaleLowerCase().replace(/[’‘]/g, "'");
const words = (s: string) => fold(s).split(/[\s.,]+/).filter(Boolean);
/** What a longer form of a name may add and still be the same person. */
const TITLES = new Set("don dona senor senora senorita sr sra srta mr mrs ms miss sir dr dra doctor doctora prof professor profesor profesora officer captain chef uncle aunt auntie tio tia abuelo abuela grandma grandpa granny herr frau monsieur madame mademoiselle m mme mlle signor signora signorina seu senhor senhora dom".split(" "));

/** A person's name from a CAST note: "Doña Carmen, the fruit vendor" →
 *  "Doña Carmen", "Beep the silly robot helper" → "Beep". Someone the dojo
 *  master only described keeps the description ("the customs agent"). */
export function personName(who: string): string {
  const first = String(who).replace(/^\([^)]*\)[\s,]*/, "").split(/[,;(—–]|\s-{1,2}\s/)[0]
    // Quotes, underscores and stray marks around it.
    .replace(/^[^\p{L}\p{N}]+/u, "").replace(/[^\p{L}\p{N}\p{M}]+$/u, "");
  // Where a name stops and a description starts. Someone only described
  // keeps "of the …" ("the mother of the bride"). In lower case only, as
  // "An" is a name.
  const stop = /^(?:the|an?|your)\s/i.test(first) ? /\s(?:who|that|at|from|in|on|with|near|behind)\s/ : /(?<!\sof)\s(?:the|an?|your|who|that|at|from|in|on|with|near|behind)\s/;
  return first.split(stop)[0].slice(0, 40).trim();
}

/** The name as the transcript shows it: "the customs agent" → "Customs agent". */
export function personLabel(name: string): string {
  const s = name.replace(/^(?:the|an?|your)\s+/i, "").trim();
  return s ? s[0].toLocaleUpperCase() + s.slice(1) : "";
}

/** The narrator and the kids' sidekick are one person each for the whole
 *  session, whatever a line calls them; only "character" is several. */
const onePerson = (slot: string) => !slot.startsWith("character:");

/** One person's key: "character:female|doña carmen". */
export const personKey = (slot: string, name: string) => `${slot}|${onePerson(slot) ? "" : fold(name)}`;

/** A key a kept session holds, as this version writes it: before names, it
 *  was the CAST line's own words ("sidekick:male|beep"). */
export function heldKey(key: string): string {
  const at = key.indexOf("|");
  return at < 0 ? key : personKey(key.slice(0, at), personName(key.slice(at + 1)));
}

/** Which of the tag's people a name means: that very name, else the one
 *  person it is a shorter form of ("Carmen" for "Doña Carmen"), or the same
 *  with a title, else someone new: "María José" after "María", or "Officer
 *  Li" after "Officer", is another person. No name on the tag: whoever had
 *  it last ("" when a CAST line brought in someone it didn't name). */
export function resolvePerson(known: readonly string[] | undefined, name: string): string {
  const list = known ?? [];
  if (!name) return list[list.length - 1] ?? "";
  const same = list.find((n) => fold(n) === fold(name));
  if (same) return same;
  const mine = words(name);
  const near = list.filter((n) => {
    const w = words(n);
    if (!w.length) return false;
    return mine.every((x) => w.includes(x)) || (w.every((x) => mine.includes(x)) && mine.every((x) => w.includes(x) || TITLES.has(x)));
  });
  return near.length === 1 ? near[0] : name;
}

/** `name` is now the one with this tag; "" is someone nobody named, so the
 *  tag's next bare line isn't put on the person before. Changes `people`. */
export function seat(people: People, slot: string, name: string): void {
  people[slot] = [...(people[slot] ?? []).filter((n) => n !== name), name];
}

/** Every line's person, entry by entry, and each tag's people after them:
 *  a line says its own name; one from before lines carried names (or whose
 *  tag left it out) is whoever its tag's CAST lines last named. */
export function peopleIn(entries: readonly EntryLike[]): { names: string[][]; cast: string[][]; people: People } {
  const people: People = {};
  // Who each CAST line meant, as `names` is for the lines.
  const cast: string[][] = [];
  const names = entries.map((e, i) => {
    cast[i] = [];
    if (e.role !== "master") return [];
    // An old turn's notes come without their place among its lines: they
    // count from its first line, the last one for a tag winning.
    for (const n of e.castNotes ?? []) {
      const said = personName(n.who);
      const name = said && resolvePerson(people[n.slot], said);
      seat(people, n.slot, name);
      cast[i].push(name);
    }
    return (e.lines ?? []).map((l) => {
      if (l.speaker === "narrator") return "";
      const slot = `${l.speaker}:${l.gender}`;
      const name = l.name || resolvePerson(people[slot], "");
      if (name) seat(people, slot, name);
      return name;
    });
  });
  return { names, cast, people };
}

/** Someone who has spoken, or been cast, this session. */
export interface Person<Age extends string = string> {
  key: string;
  slot: string;
  /** "" for the narrator. */
  name: string;
  /** How old the dojo master's CAST line says they are, when it did. */
  age?: Age;
}

/** Everyone so far, in the order they came in: the CAST lines' people and
 *  anyone a line names without one. */
export function sceneCast<Age extends string>(entries: readonly (Omit<EntryLike, "castNotes"> & { castNotes?: (CastNoteLike & { age: Age })[] })[]): Person<Age>[] {
  const out = new Map<string, Person<Age>>();
  const { names, cast } = peopleIn(entries);
  entries.forEach((e, i) => {
    if (e.role !== "master") return;
    (e.castNotes ?? []).forEach((n, j) => {
      const name = n.slot.startsWith("narrator:") ? "" : cast[i][j];
      const key = personKey(n.slot, name);
      out.set(key, { key, slot: n.slot, name: out.get(key)?.name || name, age: n.age });
    });
    (e.lines ?? []).forEach((l, j) => {
      const name = names[i][j];
      if (!name || !l.gender) return;
      const slot = `${l.speaker}:${l.gender}`;
      const key = personKey(slot, name);
      if (!out.has(key)) out.set(key, { key, slot, name });
    });
  });
  return [...out.values()];
}

const bare = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");

/** Whether `text` says `name`: whole, whatever its accents. One word that
 *  opens a sentence may only have its capital from there ("Luz roja", "Will
 *  you…?"), so it doesn't count. */
function says(text: string, name: string): boolean {
  const cased = /\p{Lu}/u.test(name);
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    // A script without capitals runs its words together (我叫李梅).
    if (!cased) return true;
    if (/[\p{L}\p{N}]$/u.test(text.slice(Math.max(0, at - 1), at)) || /^[\p{L}\p{N}]/u.test(text.slice(at + name.length, at + name.length + 2))) continue;
    const before = text.slice(Math.max(0, at - 12), at).replace(/[\s"“”«»'‘’(]+$/u, "");
    if (name.includes(" ") || (before && !/[.!?¡¿…。！？]$/u.test(before))) return true;
  }
  return false;
}

/** What someone unmet is called until they say their name; the next one is
 *  "Guest 2". */
export const GUEST = "Guest";

/** The people whose names the learner hasn't been told yet, by key, with
 *  what they are called meanwhile: their tags came with a "?" (a scene with
 *  `names: ask`), none of their lines came without one, and nobody has said
 *  the name aloud since they came in. Once told, always told; a guest keeps
 *  their number when another is told. */
export function guestsIn(entries: readonly EntryLike[]): Map<string, string> {
  const guests = new Map<string, { name: string; from: number; label: string }>();
  if (!entries.some((e) => e.lines?.some((l) => l.unmet))) return new Map();
  const { names } = peopleIn(entries);
  const met = new Set<string>();
  const text: string[] = [];
  entries.forEach((e, i) => {
    if (e.role !== "master") return;
    (e.lines ?? []).forEach((l, j) => {
      text.push(bare(String(l.text ?? "")));
      if (!names[i][j]) return;
      const key = personKey(`${l.speaker}:${l.gender}`, names[i][j]);
      if (!l.unmet) met.add(key);
      else if (!guests.has(key)) guests.set(key, { name: bare(names[i][j]), from: text.length - 1, label: guests.size ? `${GUEST} ${guests.size + 1}` : GUEST });
    });
  });
  // The name itself, not its title; a described guest has no name to hear.
  const own = (name: string) => name.split(/[\s.,]+/).filter((w) => w && !TITLES.has(fold(w)) && !/^\p{Ll}/u.test(w));
  const all = [...new Set(names.flat())].filter(Boolean).map((n) => own(bare(n)));
  const out = new Map<string, string>();
  for (const [key, g] of guests) {
    if (met.has(key)) continue;
    const mine = own(g.name);
    // "María" and "María José" both here: only the whole name tells which.
    const same = all.filter((w) => w[0] === mine[0]);
    const name = same.length > 1 ? mine.join(" ") : mine[0];
    const longer = same.map((w) => w.join(" ")).filter((n) => name && n !== name && n.startsWith(name));
    const heard = !!name && text.slice(g.from).some((t) => says(longer.reduce((x, n) => x.replaceAll(n, "—"), t), name));
    if (!heard) out.set(key, g.label);
  }
  return out;
}

/** Who guestsIn names, as the parser takes them. */
export const unmetIn = (entries: readonly EntryLike[]): Set<string> => new Set(guestsIn(entries).keys());

/** Everyone who has had a line: a CAST line alone (a person about to speak)
 *  isn't shown yet, and its name may be one the learner has to ask for. */
export function heardIn(entries: readonly EntryLike[]): Set<string> {
  const { names } = peopleIn(entries);
  return new Set(entries.flatMap((e, i) => (e.role === "master" ? (e.lines ?? []).map((l, j) => personKey(`${l.speaker}:${l.gender}`, names[i][j])) : [])));
}

/** The voice to use of one just drawn: that one, unless a small pool ran out
 *  and it is someone's already (`held`) while one of the tags' own voices
 *  (`tags`, the person's first) is nobody's. */
export function unsharedVoice<V extends { id: string }>(drawn: V, held: Iterable<string | undefined>, tags: readonly (V | undefined)[]): V {
  const taken = new Set(held);
  return taken.has(drawn.id) ? (tags.find((v) => v && !taken.has(v.id)) ?? drawn) : drawn;
}

/** Each line's label ("" for the narrator and for nobody known) and look:
 *  the scene's characters numbered as they first speak, so each keeps a face
 *  of their own (Mascots.tsx) for the session, after a reload and in
 *  History too. */
export function whoIsWho(entries: readonly EntryLike[]): { label: string; look: number }[][] {
  const { names } = peopleIn(entries);
  const guests = guestsIn(entries);
  const looks = new Map<string, number>();
  return entries.map((e, i) =>
    e.role !== "master" ? [] : (e.lines ?? []).map((l, j) => {
      const key = personKey(`${l.speaker}:${l.gender}`, names[i][j]);
      if (l.speaker === "character" && !looks.has(key)) looks.set(key, looks.size);
      return { label: guests.get(key) ?? names[i][j], look: looks.get(key) ?? 0 };
    }));
}

/** The keys of who is in the last entry: the ones who need their voice now. */
export function peopleNow(entries: readonly EntryLike[]): Set<string> {
  const { names, cast } = peopleIn(entries);
  const i = entries.length - 1;
  const e = entries[i];
  if (!e || e.role !== "master") return new Set();
  return new Set([
    ...(e.castNotes ?? []).map((n, j) => personKey(n.slot, cast[i][j])),
    ...(e.lines ?? []).map((l, j) => personKey(`${l.speaker}:${l.gender}`, names[i][j])),
  ]);
}

/** Whether someone new may speak with their tag's own voice (`now`): not
 *  while anyone else has it, nor when the provider knows ages and it is the
 *  wrong one. A voice the learner chose for the tag goes to the first
 *  person on it whatever its age, even when another tag has it too. */
export function tagVoiceFits(o: { person: Person; now: { id: string; age?: string }; held: Iterable<[string, string]>; chosen: boolean; labelled: boolean }): boolean {
  for (const [key, id] of o.held) {
    if (key !== o.person.key && id === o.now.id && (!o.chosen || key.startsWith(`${o.person.slot}|`))) return false;
  }
  return o.chosen || !o.labelled || !o.person.age || o.now.age === o.person.age;
}
