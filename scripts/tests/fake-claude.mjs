// A stand-in `claude` for the HTTP tests of the voice turn: put first on
// PATH, it answers with the text in `reply` after `delay` ms (both files,
// read on every run, so a test can change them) and appends a mark to `ran`
// per run. The last run's argv is kept too (`lastArgs()`), so a test can
// read the prompt it was given. Nothing real is spawned and no provider is reachable. Not a test
// itself (the npm glob is *.test.mjs).
//
// A post-session extraction call (its system prompt is the recap's) is
// answered from its own files instead, so a voice test's run count never
// includes the recap that ending a conversation starts: an empty recap by
// default, `recap(text, delay)` to change it, "!fail" to exit 1 the way a
// failed CLI run does, and `recapRuns()` counts them. A cloze generation
// call (Practice's fill the gap) likewise: `cloze(text, delay)`,
// `clozeRuns()`, `clozeArgs()`; by default `{"items": []}`. History's daily
// digest likewise: `digest(text, delay)`, `digestRuns()`, `digestArgs()`.
// A kids session's background reading check (ld-0mn) likewise:
// `readings(text, delay)`, `readingRuns()`, `readingArgs()`; by default
// `{"readings": []}`.
//
//   const fake = fakeClaude();
//   before(() => fake.install());  after(() => fake.restore());
//   fake.answer("NARRATOR-F: Hola.", 400);  fake.runs();
//   fake.answers(["LOOKUP: market", "NARRATOR-F: Hola."]);  // one per run, the last repeating
//   fake.argsLog();  // every non-recap run's argv since the last answer()/answers()
//   fake.recap(JSON.stringify({ summary: "…", keep: [], events: [], corrections: [] }));  fake.recapRuns();
//   fake.mcpConfig();  // the last non-recap run's --mcp-config file, parsed (the server deletes it after the run)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const EMPTY_RECAP = JSON.stringify({ summary: "", keep: [], events: [], corrections: [] });

export function fakeClaude() {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-fake-claude-"));
  const files = {
    reply: path.join(bin, "reply.txt"),
    delay: path.join(bin, "delay.txt"),
    ran: path.join(bin, "ran"),
    args: path.join(bin, "args.json"),
    recap: path.join(bin, "recap.txt"),
    recapDelay: path.join(bin, "recap-delay.txt"),
    recapRan: path.join(bin, "recap-ran"),
    recapArgs: path.join(bin, "recap-args.json"),
    digest: path.join(bin, "digest.txt"),
    digestDelay: path.join(bin, "digest-delay.txt"),
    digestRan: path.join(bin, "digest-ran"),
    digestArgs: path.join(bin, "digest-args.json"),
    cloze: path.join(bin, "cloze.txt"),
    clozeDelay: path.join(bin, "cloze-delay.txt"),
    clozeRan: path.join(bin, "cloze-ran"),
    clozeArgs: path.join(bin, "cloze-args.json"),
    picture: path.join(bin, "picture.txt"),
    pictureHold: path.join(bin, "picture-hold"),
    pictureDelay: path.join(bin, "picture-delay.txt"),
    pictureRan: path.join(bin, "picture-ran"),
    pictureArgs: path.join(bin, "picture-args.json"),
    readings: path.join(bin, "readings.txt"),
    readingsDelay: path.join(bin, "readings-delay.txt"),
    readingsRan: path.join(bin, "readings-ran"),
    readingsArgs: path.join(bin, "readings-args.json"),
    poolWords: path.join(bin, "pool-words.txt"),
    poolWordsDelay: path.join(bin, "pool-words-delay.txt"),
    poolWordsRan: path.join(bin, "pool-words-ran"),
    poolWordsArgs: path.join(bin, "pool-words-args.json"),
    kidsCheck: path.join(bin, "kids-check.txt"),
    kidsCheckDelay: path.join(bin, "kids-check-delay.txt"),
    kidsCheckRan: path.join(bin, "kids-check-ran"),
    kidsCheckArgs: path.join(bin, "kids-check-args.json"),
    replies: path.join(bin, "replies.json"),
    argsLog: path.join(bin, "args.jsonl"),
    mcp: path.join(bin, "mcp.json"),
  };
  fs.writeFileSync(
    path.join(bin, "claude"),
    `#!/usr/bin/env node
const fs = require("fs");
const files = ${JSON.stringify(files)};
const args = process.argv.slice(2);
// A recap or a cloze generation call is a side channel with its own files.
const side = args.some((a) => a.startsWith("You review one finished practice session"))
  ? "recap"
  : args.some((a) => a.startsWith("You write fill-in-the-blank practice sentences"))
    ? "cloze"
    : args.some((a) => a.startsWith("You write a short weekly progress note"))
      ? "digest"
      : args.some((a) => a.startsWith("You decide which words can be shown as a picture"))
        ? "picture"
        : args.some((a) => a.startsWith("You read Mandarin words in context"))
          ? "readings"
          : args.some((a) => a.startsWith("You name pictures in many languages"))
            ? "poolWords"
            : args.some((a) => a.startsWith("You decide whether picture words are right for a young child"))
              ? "kidsCheck"
              : null;
fs.writeFileSync(side ? files[side + "Args"] : files.args, JSON.stringify(args));
if (!side) fs.appendFileSync(files.argsLog, JSON.stringify(args) + "\\n");
const mcpAt = args.indexOf("--mcp-config");
if (!side && mcpAt >= 0) fs.copyFileSync(args[mcpAt + 1], files.mcp);
let text = fs.readFileSync(side ? files[side] : files.reply, "utf8");
// The word game's picturable check, "!auto": every numbered word in the
// prompt is picturable ("a picture of <meaning>") unless its meaning says
// hello, thanks or please; one whose meaning is a word of an offered stock
// picture ("Stock pictures:" lines, "<id>: <words>") also names that id.
// "!auto-stock=<id>": the same, but every picturable word names <id> (a
// made-up one, say). "!auto-look": the same, and a word drawn (no stock)
// whose meaning is in an offered look-alike group's line ("Look-alike
// groups:", "<id>: <descriptions>") names that group as "looksLike".
if (side === "picture" && text.startsWith("!auto")) {
  const forced = text.startsWith("!auto-stock=") ? text.slice("!auto-stock=".length) : null;
  const look = text.startsWith("!auto-look");
  const [prompt, groupPart = ""] = (args.find((a) => a.startsWith("Words:")) || "").split("\\n\\nLook-alike groups:\\n");
  const groups = groupPart.split("\\n").filter(Boolean).map((line) => line.split(": "));
  const [wordPart, stockPart = ""] = prompt.split("\\n\\nStock pictures:\\n");
  const stock = new Map();
  for (const line of stockPart.split("\\n").filter(Boolean)) {
    const [id, words] = line.split(": ");
    for (const w of (words || "").split(", ")) if (!stock.has(w)) stock.set(w, id); // the first listed (the file's before shared drawings)
  }
  const words = wordPart.split("\\n").slice(1);
  text = JSON.stringify({
    items: words.map((line, i) => {
      const meaning = line.split(" — ")[1] || "";
      const no = /hello|thank|please/i.test(meaning);
      const id = forced ?? stock.get(meaning.toLowerCase().replace(/^the /, ""));
      const like = look && !no && !id ? groups.find(([, shows]) => new RegExp("\\\\b" + meaning.toLowerCase() + "\\\\b").test(shows || ""))?.[0] : undefined;
      return { n: i + 1, picturable: !no, description: no ? null : "a picture of " + meaning, ...(!no ? { kidsSafe: !/beer|wine/i.test(meaning) } : {}), ...(!no && id ? { stock: id } : {}), ...(like ? { looksLike: like } : {}) };
    }),
  });
}
// The picture pool's naming call, "!auto": every picture named in every
// language, each word made of its key's script and the picture's number
// (so it passes the script check and no two pictures share a word), level
// A1 unless its English words say "passport" (B1).
if (side === "poolWords" && text.startsWith("!auto")) {
  const prompt = args.find((a) => a.startsWith("Pictures:")) || "";
  const BASE = { ru: 0x0430, el: 0x03b1, ar: 0x0628, hi: 0x0915, ja: 0x3042, ko: 0xac00, zh: 0x4e00 };
  const KEYS = ["en", "es", "fr", "de", "it", "pt", "nl", "sv", "ru", "el", "ar", "hi", "ja", "ko", "zh-CN", "zh-TW", "zh-HK"];
  const letters = (n) => String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + Math.floor(n / 26) % 26);
  const items = prompt.split("\\n").slice(1).filter(Boolean).map((line, i) => {
    const id = line.replace(/^\\d+\\. /, "").split(": ")[0];
    const n = id.split("").reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 600, 7);
    const words = {};
    for (const k of KEYS) {
      const base = BASE[k.split("-")[0]];
      words[k] = base ? String.fromCharCode(base + (n % 20)) + String.fromCharCode(base + Math.floor(n / 20) % 20) + (k.startsWith("zh") ? "" : "") : k + " " + letters(n) + letters(i);
    }
    return { id, level: /passport/.test(line) ? "B1" : "A1", words };
  });
  text = JSON.stringify({ items });
}
// The shared drawings' kids check, "!auto": fine unless the line says beer or wine.
if (side === "kidsCheck" && text.startsWith("!auto")) {
  const prompt = args.find((a) => a.startsWith("Pictures:")) || "";
  text = JSON.stringify({ items: prompt.split("\\n").slice(1).filter(Boolean).map((line, i) => ({ n: i + 1, kidsSafe: !/beer|wine/i.test(line) })) });
}
// A sequence (answers()): the nth run since it was set takes the nth reply.
if (!side && fs.existsSync(files.replies)) {
  const list = JSON.parse(fs.readFileSync(files.replies, "utf8"));
  const n = fs.readFileSync(files.argsLog, "utf8").split("\\n").filter(Boolean).length;
  text = list[Math.min(n, list.length) - 1];
}
const delay = Number(fs.readFileSync(side ? files[side + "Delay"] : files.delay, "utf8")) || 0;
// Counted only once its reply and delay are read: a test that waits for
// runs() then sets the next answer must not change this one's (ld-btw).
fs.appendFileSync(side ? files[side + "Ran"] : files.ran, "x");
const answer = () => {
  if (text === "!fail") {
    process.stderr.write("something broke");
    process.exit(1);
  }
  process.stdout.write(JSON.stringify({ type: "result", result: text, duration_ms: 1234, total_cost_usd: 0.0125, usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 7 } }));
};
// Held until released (holdPicture), however slow the machine.
const go = () => (side && files[side + "Hold"] && fs.existsSync(files[side + "Hold"]) ? setTimeout(go, 20) : answer());
setTimeout(go, delay);
`,
    { mode: 0o755 },
  );
  const savedPath = process.env.PATH;
  const count = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").length : 0);
  const self = {
    answer(text, delay = 0) {
      fs.writeFileSync(files.reply, text);
      fs.writeFileSync(files.delay, String(delay));
      fs.rmSync(files.replies, { force: true });
      fs.rmSync(files.argsLog, { force: true });
    },
    /** One reply per run from now on, in order; the last repeats. */
    answers(list, delay = 0) {
      self.answer(list[list.length - 1], delay);
      fs.writeFileSync(files.replies, JSON.stringify(list));
    },
    /** The argv of every non-recap run since the last answer()/answers(). */
    argsLog: () => (fs.existsSync(files.argsLog) ? fs.readFileSync(files.argsLog, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []),
    runs: () => count(files.ran),
    /** The next extraction calls' reply (a JSON string, or "!fail"). */
    recap(text, delay = 0) {
      fs.writeFileSync(files.recap, text);
      fs.writeFileSync(files.recapDelay, String(delay));
    },
    recapRuns: () => count(files.recapRan),
    /** The next cloze generation calls' reply (a JSON string, or "!fail"). */
    cloze(text, delay = 0) {
      fs.writeFileSync(files.cloze, text);
      fs.writeFileSync(files.clozeDelay, String(delay));
    },
    clozeRuns: () => count(files.clozeRan),
    /** The next picturable checks' reply (the kids word game): a JSON
     *  string, "!fail", or "!auto" (the default: each word picturable but
     *  hello, thanks and please). */
    picture(text, delay = 0) {
      fs.writeFileSync(files.picture, text);
      fs.writeFileSync(files.pictureDelay, String(delay));
    },
    /** Hold the picturable checks back until the returned function is called. */
    holdPicture() {
      fs.writeFileSync(files.pictureHold, "");
      return () => fs.rmSync(files.pictureHold, { force: true });
    },
    pictureRuns: () => count(files.pictureRan),
    /** The argv of the last picturable check. */
    pictureArgs: () => (fs.existsSync(files.pictureArgs) ? JSON.parse(fs.readFileSync(files.pictureArgs, "utf8")) : null),
    /** The next digest calls' reply (History's weekly note), or "!fail". */
    digest(text, delay = 0) {
      fs.writeFileSync(files.digest, text);
      fs.writeFileSync(files.digestDelay, String(delay));
    },
    digestRuns: () => count(files.digestRan),
    /** The next background reading checks' reply (a JSON string, or "!fail"). */
    readings(text, delay = 0) {
      fs.writeFileSync(files.readings, text);
      fs.writeFileSync(files.readingsDelay, String(delay));
    },
    readingRuns: () => count(files.readingsRan),
    /** The picture pool's naming calls: a JSON string, "!fail", or "!auto" (the default). */
    poolWords(text, delay = 0) {
      fs.writeFileSync(files.poolWords, text);
      fs.writeFileSync(files.poolWordsDelay, String(delay));
    },
    poolWordsRuns: () => count(files.poolWordsRan),
    poolWordsArgs: () => (fs.existsSync(files.poolWordsArgs) ? JSON.parse(fs.readFileSync(files.poolWordsArgs, "utf8")) : null),
    /** The shared drawings' kids checks: a JSON string, "!fail", or "!auto" (the default). */
    kidsCheck(text, delay = 0) {
      fs.writeFileSync(files.kidsCheck, text);
      fs.writeFileSync(files.kidsCheckDelay, String(delay));
    },
    kidsCheckRuns: () => count(files.kidsCheckRan),
    /** The argv of the last reading check. */
    readingArgs: () => (fs.existsSync(files.readingsArgs) ? JSON.parse(fs.readFileSync(files.readingsArgs, "utf8")) : null),
    /** The argv of the last digest call. */
    digestArgs: () => (fs.existsSync(files.digestArgs) ? JSON.parse(fs.readFileSync(files.digestArgs, "utf8")) : null),
    /** The argv of the last cloze generation call. */
    clozeArgs: () => (fs.existsSync(files.clozeArgs) ? JSON.parse(fs.readFileSync(files.clozeArgs, "utf8")) : null),
    /** The argv of the last extraction call. */
    recapArgs: () => (fs.existsSync(files.recapArgs) ? JSON.parse(fs.readFileSync(files.recapArgs, "utf8")) : null),
    /** The argv of the last run that wasn't a recap (no "claude"), or null before any. */
    lastArgs: () => (fs.existsSync(files.args) ? JSON.parse(fs.readFileSync(files.args, "utf8")) : null),
    /** The last non-recap run's --mcp-config file, parsed, or null. */
    mcpConfig: () => (fs.existsSync(files.mcp) ? JSON.parse(fs.readFileSync(files.mcp, "utf8")) : null),
    install() {
      process.env.PATH = `${bin}${path.delimiter}${savedPath}`;
    },
    restore() {
      process.env.PATH = savedPath;
      fs.rmSync(bin, { recursive: true, force: true });
    },
  };
  self.answer("NARRATOR-F: Hola.");
  self.recap(EMPTY_RECAP);
  self.cloze(JSON.stringify({ items: [] }));
  self.picture("!auto");
  self.digest(JSON.stringify({ digest: "You practised a lot this week." }));
  self.readings(JSON.stringify({ readings: [] }));
  self.poolWords("!auto");
  self.kidsCheck("!auto");
  return self;
}
