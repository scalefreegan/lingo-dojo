#!/usr/bin/env node
// Real rooms' echo on real recordings (bead ld-ne0.10): the speaker's own
// clips from the recorder, each played into rooms measured by the MIT
// impulse response survey (Traer & McDermott 2016, PNAS, "Statistics of
// natural reverberation enable perceptual separation of sound and space";
// CC BY 4.0, https://mcdermottlab.mit.edu/Reverb/IR_Survey.html), and
// scored again. What changes against the clip as recorded is the cost of
// that room: right syllables newly flagged (false alarms) and wrong-on-
// purpose syllables newly passed as ok (wrong oks), on the energy cuts and
// on Azure's timings (the clip's cached reply: echo moves Azure's spans
// little, and no clip is sent again).
//
//   node scripts/pronunciation-rooms.mjs
//
// The survey's audio is not in the repository: unzip its Audio.zip into
// data/pronunciation-proof/rooms/mit-ir-survey/audio/ (gitignored). The
// results are a person's voice's, so they go beside it
// (data/pronunciation-proof/rooms/report.md), never into a tracked file.
// Nothing leaves this machine.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { azurePronunciationResult, expectedSyllables, mergeAzure, parseWav, scoreTones, speakerRange, trackPitch } from "./pronunciation.mjs";
import { findSpeaker, parseLabels, saidTones } from "./pronunciation-recordings.mjs";
import { readCodePoints } from "../web/src/script/zh.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROOF = process.env.LINGO_PROOF_DIR ? path.resolve(process.env.LINGO_PROOF_DIR) : path.join(HERE, "..", "data", "pronunciation-proof");
const REC_DIR = path.join(PROOF, "recordings");
const ROOMS = path.join(PROOF, "rooms");
const SURVEY = path.join(ROOMS, "mit-ir-survey", "audio", "Audio");
const RATE = 16_000;

/** Rooms a learner might practise in: the survey's indoor places of home,
 *  work and school, by the place name in its file names. */
export const PRACTICE_ROOMS = ["Bedroom", "Bathroom", "Kitchen", "Livingroom", "LivingRoom", "Diningroom", "Office", "OfficeBathroom", "Hallway", "Stairwell", "Shower", "Classroom", "Car"];

/** A room's place name: h010_Livingroom_31txts.wav → Livingroom. */
export const placeOf = (file) => file.match(/^h\d+_([A-Za-z]+)_/)?.[1] ?? null;

/* ----------------------------------- signal ----------------------------------- */

function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar;
        im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar;
        im[i + k] += ai;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) (re[i] /= n), (im[i] /= n);
}

/** `x` played into the room `ir`, cut to x's own length (a recording stops
 *  when the speaker presses Stop; the tail past it is lost as it would be). */
export function convolve(x, ir) {
  let n = 1;
  while (n < x.length + ir.length) n <<= 1;
  const ar = new Float64Array(n);
  const ai = new Float64Array(n);
  const br = new Float64Array(n);
  const bi = new Float64Array(n);
  ar.set(x);
  br.set(ir);
  fft(ar, ai, false);
  fft(br, bi, false);
  for (let i = 0; i < n; i++) {
    const r = ar[i] * br[i] - ai[i] * bi[i];
    ai[i] = ar[i] * bi[i] + ai[i] * br[i];
    ar[i] = r;
  }
  fft(ar, ai, true);
  return Float32Array.from(ar.subarray(0, x.length));
}

/** The room's response from its direct sound on (what came before the
 *  loudest sample is the speaker's own pre-ringing), the direct sound 1. */
export function fromDirect(ir) {
  let at = 0;
  for (let i = 1; i < ir.length; i++) if (Math.abs(ir[i]) > Math.abs(ir[at])) at = i;
  const out = ir.slice(at);
  const g = 1 / Math.abs(out[0] || 1);
  return out.map((v) => v * g);
}

/** Reverberation time (T20, extended to 60 dB) by Schroeder's backward
 *  integration: the energy left after each moment, fitted from -5 to -25
 *  dB. Null when the response never falls that far. */
export function rt60(ir, rate = RATE) {
  const e = new Float64Array(ir.length);
  let sum = 0;
  for (let i = ir.length - 1; i >= 0; i--) e[i] = sum += ir[i] * ir[i];
  const db = (i) => 10 * Math.log10(e[i] / e[0]);
  let a = -1;
  let b = -1;
  for (let i = 0; i < e.length; i++) {
    if (a < 0 && db(i) <= -5) a = i;
    if (db(i) <= -25) {
      b = i;
      break;
    }
  }
  if (a < 0 || b <= a) return null;
  return ((b - a) / rate) * 3;
}

/** How fast the recording can fall silent: of every falling edge (a frame
 *  within 20 dB of the loudest and 25 dB over the floor, the next one 3 dB
 *  down), the shortest time to fall 15 dB, on 10 ms frames every 5 ms.
 *  Speech stops quickly at some edge in a dry room; a room's echo keeps
 *  every edge ringing, so even the quickest is slow. Null with fewer than
 *  two edges. A prototype (ld-ne0.10), measured here before the scorer
 *  uses it. */
export function quickestFallMs(x, rate = RATE) {
  const hop = Math.round(rate / 200);
  const n = Math.floor(x.length / hop) - 1;
  if (n < 3) return null;
  const db = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (let j = 0; j < 2 * hop; j++) e += x[i * hop + j] ** 2;
    db[i] = 10 * Math.log10(e / (2 * hop) + 1e-12);
  }
  const sorted = [...db].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)];
  const peak = sorted[sorted.length - 1];
  let best = Infinity;
  let edges = 0;
  for (let i = 1; i + 1 < n; i++) {
    if (db[i] < peak - 20 || db[i] < floor + 25 || !(db[i + 1] < db[i] - 3)) continue;
    let j = i;
    while (j < n && db[j] > db[i] - 15) j++;
    if (j >= n) continue;
    edges++;
    best = Math.min(best, ((j - i) * hop * 1000) / rate);
  }
  return edges >= 2 ? best : null;
}

/** The cut-offs tried: a recording whose quickest fall is this slow or
 *  slower has every verdict left unsure. */
export const FALL_CUTOFFS_MS = [80, 100, 120, 150, 200];

/** The rooms' buckets, by reverberation time. */
export const BUCKETS = [
  { key: "dry", title: "under 0.3 s", max: 0.3 },
  { key: "mid", title: "0.3 to 0.6 s", max: 0.6 },
  { key: "live", title: "0.6 s or more", max: Infinity },
];
export const bucketOf = (t) => BUCKETS.find((b) => t < b.max).key;

/* ------------------------------------ data ------------------------------------ */

function toWav16k(input, output) {
  execFileSync("afconvert", ["-f", "WAVE", "-d", "LEI16@16000", "-c", "1", input, output]);
}

function loadRooms() {
  if (!fs.existsSync(SURVEY)) throw new Error(`No survey audio in ${SURVEY}: unzip the MIT survey's Audio.zip into ${path.dirname(SURVEY)}`);
  const cache = path.join(ROOMS, ".ir16k");
  fs.mkdirSync(cache, { recursive: true });
  const rooms = [];
  for (const file of fs.readdirSync(SURVEY).filter((f) => f.endsWith(".wav")).sort()) {
    const place = placeOf(file);
    if (!PRACTICE_ROOMS.includes(place)) continue;
    const out = path.join(cache, file);
    if (!fs.existsSync(out)) toWav16k(path.join(SURVEY, file), out);
    const { samples } = parseWav(fs.readFileSync(out));
    const ir = fromDirect(samples);
    const t = rt60(ir);
    if (t === null) continue;
    rooms.push({ file, place, rt60: t, bucket: bucketOf(t), ir });
  }
  return rooms;
}

function loadClips() {
  const parsed = parseLabels(fs.readFileSync(path.join(REC_DIR, "labels.tsv"), "utf8"));
  const clips = [];
  for (const r of parsed.rows) {
    // The usual room only: a clip recorded where it echoes is that room
    // already.
    if (r.room) continue;
    let wav;
    try {
      wav = parseWav(fs.readFileSync(path.join(REC_DIR, r.file)));
    } catch {
      continue;
    }
    if (wav.sampleRate !== RATE) continue;
    const reply = path.join(REC_DIR, ".azure", `${r.file}.json`);
    const azure = fs.existsSync(reply) ? azurePronunciationResult(JSON.parse(fs.readFileSync(reply, "utf8"))) : null;
    const syllables = expectedSyllables(r.text, readCodePoints(r.text, "zh-CN"));
    clips.push({ ...r, speaker: findSpeaker(parsed.rows, r.speaker).name, samples: wav.samples, syllables, said: saidTones(r.said), azure: azure?.status === "Success" && azure.words.length ? azure : null });
  }
  return clips;
}

/* ----------------------------------- scoring ---------------------------------- */

/** Verdicts of one clip's samples: energy cuts, and Azure's timings when
 *  the clip has a reply. `range` is the speaker's, from their clean clips. */
function verdicts(clip, samples, range) {
  const track = trackPitch(samples, RATE);
  const local = (timings = null) => scoreTones({ samples, sampleRate: RATE, syllables: clip.syllables, timings, speaker: range, track });
  const energy = local().syllables.map((s) => s.verdict);
  const timed = clip.azure ? mergeAzure({ azure: clip.azure, syllables: clip.syllables, track, local }).syllables.map((s) => s.verdict) : null;
  return { energy, timed, track };
}

/** Which syllables count, and as what: "right" (said as the text has it) or
 *  "wrong" (said in another tone on purpose); neutral ones not at all. */
function sides(clip) {
  return clip.syllables.map((s, k) => {
    const said = clip.said?.[k] ?? null;
    if (s.expectedTone === 0 || said === 0) return null;
    return said !== null && !s.accept.includes(said) ? "wrong" : "right";
  });
}

function emptyTally() {
  return { right: { ok: 0, unsure: 0, off: 0 }, wrong: { ok: 0, unsure: 0, off: 0 }, newAlarms: 0, newWrongOks: 0, lostCatches: 0 };
}

/** One clip's verdicts in a room against its verdicts as recorded. */
function addTo(tally, side, clean, room) {
  side.forEach((who, k) => {
    if (!who || !room[k]) return;
    tally[who][room[k]]++;
    if (who === "right" && room[k] === "off" && clean[k] !== "off") tally.newAlarms++;
    if (who === "wrong" && room[k] === "ok" && clean[k] !== "ok") tally.newWrongOks++;
    if (who === "wrong" && clean[k] === "off" && room[k] !== "off") tally.lostCatches++;
  });
}

/* ------------------------------------- run ------------------------------------ */

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rooms = loadRooms();
  const clips = loadClips();
  if (!clips.length) {
    console.log(`No recordings in ${REC_DIR}. Run \`npm run pron:record\` first.`);
    process.exit(0);
  }
  const t0 = Date.now();
  // Each speaker's range from their own clips as recorded, as the app
  // reads a learner: the room's echo is in the clip scored, not the range.
  const ranges = new Map();
  const clean = new Map();
  for (const c of clips) clean.set(c, verdicts(c, c.samples, null));
  for (const c of clips) {
    const others = clips.filter((x) => x !== c && x.speaker === c.speaker).map((x) => clean.get(x).track);
    ranges.set(c, others.length ? speakerRange(others) : null);
  }
  for (const c of clips) clean.set(c, verdicts(c, c.samples, ranges.get(c)));

  const paths = ["energy", "timed"];
  const base = Object.fromEntries(paths.map((p) => [p, emptyTally()]));
  for (const c of clips)
    for (const p of paths) {
      const v = clean.get(c)[p];
      if (v) addTo(base[p], sides(c), v, v);
    }
  const byBucket = Object.fromEntries(BUCKETS.map((b) => [b.key, Object.fromEntries(paths.map((p) => [p, emptyTally()]))]));
  // With the check: a recording that falls silent too slowly has nothing
  // judged. Counted for the clips as recorded (what it costs) and in the
  // rooms (what it saves), per cut-off.
  const withCut = Object.fromEntries(FALL_CUTOFFS_MS.map((ms) => [ms, { clean: Object.fromEntries(paths.map((p) => [p, emptyTally()])), rooms: Object.fromEntries(BUCKETS.map((b) => [b.key, Object.fromEntries(paths.map((p) => [p, emptyTally()]))])), cleanHeld: 0, roomHeld: Object.fromEntries(BUCKETS.map((b) => [b.key, 0])) }]));
  const held = (v, fall, ms) => (fall !== null && fall >= ms ? v.map((x) => (x ? "unsure" : x)) : v);
  for (const c of clips) {
    const fall = quickestFallMs(c.samples);
    for (const ms of FALL_CUTOFFS_MS) {
      if (fall !== null && fall >= ms) withCut[ms].cleanHeld++;
      for (const p of paths) {
        const v = clean.get(c)[p];
        if (v) addTo(withCut[ms].clean[p], sides(c), v, held(v, fall, ms));
      }
    }
  }
  const byRoom = [];
  for (const room of rooms) {
    const t = Object.fromEntries(paths.map((p) => [p, emptyTally()]));
    for (const c of clips) {
      const wet = convolve(c.samples, room.ir);
      // The same loudness as recorded: the scorer's levels are relative,
      // but a clip pushed past full scale would clip.
      const peak = (a) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      const g = peak(c.samples) / (peak(wet) || 1);
      for (let i = 0; i < wet.length; i++) wet[i] *= g;
      const v = verdicts(c, wet, ranges.get(c));
      const fall = quickestFallMs(wet);
      for (const ms of FALL_CUTOFFS_MS) if (fall !== null && fall >= ms) withCut[ms].roomHeld[room.bucket]++;
      for (const p of paths) {
        if (!v[p] || !clean.get(c)[p]) continue;
        addTo(t[p], sides(c), clean.get(c)[p], v[p]);
        addTo(byBucket[room.bucket][p], sides(c), clean.get(c)[p], v[p]);
        for (const ms of FALL_CUTOFFS_MS) addTo(withCut[ms].rooms[room.bucket][p], sides(c), clean.get(c)[p], held(v[p], fall, ms));
      }
    }
    byRoom.push({ room, t });
  }

  const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "–");
  const cell = (t) => {
    const nr = t.right.ok + t.right.unsure + t.right.off;
    const nw = t.wrong.ok + t.wrong.unsure + t.wrong.off;
    return `${t.right.off} of ${nr} (${pct(t.right.off, nr)}) / ${t.wrong.ok} of ${nw} (${pct(t.wrong.ok, nw)}) / ${t.wrong.off} of ${nw} caught / ${t.right.unsure + t.wrong.unsure} unsure`;
  };
  const lines = [];
  const p = (s = "") => lines.push(s);
  p("# Real rooms on real recordings (ld-ne0.10)");
  p();
  p(`${clips.length} clips (${[...new Set(clips.map((c) => c.speaker))].join(", ")}; usual room), each played into ${rooms.length} rooms of the MIT impulse response survey (Traer & McDermott 2016, CC BY 4.0): ${PRACTICE_ROOMS.join(", ")}. ${((Date.now() - t0) / 1000).toFixed(0)} s.`);
  p();
  p("Each cell: right syllables flagged off (false alarms) / wrong-on-purpose syllables passed as ok (wrong oks) / wrong ones caught / verdicts left unsure. \"New\" counts only verdicts that differ from the same clip as recorded.");
  p();
  p("| Rooms | Rooms | Energy cuts | New alarms / new wrong oks / catches lost | Azure's timings | New alarms / new wrong oks / catches lost |");
  p("| --- | --- | --- | --- | --- | --- |");
  p(`| As recorded | – | ${cell(base.energy)} | – | ${cell(base.timed)} | – |`);
  for (const b of BUCKETS) {
    const n = rooms.filter((r) => r.bucket === b.key).length;
    const t = byBucket[b.key];
    p(`| RT60 ${b.title} | ${n} | ${n ? cell(t.energy) : "–"} | ${t.energy.newAlarms} / ${t.energy.newWrongOks} / ${t.energy.lostCatches} | ${n ? cell(t.timed) : "–"} | ${t.timed.newAlarms} / ${t.timed.newWrongOks} / ${t.timed.lostCatches} |`);
  }
  p();
  p("## The check: a recording that falls silent too slowly is not judged");
  p();
  p(`The quickest 15 dB fall at any edge of the recording (quickestFallMs); at or over the cut-off every verdict is left unsure. Clips held: of the ${clips.length} as recorded, and of the clips in each bucket's rooms. Then false alarms / wrong oks / wrong ones caught / right ones ok, energy cuts then Azure's timings.`);
  p();
  p("| Cut-off | Held as recorded | Held: RT60 < 0.3 / 0.3–0.6 / ≥ 0.6 s | As recorded (energy) | Rooms, all (energy) | As recorded (timings) | Rooms, all (timings) |");
  p("| --- | --- | --- | --- | --- | --- | --- |");
  const sum = (byB, path) => {
    const t = emptyTally();
    for (const b of BUCKETS) for (const side of ["right", "wrong"]) for (const v of ["ok", "unsure", "off"]) t[side][v] += byB[b.key][path][side][v];
    return t;
  };
  const short = (t) => `${t.right.off} / ${t.wrong.ok} / ${t.wrong.off} / ${t.right.ok}`;
  const nIn = (b) => rooms.filter((r) => r.bucket === b.key).length * clips.length;
  p(`| none | 0 | 0 / 0 / 0 | ${short(base.energy)} | ${short(sum(byBucket, "energy"))} | ${short(base.timed)} | ${short(sum(byBucket, "timed"))} |`);
  for (const ms of FALL_CUTOFFS_MS) {
    const w = withCut[ms];
    p(`| ${ms} ms | ${w.cleanHeld} | ${BUCKETS.map((b) => pct(w.roomHeld[b.key], nIn(b))).join(" / ")} | ${short(w.clean.energy)} | ${short(sum(w.rooms, "energy"))} | ${short(w.clean.timed)} | ${short(sum(w.rooms, "timed"))} |`);
  }
  p();
  p("## By room");
  p();
  p("| Room | Place | RT60 | Energy: new alarms / new wrong oks | Timings: new alarms / new wrong oks |");
  p("| --- | --- | --- | --- | --- |");
  for (const { room, t } of byRoom.sort((a, b) => a.room.rt60 - b.room.rt60)) p(`| ${room.file} | ${room.place} | ${room.rt60.toFixed(2)} s | ${t.energy.newAlarms} / ${t.energy.newWrongOks} | ${t.timed.newAlarms} / ${t.timed.newWrongOks} |`);
  const report = lines.join("\n") + "\n";
  // The report names speakers: 0600 even when an older, wider file is there
  // (writeFileSync's mode applies only to a new file).
  const out = path.join(ROOMS, "report.md");
  fs.writeFileSync(out, report, { mode: 0o600 });
  fs.chmodSync(out, 0o600);
  console.log(lines.slice(0, lines.indexOf("## By room")).join("\n"));
  console.log(`\nThe rest, room by room: ${path.join(ROOMS, "report.md")}`);
}
