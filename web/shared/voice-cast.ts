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

/** The people whose names the learner hasn't been told yet, by key: their
 *  tags came with a "?" (a scene with `names: ask`), none of their lines came
 *  without one, and nobody has said the name aloud. Once told, always told. */
export function unmetIn(entries: readonly EntryLike[]): Set<string> {
  const out = new Map<string, string>();
  const met = new Set<string>();
  if (!entries.some((e) => e.lines?.some((l) => l.unmet))) return new Set();
  const { names } = peopleIn(entries);
  const said = new Set<string>();
  entries.forEach((e, i) => {
    if (e.role !== "master") return;
    (e.lines ?? []).forEach((l, j) => {
      for (const w of String(l.text ?? "").normalize("NFC").split(/[^\p{L}\p{M}\p{N}'’-]+/u)) said.add(w);
      if (!names[i][j]) return;
      const key = personKey(`${l.speaker}:${l.gender}`, names[i][j]);
      if (l.unmet) out.set(key, names[i][j]);
      else met.add(key);
    });
  });
  for (const [key, name] of out) {
    // The name itself, not its title; a described guest has no name to hear.
    const own = name.normalize("NFC").split(/[\s.,]+/).find((w) => w && !TITLES.has(fold(w)) && /^\p{Lu}/u.test(w));
    if (met.has(key) || (own && said.has(own))) out.delete(key);
  }
  return new Set(out.keys());
}

/** What someone unmet is called until they say their name. */
export const GUEST = "Guest";

/** Each line's label ("" for the narrator and for nobody known) and look:
 *  the scene's characters numbered as they first speak, so each keeps a face
 *  of their own (Mascots.tsx) for the session, after a reload and in
 *  History too. */
export function whoIsWho(entries: readonly EntryLike[]): { label: string; look: number }[][] {
  const { names } = peopleIn(entries);
  const unmet = unmetIn(entries);
  const looks = new Map<string, number>();
  return entries.map((e, i) =>
    e.role !== "master" ? [] : (e.lines ?? []).map((l, j) => {
      const key = personKey(`${l.speaker}:${l.gender}`, names[i][j]);
      if (l.speaker === "character" && !looks.has(key)) looks.set(key, looks.size);
      return { label: unmet.has(key) ? GUEST : names[i][j], look: looks.get(key) ?? 0 };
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
