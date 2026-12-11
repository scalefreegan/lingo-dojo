// The pure half of the recording tool (scripts/pronunciation-record.mjs)
// and of the proof's "Real recordings" section: the prompt list, the
// labels.tsv format, generated file names, the check on an uploaded WAV,
// and the per-speaker tally. No server, no network; node --test covers it
// directly (scripts/tests/pronunciation-record.test.mjs).
//
// Recordings are a person's voice: they live only under the gitignored
// data/pronunciation-proof/recordings/, and nothing a user typed ever
// becomes part of a path.

import { expectedSyllables, parsePinyin, withTone } from "./pronunciation.mjs";
import { readCodePoints } from "../web/src/script/zh.ts";

const LOCALE = "zh-CN";

/** The proof's clips: four syllables in each of the four tones, in tone
 *  order within each group of four (妈 mā, 麻 má, 马 mǎ, 骂 mà), and short
 *  phrases. The proof harness scores these; the recorder asks for them. */
export const SINGLES = [..."妈麻马骂诗十使是衣姨椅意八拔把爸"];
export const PHRASES = ["你好", "不是", "一个", "很好", "谢谢", "我很好", "不客气", "一起去", "你叫什么", "我想喝水", "明天见", "今天很热", "我是学生", "他不来", "再见"];

/** English for the prompt card. A lone syllable has many meanings; this is
 *  the one for the character shown. */
export const GLOSS = {
  妈: "mum", 麻: "hemp; numb", 马: "horse", 骂: "to scold",
  诗: "poem", 十: "ten", 使: "to make; to use", 是: "to be; yes",
  衣: "clothes", 姨: "aunt", 椅: "chair", 意: "meaning; idea",
  八: "eight", 拔: "to pull out", 把: "to hold; a handful", 爸: "dad",
  你好: "hello", 不是: "is not; no", 一个: "one (of something)", 很好: "very good", 谢谢: "thank you",
  我很好: "I'm fine", 不客气: "you're welcome", 一起去: "go together", 你叫什么: "what's your name?",
  我想喝水: "I'd like some water", 明天见: "see you tomorrow", 今天很热: "it's hot today",
  我是学生: "I'm a student", 他不来: "he isn't coming", 再见: "goodbye",
};

/** Which cached voice models a prompt: the macOS Mandarin voices first
 *  (native voices), then whatever else the proof cached, by name. */
export const MODEL_VOICES = ["say-tingting", "say-reed"];

/** Part two: which tone to say instead. Each of the twelve ordered pairs
 *  of different tones once, three per syllable group, so the proof sees
 *  every confusion and no group is asked for the same swap twice. Index i
 *  goes to group i % 4: [reference tone, tone to say]. */
const SWAPS = [[1, 2], [1, 3], [1, 4], [2, 1], [2, 3], [2, 4], [3, 4], [4, 1], [3, 1], [3, 2], [4, 2], [4, 3]];

/** Part two's phrases (ld-ne0.21): one syllable of a part-one phrase said
 *  in another tone on purpose, so the proof can count wrong tones passed as
 *  ok inside running speech on a real microphone (ld-ne0.12), where span
 *  errors at a boundary are the concern. `at` is the syllable; `model` is
 *  the phrase with that character swapped for one that really has the tone
 *  to say (the same sound), so the free macOS voices can say the model
 *  (`npm run pron:proof -- --say` makes the clips). Chosen so the swap
 *  changes no neighbour's tone (no third tone beside a third, no 一 or 不
 *  before it), checked when the prompt is built; mostly inner and last
 *  syllables, where a boundary sits on both sides or the span runs to the
 *  end. Eight of the twelve confusions: 1→2, 1→4, 2→1, 2→3, 3→4, 4→1,
 *  4→2, 4→3 (part two's singles have all twelve). */
export const PHRASE_SWAPS = Object.freeze([
  { text: "明天见", at: 1, model: "明田见" },
  { text: "明天见", at: 2, model: "明天尖" },
  { text: "我是学生", at: 2, model: "我是雪生" },
  { text: "我是学生", at: 1, model: "我十学生" },
  { text: "我是学生", at: 3, model: "我是学胜" },
  { text: "你叫什么", at: 2, model: "你叫深么" },
  { text: "我想喝水", at: 2, model: "我想河水" },
  { text: "我想喝水", at: 3, model: "我想喝睡" },
  { text: "再见", at: 1, model: "再减" },
  { text: "你叫什么", at: 1, model: "你交什么" },
  { text: "不客气", at: 2, model: "不客旗" },
  { text: "今天很热", at: 0, model: "进天很热" },
]);
/** The texts only a model clip is made of (never a prompt themselves). */
export const MODEL_ONLY = Object.freeze(PHRASE_SWAPS.map((w) => w.model));

const strip = (pinyin) => parsePinyin(pinyin).base;

/** A phrase's labels `said` with syllable `at` said in `tone` and the rest
 *  as they are said in it (after the connected-speech rules): "ming2 tian2
 *  jian4". A neutral syllable is 0. */
export const phraseSaid = (syllables, at, tone) => syllables.map((s, i) => `${strip(s.written)}${i === at ? tone : s.spoken}`).join(" ");

/** Is `other` the phrase `ref` with only syllable `at` changed, to another
 *  tone of the same sound, every other syllable said as before? */
function oneSwap(ref, other, at) {
  if (!ref || !other || ref.length !== other.length || at < 0 || at >= ref.length) return false;
  return ref.every((s, i) =>
    i === at ? strip(s.written) === strip(other[i].written) && s.spoken !== other[i].spoken && other[i].spoken !== 0 && s.spoken !== 0 : s.spoken === other[i].spoken && s.char === other[i].char,
  );
}

function card(text) {
  const syllables = expectedSyllables(text, readCodePoints(text, LOCALE));
  if (!syllables.length || syllables.length !== [...text].length) return null;
  return syllables.map((s) => ({
    char: s.char,
    // As written in a dictionary, and as said here: 你 is nǐ, but ní
    // before 好. The page shows the second large and explains the first.
    written: s.pinyin,
    tone: s.baseTone,
    pinyin: s.expectedTone === s.baseTone ? s.pinyin : withTone(s.pinyin, s.expectedTone),
    spoken: s.expectedTone,
  }));
}

/**
 * The prompt list, in order: part "right" (say it as shown: the singles,
 * then the phrases), then part "wrong" (the same syllable in another tone,
 * on purpose). `hasClip(text)` says whether a model clip is cached; a
 * prompt without one is left out, since a beginner can't be asked to say
 * what they haven't heard.
 *
 * A prompt's `id` is its place in the WHOLE list, counted before any is
 * left out, so it names the same prompt whatever the cache holds; and the
 * recorder never trusts it alone (the page also posts the text and what
 * was asked, `promptKey`).
 *
 * A prompt: { id, part, text, syllables, gloss, said, model }. `said` is
 * "" for part one and the labels' `said` for part two ("ma2": what the
 * speaker was asked to say; a phrase's has one syllable per character,
 * "ming2 tian2 jian4"); `model` is the text whose clip is the model (for
 * part two, the character, or the phrase with the one character, that
 * really has that tone). Part two's `ask` is the syllable `at` to change,
 * its pinyin in the tone to say, and that tone.
 */
export function buildPrompts(hasClip = () => true) {
  const prompts = [];
  const id = (letter, n) => `${letter}${String(n).padStart(2, "0")}`;
  [...SINGLES, ...PHRASES].forEach((text, i) => {
    const syllables = card(text);
    if (!syllables || !hasClip(text)) return;
    prompts.push({ id: id("r", i + 1), part: "right", text, syllables, gloss: GLOSS[text] ?? "", said: "", model: text });
  });
  SWAPS.forEach(([from, to], i) => {
    const group = SINGLES.slice((i % 4) * 4, (i % 4) * 4 + 4);
    const text = group[from - 1];
    const model = group[to - 1];
    const ref = card(text);
    const other = card(model);
    if (!ref || !other || !hasClip(model)) return;
    prompts.push({
      id: id("w", i + 1), part: "wrong", text, syllables: ref, gloss: GLOSS[text] ?? "", said: `${strip(ref[0].written)}${to}`, model,
      ask: { pinyin: other[0].pinyin, tone: to, at: 0 },
    });
  });
  // Ids go on after the singles' (w13…), so theirs never move.
  PHRASE_SWAPS.forEach(({ text, at, model }, i) => {
    const ref = card(text);
    const other = card(model);
    if (!oneSwap(ref, other, at) || !hasClip(model)) return;
    const tone = other[at].spoken;
    prompts.push({
      id: id("w", SWAPS.length + i + 1), part: "wrong", text, syllables: ref, gloss: GLOSS[text] ?? "", said: phraseSaid(ref, at, tone), model,
      ask: { pinyin: other[at].pinyin, tone, at },
    });
  });
  return prompts;
}

/* ---------------------------------- labels ---------------------------------- */

export const GROUPS = ["adult", "child"];
/** How the browser was asked to treat the microphone: "raw" (echo
 *  cancellation, noise suppression and automatic gain all off) or
 *  "processed" (all on, as the app's recorder has them). A row without the
 *  column is "processed": the first recordings were made that way, before
 *  the column existed. */
export const PROCESSING = ["raw", "processed"];
export const LABELS_HEADER = "# file\ttext\tsaid\tspeaker\tgroup\tunsure\tprocessing\troom";

/** Where a clip was recorded, as the speaker named it: lower case,
 *  letters, digits, spaces, - and _, at most 24 characters. "" is the
 *  speaker's usual room (every clip from before the column existed). Rooms
 *  are compared, not measured: the echo check (bead ld-ne0.10) needs clips
 *  from rooms that echo beside clips from the usual one, and the name is
 *  how the report keeps them apart. */
export function cleanRoom(name) {
  const s = String(name ?? "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, " ").replace(/\s+/g, " ").trim();
  return [...s].slice(0, 24).join("").trim();
}
/** A room's name on the report. The usual room's is in brackets, which
 *  cleanRoom strips, so no typed room can be counted with it. */
export const roomName = (room) => room || "(usual room)";

/** A speaker's name as stored: letters, digits, spaces, - and _, at most
 *  24 characters. Null when nothing usable is left. It goes into a TSV
 *  cell and onto the report, never into a path. */
export function cleanSpeaker(name) {
  const s = String(name ?? "").normalize("NFC").replace(/[^\p{L}\p{N} _-]/gu, " ").replace(/\s+/g, " ").trim();
  const cut = [...s].slice(0, 24).join("").trim();
  return cut || null;
}

/** One cell: no tabs or line breaks can survive, whatever came in. */
const cell = (v) => String(v ?? "").replace(/[\t\r\n]+/g, " ").trim();

/** A row → its labels.tsv line. */
export function formatLabel({ file, text, said = "", speaker = "", group = "", unsure = false, processing = "processed", room = "" }) {
  // The usual room writes no column, so its lines are what they were
  // before rooms existed.
  const where = cleanRoom(room);
  return [cell(file), cell(text), cell(said), cell(speaker), GROUPS.includes(group) ? group : "", unsure ? "unsure" : "", processing === "raw" ? "raw" : "processed", ...(where ? [where] : [])].join("\t");
}

/**
 * labels.tsv → rows. Tab-separated, `#` lines and blank lines skipped:
 *
 *   file  text  said  speaker  group  unsure  processing  room
 *
 * Only the first two are required, so a hand-written file from before the
 * recorder (file, text, said, speaker) and the recorder's first files (no
 * `processing`: read as "processed") still read. `said` is what the
 * speaker was asked to say when that isn't the text: one pinyin syllable
 * per character with the tone as a digit. `group` is adult or child;
 * `unsure` is the speaker's own "not sure I said it right" (any of unsure,
 * yes, 1, true, x); `room` where it was recorded, empty for the usual
 * room. A line that can't be used is reported, never guessed.
 */
export function parseLabels(tsv) {
  const rows = [];
  const problems = [];
  String(tsv ?? "").split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.trimStart().startsWith("#")) return;
    const [file = "", text = "", said = "", speaker = "", group = "", unsure = "", processing = "", room = ""] = line.split("\t").map((x) => x.trim());
    if (!file || !text) return problems.push(`line ${i + 1}: needs a file and a text`);
    if (group && !GROUPS.includes(group)) return problems.push(`line ${i + 1}: group must be adult or child`);
    if (processing && !PROCESSING.includes(processing)) return problems.push(`line ${i + 1}: processing must be raw or processed`);
    rows.push({ file, text, said, speaker: speaker || "speaker", group, unsure: /^(unsure|yes|1|true|x)$/i.test(unsure), processing: processing || "processed", room: cleanRoom(room) });
  });
  return { rows, problems };
}

/** `said` → one tone per syllable (0 for neutral), or null when it is
 *  empty. Throws when a syllable carries no readable tone. */
export function saidTones(said) {
  if (!String(said ?? "").trim()) return null;
  return said.trim().split(/\s+/).map((x) => {
    const digit = x.match(/([0-5])$/);
    return digit ? Number(digit[1]) % 5 : parsePinyin(x).tone;
  });
}

/** The speaker already in the labels under this name, whatever its
 *  capitals ("Sam" and "sam" are one person): { name, group } as first
 *  stored, or null. */
export function findSpeaker(rows, name) {
  const want = String(name ?? "").toLowerCase();
  const first = rows.find((r) => r.speaker.toLowerCase() === want);
  if (!first) return null;
  return { name: first.speaker, group: rows.find((r) => r.speaker === first.speaker && r.group)?.group ?? "" };
}

/**
 * Which of the labelled clips may be sent to a recogniser for `who`, the
 * one speaker who agreed to it: `{ send, held, why }`, `send` the label
 * rows, `held` how many rows stay, `why` a sentence when nothing is sent.
 *
 * A person's group is the person's, not the line's: a line may leave it
 * blank. So `who`'s clips go only when some line of that name (whatever
 * its capitals) says "adult" and no line of that name says anything else:
 * a child labelled "child" once and left blank afterwards has none of
 * their clips sent, the blank ones included. Nobody else's clip is ever
 * in `send`.
 */
export function azureSendable(rows, who) {
  const want = String(who ?? "").trim().toLowerCase();
  const none = (why) => ({ send: [], held: rows.length, why });
  if (!want) return none("no speaker named");
  const theirs = rows.filter((r) => String(r.speaker ?? "").toLowerCase() === want);
  if (!theirs.length) return none("no clip is labelled with that speaker");
  const groups = new Set(theirs.map((r) => r.group).filter(Boolean));
  if (groups.size !== 1 || !groups.has("adult")) return none(groups.size ? `that speaker is labelled ${[...groups].join(" and ")}: only a speaker labelled adult, and nothing else, is sent` : "that speaker has no group on any line: only a speaker labelled adult is sent");
  return { send: theirs, held: rows.length - theirs.length, why: "" };
}

/**
 * What a key press means on the recording page: `{ action, prevent }`,
 * the action one of "record", "stop", "keep", "listen", "play", "unsure"
 * or null, and whether the browser's own handling of the key is stopped.
 * Pure, and written in the page's plain JavaScript: the recorder puts this
 * function's own source into the page (PAGE_FUNCTIONS), so the page and
 * the tests run the same code.
 *   code, key  from the keyboard event
 *   focus      what has the focus: "checkbox", "text", "button" or "none"
 *   state      "idle", "recording", "working", "review" or "saving"
 *
 * Space always means record or stop, also over a focused button (a button
 * clicked with the mouse keeps the focus, and space would press it again:
 * Skip, for one, would skip a prompt at every press). Only the checkbox
 * keeps space for itself. Enter keeps the take unless a button has the
 * focus, where it presses that button.
 */
export function keyAction({ code, key, focus, state }) {
  var none = { action: null, prevent: false };
  var k = String(key || "").toLowerCase();
  if (focus === "text") return none;
  if (code === "Space" || k === " ") {
    if (focus === "checkbox") return none;
    return { action: state === "recording" ? "stop" : state === "idle" || state === "review" ? "record" : null, prevent: true };
  }
  if (k === "enter") return focus === "button" || state !== "review" ? none : { action: "keep", prevent: true };
  // The model is never played while the microphone is recording, which
  // includes the moment after Stop ("working"): with echo cancellation
  // off it would be in the take.
  if (k === "l") return { action: state === "idle" || state === "review" ? "listen" : null, prevent: false };
  if (k === "p") return { action: state === "review" ? "play" : null, prevent: false };
  if (k === "n") return { action: state === "review" ? "unsure" : null, prevent: false };
  return none;
}

/** How a clip was recorded, from what the browser says it applied to the
 *  microphone track (MediaStreamTrack.getSettings()), not from what was
 *  asked: "raw" only when all three kinds of processing are reported off.
 *  A browser that doesn't say counts as "processed". */
export function processingOf(settings) {
  var s = settings || {};
  return s.echoCancellation === false && s.noiseSuppression === false && s.autoGainControl === false ? "raw" : "processed";
}

/** The source of the functions above, as the page's script declares them. */
export const PAGE_FUNCTIONS = `${keyAction}\n  ${processingOf}`;

/** What makes a prompt done for a speaker: the text and what was asked. */
export const promptKey = ({ text, said = "" }) => `${text}\t${said}`;

/** The prompts a speaker has already kept in a room, from the labels
 *  alone, so a session can stop and resume with no other state. A new
 *  room starts the list again: the same prompts in another room are the
 *  comparison. */
export function doneKeys(rows, speaker, room = "") {
  const where = cleanRoom(room);
  return new Set(rows.filter((r) => r.speaker === speaker && (r.room ?? "") === where).map(promptKey));
}

/* ----------------------------------- files ---------------------------------- */

const FILE_RE = /^rec-\d{8}-\d{6}-[0-9a-f]{8}\.wav$/;

/** A recording's file name, from the clock and random bytes only. */
export function newFileName(now = new Date(), randomHex = "") {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const hex = /^[0-9a-f]{8}$/.test(randomHex) ? randomHex : [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `rec-${stamp}-${hex}.wav`;
}
export const isRecordingName = (name) => FILE_RE.test(String(name));

/** The longest clip the recorder keeps: the page stops at 12 seconds. */
export const MAX_CLIP_SECONDS = 15;
export const MIN_CLIP_SECONDS = 0.3;
export const CLIP_RATE = 16_000;
export const MAX_UPLOAD_BYTES = 44 + MAX_CLIP_SECONDS * CLIP_RATE * 2;

/**
 * Is this the WAV the page writes (web/src/recorder.ts toWav, copied into
 * the page): a 44-byte header, PCM, mono, 16 kHz, 16 bits, and between
 * 0.3 and 15 seconds of samples? Returns { ok, seconds } or { ok: false,
 * error }. Stricter than the engine's parseWav on purpose: only one
 * writer ever posts here, so anything else is a mistake or not ours.
 */
export function checkWav(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer ?? []);
  const fail = (error) => ({ ok: false, error });
  if (u8.length > MAX_UPLOAD_BYTES) return fail("the recording is too long");
  if (u8.length < 44) return fail("not a WAV file");
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const tag = (at) => String.fromCharCode(u8[at], u8[at + 1], u8[at + 2], u8[at + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE" || tag(12) !== "fmt " || tag(36) !== "data") return fail("not a WAV file");
  if (view.getUint32(16, true) !== 16) return fail("not a WAV file this tool wrote");
  if (view.getUint16(20, true) !== 1 || view.getUint16(34, true) !== 16) return fail("the WAV must be 16-bit PCM");
  if (view.getUint16(22, true) !== 1) return fail("the WAV must be mono");
  if (view.getUint32(24, true) !== CLIP_RATE) return fail("the WAV must be 16 kHz");
  const bytes = u8.length - 44;
  if (view.getUint32(40, true) !== bytes || view.getUint32(4, true) !== u8.length - 8 || bytes % 2) return fail("the WAV's length doesn't match its header");
  const seconds = bytes / 2 / CLIP_RATE;
  if (seconds < MIN_CLIP_SECONDS) return fail("the recording is too short");
  return { ok: true, seconds };
}

/* ---------------------------------- readout --------------------------------- */

/** The scorer's result in plain words, one piece per syllable, for the
 *  page's test readout. Not a grade: the wording stays with what was
 *  measured ("heard tone 2, expected tone 1", "not sure"). */
export function readout(result) {
  if (!result?.syllables?.length) return "no result";
  const one = (s) => {
    if (s.reason === "neutral") return "neutral tone, not judged";
    const expected = `expected tone ${s.accept?.filter((t) => t > 0).join(" or ") || s.expectedTone}`;
    if (s.verdict === "ok") return `heard tone ${s.heardTone}, ${expected}: matches`;
    if (s.verdict === "off") return `heard tone ${s.heardTone}, ${expected}: flagged`;
    return s.heardTone ? `not sure (closest: tone ${s.heardTone}, ${expected})` : `not sure (${s.reason === "unvoiced" || s.reason === "short" ? "too little voice to read" : "couldn't find the syllable"})`;
  };
  return result.syllables.length === 1 ? one(result.syllables[0]) : result.syllables.map((s) => `${s.char} ${one(s)}`).join("; ");
}

/* ----------------------------------- tally ---------------------------------- */

const cellTally = () => ({ ok: 0, unsure: 0, off: 0 });

/**
 * Per speaker, from scored syllables: `marks` is one entry per judged
 * syllable, { speaker, group, unsure, wrong, verdict }. `wrong` means the
 * speaker was asked for a tone the text doesn't accept, so an "off" there
 * is a catch; on any other syllable an "off" is a false alarm. Syllables
 * from clips the speaker marked "not sure I said it right" are counted
 * apart (`doubted`): their label is the aim, and the aim may have missed.
 * Every syllable is in exactly one of the two, so the table's counts add up
 * to the totals only when both halves are added.
 */
export function speakerTally(marks) {
  const by = new Map();
  for (const m of marks) {
    if (!by.has(m.speaker)) by.set(m.speaker, { speaker: m.speaker, group: m.group || "", sure: { right: cellTally(), wrong: cellTally() }, doubted: { right: cellTally(), wrong: cellTally() } });
    const s = by.get(m.speaker);
    if (!s.group && m.group) s.group = m.group;
    s[m.unsure ? "doubted" : "sure"][m.wrong ? "wrong" : "right"][m.verdict]++;
  }
  return [...by.values()];
}

const total = (c) => c.ok + c.unsure + c.off;
const share = (k, n) => (n ? `${k} of ${n} (${((100 * k) / n).toFixed(0)}%)` : "none recorded");

/** The per-speaker section as markdown table lines. `first` names the
 *  first column (the table is also used per recording setting). */
export function speakerTable(tally, first = "Speaker") {
  const rows = tally.map((s) => `| ${s.speaker} | ${s.group || "–"} | ${share(s.sure.wrong.off, total(s.sure.wrong))} | ${share(s.sure.right.off, total(s.sure.right))} | ${share(s.sure.right.unsure, total(s.sure.right))} | ${share(s.doubted.wrong.off, total(s.doubted.wrong))} | ${share(s.doubted.right.off, total(s.doubted.right))} |`);
  return [
    `| ${first} | Group | Clips kept without doubt, wrong on purpose: caught | Clips kept without doubt, said as shown: flagged (false alarms) | Clips kept without doubt, said as shown: scorer not sure | Clips marked \"not sure\", wrong on purpose: caught | Clips marked \"not sure\", said as shown: flagged |`,
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...rows,
  ];
}

/**
 * The echo check (ld-ne0.10) on the recordings, room by room: what holding
 * every verdict of a clip that falls silent too slowly would do. Each mark
 * carries its clip's `file` and `fall` (`quickestFallMs` in
 * pronunciation-rooms.mjs: the quickest 15 dB fall at any edge, null when
 * there are fewer than two edges, never held). Counted on the clips kept
 * without doubt, like the tables' first columns. One row per room, then per
 * cut-off: clips held of the room's, wrong-on-purpose syllables still passed
 * as ok, syllables said as shown still marked ok. The check is worth wiring
 * only if a cut-off holds the echoing rooms' clips and their wrong oks while
 * leaving the usual room's right oks: the simulated rooms didn't show that
 * (docs/pronunciation-proof.md, "Real rooms").
 */
export function echoCheckTable(marks, cutoffs) {
  const rooms = [...new Set(marks.map((m) => m.room || ""))].sort();
  const median = (xs) => {
    const s = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
    return s.length ? `${Math.round(s[Math.floor((s.length - 1) / 2)])} ms` : "–";
  };
  const rows = rooms.map((room) => {
    const mine = marks.filter((m) => (m.room || "") === room && !m.unsure);
    const falls = new Map(mine.map((m) => [m.file, m.fall ?? null]));
    const kept = (ms) => mine.filter((m) => !(ms !== null && m.fall != null && m.fall >= ms));
    const cell = (ms) => {
      const left = kept(ms);
      const held = ms === null ? 0 : [...falls.values()].filter((f) => f != null && f >= ms).length;
      const wrongOk = left.filter((m) => m.wrong && m.verdict === "ok").length;
      const rightOk = left.filter((m) => !m.wrong && m.verdict === "ok").length;
      return ms === null ? `${wrongOk} / ${rightOk}` : `${held} / ${wrongOk} / ${rightOk}`;
    };
    return `| ${roomName(room)} | ${falls.size} | ${median([...falls.values()])} | ${cell(null)} | ${cutoffs.map(cell).join(" | ")} |`;
  });
  return [
    `| Room | Clips judged | Quickest fall, median | No check: wrong oks / right oks | ${cutoffs.map((ms) => `Held at ${ms} ms: clips / wrong oks / right oks`).join(" | ")} |`,
    `| --- | --- | --- | --- | ${cutoffs.map(() => "---").join(" | ")} |`,
    ...rows,
  ];
}

/**
 * The recordings' report: `{ markdown, console }`. Everything in it comes
 * from `marks` (one per judged syllable: { speaker, group, unsure, wrong,
 * verdict, processing, room }), so the summary and the tables can't disagree:
 * the summary gives the clips kept without doubt and the clips marked
 * "not sure" as two sentences, the same split the tables use.
 *
 *   clips     how many recordings were scored
 *   detail    table rows, one per clip, already formatted
 *   problems  what couldn't be scored, in words
 *   date      "2026-11-18"
 *
 * When the labels hold both recording settings (raw and processed) a
 * second table has each speaker once per setting, which is what a few
 * prompts recorded again the other way are for. Likewise when they hold
 * more than one room: a table with each speaker once per room.
 */
export function recordingsReport({ clips, marks, detail = [], problems = [], date, cutoffs = [] }) {
  const bySpeaker = speakerTally(marks);
  const count = (doubted) => {
    const t = { right: cellTally(), wrong: cellTally() };
    for (const m of marks) if (Boolean(m.unsure) === doubted) t[m.wrong ? "wrong" : "right"][m.verdict]++;
    return t;
  };
  const words = (t) => `said as shown ${total(t.right)} (ok ${t.right.ok}, flagged ${t.right.off}, scorer not sure ${t.right.unsure}); said wrong on purpose ${total(t.wrong)} (caught ${t.wrong.off}, passed as ok ${t.wrong.ok}, scorer not sure ${t.wrong.unsure})`;
  const sure = count(false);
  const doubted = count(true);
  const summary = [
    `${clips} recordings from \`labels.tsv\`, ${bySpeaker.length} speaker(s), ${marks.length} judged syllables.`,
    `In clips kept without doubt: ${words(sure)}.`,
    total(doubted.right) + total(doubted.wrong) ? `In clips the speaker marked \"not sure I said it right\", counted apart: ${words(doubted)}.` : "No clip was marked \"not sure I said it right\".",
  ];
  const settings = [...new Set(marks.map((m) => m.processing || "processed"))].sort();
  const bySetting = settings.length > 1
    ? speakerTable(speakerTally(marks.map((m) => ({ ...m, speaker: `${m.speaker}, ${m.processing || "processed"}` }))), "Speaker, recording setting")
    : null;
  const rooms = [...new Set(marks.map((m) => m.room || ""))].sort();
  const byRoom = rooms.length > 1
    ? speakerTable(speakerTally(marks.map((m) => ({ ...m, speaker: `${m.speaker}, ${roomName(m.room)}` }))), "Speaker, room")
    : null;
  const echo = byRoom && cutoffs.length ? echoCheckTable(marks, cutoffs) : null;
  const problemLine = problems.length ? [`Not scored: ${problems.join("; ")}.`] : [];
  const markdown = [
    "# Real recordings: how the scorer did",
    "",
    `Written by \`node scripts/pronunciation-proof.mjs\` on ${date}. Personal: this file stays in the gitignored recordings folder.`,
    "",
    ...summary.flatMap((x) => [x, ""]),
    "## By speaker",
    "",
    "A label is what the speaker was aiming for, not what came out: a flag on a beginner's \"said as shown\" clip may be a real mistake caught. Each syllable is counted once: in the \"kept without doubt\" columns, or, if its clip was marked \"not sure I said it right\", in the last two.",
    "",
    ...speakerTable(bySpeaker),
    "",
    ...(bySetting ? [
      "## By recording setting",
      "",
      "\"raw\" clips were recorded with the browser's echo cancellation, noise suppression and automatic gain off; \"processed\" with them on (every clip from before the setting was recorded counts as processed). The same prompts recorded both ways are the comparison.",
      "",
      ...bySetting,
      "",
    ] : []),
    ...(byRoom ? [
      "## By room",
      "",
      "Where each clip was recorded, as the speaker named it (\"(usual room)\": no room given, every clip from before rooms were asked). Wrong tones passed as ok in a room that echoes, against the usual room, are what the echo check is to be set on.",
      "",
      ...byRoom,
      "",
    ] : []),
    ...(echo ? [
      "## Echo check by room",
      "",
      "What the echo check (bead ld-ne0.10) would do on these clips: a clip whose quickest 15 dB fall is at or over the cut-off has every verdict held (not sure). Clips kept without doubt only. It is worth wiring into the scorer only if some cut-off holds the echoing rooms' clips and removes their wrong oks while leaving the usual room's right oks.",
      "",
      ...echo,
      "",
    ] : []),
    "## Every clip",
    "",
    "| File | Speaker | Text | Asked to say | Marked not sure | Recorded | Syllables |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...detail,
    "",
    ...problemLine.flatMap((x) => [x, ""]),
  ].join("\n");
  return {
    markdown,
    console: ["", "Real recordings:", ...summary, "", ...speakerTable(bySpeaker), ...(bySetting ? ["", ...bySetting] : []), ...(byRoom ? ["", ...byRoom] : []), ...(echo ? ["", "Echo check by room:", ...echo] : []), ...problemLine].join("\n"),
  };
}
