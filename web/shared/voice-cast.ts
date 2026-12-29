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
interface LineLike { speaker: string; gender?: string | null; name?: string }
interface EntryLike { role: string; lines?: LineLike[]; castNotes?: CastNoteLike[] }

const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase().replace(/[’‘]/g, "'");
const words = (s: string) => fold(s).split(/[\s.]+/).filter(Boolean);

/** A person's name from a CAST note: "Doña Carmen, the fruit vendor" →
 *  "Doña Carmen", "Beep the silly robot helper" → "Beep". Someone the dojo
 *  master only described keeps the description ("the customs agent"). */
export function personName(who: string): string {
  const first = String(who).replace(/^\([^)]*\)[\s,]*/, "").split(/[,;(]/)[0].trim();
  return (/^(.+?)\s(?:the|who)\s/i.exec(first)?.[1] ?? first).slice(0, 40).trim();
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

/** Which of the tag's people a line's name means: that very name, else the
 *  one person it is a shorter or longer form of ("Carmen", "Doña Carmen"),
 *  else someone new. No name on the tag: whoever had it last. */
export function resolvePerson(known: readonly string[] | undefined, name: string): string {
  const list = known ?? [];
  if (!name) return list[list.length - 1] ?? "";
  const same = list.find((n) => fold(n) === fold(name));
  if (same) return same;
  const mine = words(name);
  const near = list.filter((n) => {
    const w = words(n);
    return mine.every((x) => w.includes(x)) || w.every((x) => mine.includes(x));
  });
  return near.length === 1 ? near[0] : name;
}

/** `name` is now the one with this tag. Changes `people`. */
export function seat(people: People, slot: string, name: string): void {
  if (!name) return;
  people[slot] = [...(people[slot] ?? []).filter((n) => n !== name), name];
}

/** Every line's person, entry by entry, and each tag's people after them:
 *  a line says its own name; one from before lines carried names (or whose
 *  tag left it out) is whoever its tag's CAST lines last named. */
export function peopleIn(entries: readonly EntryLike[]): { names: string[][]; people: People } {
  const people: People = {};
  const names = entries.map((e) => {
    if (e.role !== "master") return [];
    // An old turn's notes come without their place among its lines: they
    // count from its first line, the last one for a tag winning.
    for (const n of e.castNotes ?? []) seat(people, n.slot, personName(n.who));
    return (e.lines ?? []).map((l) => {
      if (l.speaker === "narrator") return "";
      const slot = `${l.speaker}:${l.gender}`;
      const name = l.name || resolvePerson(people[slot], "");
      seat(people, slot, name);
      return name;
    });
  });
  return { names, people };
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
  const { names } = peopleIn(entries);
  entries.forEach((e, i) => {
    if (e.role !== "master") return;
    for (const n of e.castNotes ?? []) {
      const name = n.slot.startsWith("narrator:") ? "" : personName(n.who);
      const key = personKey(n.slot, name);
      out.set(key, { key, slot: n.slot, name: out.get(key)?.name || name, age: n.age });
    }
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
