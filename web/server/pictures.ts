import { randomUUID } from "node:crypto";
import { nativeOf } from "../../scripts/db/accounts.ts";
import fs from "node:fs";
import os from "node:os";
import type { IncomingMessage, ServerResponse } from "node:http";
import { failureHint, startClaude } from "../../scripts/claude.mjs";
import { languageProfileOwner, listLearners } from "../../scripts/db/accounts.ts";
import type { LanguageProfileRef } from "../../scripts/db/owned.ts";
import {
  changePicture, drawAnyway, markFailed, markNone, markReady, noneRechecked, pictureById, pictureCallDone, pictureCallStarted, pictureCallsSince, pictureFileInUse, pictureOf, pictureRows, requestRestyle,
  restyleDone, restyleDropped, restyleToDraw, restyleToStock, storeVerdict,
  type PictureRow, type StockPointer,
} from "../../scripts/db/pictures.ts";
import { EDITED, PracticeError, practiceCandidates, practiceCard, recordAnswer } from "../../scripts/db/practice.ts";
import { isUuid } from "../../scripts/phrases.mjs";
import { loadPictureStock } from "../../scripts/content.mjs";
import { deletePicture, newPictureKey, readPicture, readStockPicture, stockDir, stockDrawnAt, stockPicture, stockVersion, writePicture } from "../../scripts/picture-store.mjs";
import { adultsOverrides, stockList } from "./stockPictures.ts";
import { REPORT_REASONS, addPictureReport, mayReport, type ReportReason } from "../../scripts/db/pictureReports.ts";
import {
  JUDGE_BATCH, MIN_PICTURED, PICTURE_DAILY_IMAGES, PICTURE_DAILY_JUDGES, PICTURE_THEME, currentThemes, drawnTheme, gameRounds, grownUpDescription, isCurrent, isRound, judgePrompt, lookAlikeGroups, ownLookAlike, parseJudgeReply,
  pictureBank, pictureKey, picturePrompt, pictureWork, readGameAnswer, recheckTargets, restyleTargets, roundChoices, mergeStock, stockForMode, stockKey,
} from "../../scripts/pictures.mjs";
import { cardVersion, phraseRevision } from "../../scripts/practice.mjs";
import type { GameAnswerReply, GameStartReply, GameStatusReply, PhrasePicture, PhrasePictureReply, PictureStatus, RecheckReply, RestyleReply, WordPictureItem, WordPicturesReply } from "../shared/game.ts";
import { learnerMode, type LearnerCtx } from "./auth.ts";
import { rawDb } from "./db.ts";
import { ImageFailed, ImageRefused, imageProvider, type DrawnImage } from "./imageProvider.ts";
import { BackgroundBusy, backgroundSlotWhenFree, type SlotWait } from "./paid.ts";
import { audioNote, audioProblem, nativeLocale, phraseClip, targetLocale, wordClip } from "./practice.ts";
import { fillPoolWords, isPoolPhraseId, poolFor, shareDrawings, unshareFile } from "./picturePool.ts";
import { adoptPoolWord } from "../../scripts/db/picturePool.ts";
import { POOL_LEVELS, levelCap, readPoolLevel, sharedConceptId } from "../../scripts/picture-pool.mjs";
import { localeFor } from "../../scripts/voice.mjs";
import { mandarinLocale, settledForKids } from "./readings.ts";
import { HttpError, methodNotAllowed, readJsonBody, sendJson, subPath } from "./sse.ts";

// The word game and its pictures (docs/DATA.md §Kids word game). A learner
// hears a word of the language they learn and taps the matching picture;
// each tap is a quiet review of the word's `listen` card (the same FSRS
// write adult Practice makes). A child sees stars and cheers, never a
// score; an adult plays it as Practice's Pictures mode (ld-318), and only
// an adult's answer reply names the word and its meaning. The game plays
// the learner's own pictured words and then the shared picture pool's, in
// their language and up to a level (ld-ec9, picturePool.ts; gameWords).
//
//   GET  /api/game                          the pictures' status (no call starts)
//   POST /api/game/start                    {level?}: a game's rounds from ready pictures, own and pool; tops up missing ones in the background
//   POST /api/game/answer                   {phraseId, version, revision, submitId, pictureId, durationMs?, tz?} → {right, pictureId, replayed}
//   GET  /api/game/audio/:phraseId          the word said (Practice's phrase audio and its cache)
//   GET  /api/game/pictures/:id/:file       a picture (immutable: a redraw is a new file, so a new URL)
//
// The grown-up's side, from the Library's Phrase bank and the menu's
// Picture library (never inside the game, where a child could press it):
//
//   GET  /api/pictures                      the status
//   GET  /api/pictures/words                every current word picture of the language, newest first
//   POST /api/pictures/fill                 draw pictures for the words waiting (the backlog)
//   GET  /api/pictures/phrase/:id           a word's picture
//   POST /api/pictures/phrase/:id/remove    out of the game, file deleted
//   POST /api/pictures/phrase/:id/redraw    {reason?, show?, seen?}: drawn again, `show` its new description; a shared picture with a reason is reported (ld-ur3); `seen` the file looked at, else 409 (ld-71p)
//   POST /api/pictures/phrase/:id/draw      {description?}: a word judged "no clear picture" drawn anyway
//   POST /api/pictures/recheck              Check again for a shared picture: `none` words judged before the newest stock picture (ld-30r)
//   POST /api/pictures/restyle              Redraw all in the current style (every picture not in PICTURE_THEME)
//
// All mounted with wrap's `learner: true`, for kids and adult learners
// alike; a kids learner's Practice routes stay a 403 (practice.ts). The
// kids menu has no Picture library, but these routes stay reachable by a
// kids learner's session (the Phrase bank uses them).
//
// Pictures are made ahead of play, in the background, by one run per
// language profile at a time:
//  - triggers: a session's end, kids or adult (after its recap, extraction.ts, so its
//    words are in the bank), the grown-up's Draw pictures or Redraw, and a
//    game's start (a top-up: the game is built from ready pictures only and
//    never waits). Never a poll, a count or a page load;
//  - first the picturable check: one tool-less claude call (Haiku, the
//    graders' model) per JUDGE_BATCH words with no verdict for their words
//    and meaning as they are; the verdict is stored once (`none` words are
//    left out of the game);
//    The check is offered the shared stock pictures drawn in the current
//    theme (content/pictures.yaml, picture-stock.mjs): a word it matches to
//    one is ready at once, pointing at that file, with no image call and
//    nothing in the image ledger;
//  - then one image per picturable word, newest words first, through the
//    image provider (imageProvider.ts) with the theme's style prompt and
//    the description as cleaned data; kept on disk (picture-store.mjs),
//    recorded with the theme it was drawn in, and never drawn again unless
//    a grown-up asks;
//  - then a grown-up's Redraw all in the current style, if one waits: each
//    picture not in the theme is matched to a stock picture if one fits
//    (one check per batch), else drawn again; its old picture stays in the
//    game until the new one is stored;
//  - each call in the user's background paid slot (paid.ts, apart from
//    audio and transcription), waited for while something else has it
//    (SLOT_WAIT, holding nothing meanwhile; past that the run stops and the
//    next trigger carries on), entered in the ledger (picture_calls) as it
//    starts, the cap counted again just before; at most PICTURE_DAILY_IMAGES images and PICTURE_DAILY_JUDGES
//    checks per language in any 24 hours, counted from the ledger (a
//    failure counts, a restart doesn't reset it). Words past the cap wait
//    for the next trigger after the window frees up;
//  - a refusal (the provider's moderation) is `failed`, never retried by
//    itself; any other failure (network, a limit, a bad key, the CLI)
//    stops the run, leaves the word pending and waits RETRY_AFTER_MS.

/** The picturable check: a yes/no and a short description per word. */
const JUDGE_MODEL = "claude-haiku-5-5";
const JUDGE_TIMEOUT_SEC = 90;
export const RETRY_AFTER_MS = 10 * 60_000;
const DAY_MS = 86_400_000;
/** How long a call waits for the user's background slot (cloze writing has
 *  it, or another language's pictures) before the run stops: a couple of
 *  cloze calls' worth. Mutable for the tests. */
export const SLOT_WAIT: SlotWait = { maxMs: 120_000, everyMs: 2_000 };

/** The run going on per language profile. */
const filling = new Map<string, Promise<void>>();
/** Per language profile: when a run may start again after a failure. */
const retryAt = new Map<string, number>();
/** Per word (picture row and words): its failed draws in a row whose fault
 *  was the word's own (ImageFailed.perWord). In memory, not in the row or
 *  the ledger (no migration for it): a restart gives a word two more
 *  tries, which the daily cap still bounds. */
const wordFailures = new Map<string, number>();
/** Per language profile: the words a grown-up asked to have checked again
 *  for a shared picture (ld-30r), until the run has asked. In memory (the
 *  row can't say so: `restyle` is for ready rows only, by constraint); a
 *  restart forgets the request, and the button is still there. */
const rechecks = new Map<string, Set<string>>();
/** After this many in a row, a word is given up like a refusal (`failed`;
 *  Draw again by hand still works), so one bad word doesn't stay first in
 *  the work list spending a ledger row every retry. */
export const PICTURE_WORD_FAILURES = 2;

/** Resolves when every run started so far has finished (the tests). */
export async function settlePictureFills(): Promise<void> {
  while (filling.size) await Promise.allSettled([...filling.values()]);
}

/** Forget the in-memory backoff (the tests: a restart). */
export function resetPictureMemory(what: "all" | "backoff" = "all"): void {
  retryAt.clear();
  // "backoff": only the 10-minute wait, as if it had passed (the tests of
  // a word failing twice in a row).
  if (what === "all") wordFailures.clear();
  if (what === "all") rechecks.clear();
}

const profileOf = (ctx: LearnerCtx): LanguageProfileRef => ({ id: ctx.language.id, learnerId: ctx.language.learnerId });
const since = () => new Date(Date.now() - DAY_MS);

/** The words the game may play for this learner: the language's practice
 *  candidates, and for a kids learner of Mandarin only those whose every
 *  reading is settled (readings.ts settledForKids, ld-0mn): a word the
 *  reader is still guessing waits for the in-session check, the recap, the
 *  grown-up or an admin before a child hears and learns it. Pictures are
 *  still drawn for it meanwhile (the background work reads every word). */
async function gameCandidates(profile: LanguageProfileRef, mode: string, language: { targetLanguage: string; targetVariant: string }) {
  return settledForKids(profile, mode === "kids", mandarinLocale(language), await practiceCandidates(rawDb(), profile));
}

/** The level the pool reaches for this learner unless the game asks for
 *  another (picture-pool.mjs levelCap: the profile's level; a kids
 *  learner's A1, or A2 at Chatty). */
const defaultCap = (ctx: LearnerCtx) => levelCap(ctx.learner.mode, ctx.language.level);
/** The cap an answer, an audio or a picture request looks a pool word up
 *  in: for an adult the widest (the round may have been drawn at any level
 *  the picker offers); for a kids learner, who has no picker, their own. */
const lookupCap = (ctx: LearnerCtx) => (ctx.learner.mode === "kids" ? defaultCap(ctx) : POOL_LEVELS[POOL_LEVELS.length - 1]);

/**
 * What the game plays for this learner (ld-ec9): their own words with a
 * picture (gameCandidates, the rows as playable shows them) and the shared
 * picture pool's words for their language up to `cap` (picturePool.ts
 * poolFor: virtual words, each pointing at a stock picture, never doubling
 * a word of theirs). A kids learner of Mandarin gets only words whose
 * reading is settled, the pool's included (settledForKids, ld-0mn).
 * `own`: how many of the words are the learner's own (with a picture).
 */
async function gameWords(ctx: LearnerCtx, cap: string) {
  const profile = profileOf(ctx);
  const mode = ctx.learner.mode;
  const [mine, all] = await Promise.all([practiceCandidates(rawDb(), profile), pictureRows(rawDb(), profile)]);
  const pool = await poolFor({ profile, mode, locale: targetLocale(ctx), nativeLocale: nativeLocale(ctx), cap, ownRows: all });
  const phrases = await settledForKids(profile, mode === "kids", mandarinLocale(ctx.language), [...mine, ...pool.phrases]);
  const rows = new Map<string, PictureRow & { group?: string | null }>([...(await playable(all, mode)), ...(pool.rows as Map<string, PictureRow & { group?: string | null }>)]);
  const poolPlayable = phrases.filter((p) => p.pool).length;
  return { phrases, rows, byLevel: pool.byLevel, pool: poolPlayable, heldForReading: mine.length + pool.phrases.length - phrases.length };
}

/** What a run needs to know about the language it fills. */
interface FillTarget {
  profile: LanguageProfileRef;
  /** Whose paid slot the run waits for. */
  userId: string;
  /** Whose learners' names keep a picture out of the pool (ld-f85). */
  familyId: string;
  targetLanguage: string;
  nativeLanguage: string;
  /** The learner's mode: a kids learner is never offered an `adults` stock
   *  concept (pictures.mjs stockForMode). */
  mode: string;
  /** The target's BCP-47 locale ("" when unknown): the key a shared
   *  drawing's own word is stored under (picturePool.ts shareDrawings). */
  locale: string;
}

const targetOf = (ctx: LearnerCtx): FillTarget => ({
  mode: ctx.learner.mode,
  profile: profileOf(ctx),
  userId: ctx.user.id,
  familyId: ctx.family.id,
  targetLanguage: ctx.language.targetVariant || ctx.language.targetLanguage || "the target language",
  nativeLanguage: nativeOf(ctx.learner, ctx.language) || "English",
  locale: targetLocale(ctx),
});

/* ---------------------------------- stock ---------------------------------- */

/** A stock concept as the check is offered it. */
type StockConcept = { id: string; description: string; words: string[]; group?: string; adults?: true };

/** The stock concepts drawn in the current theme that a learner of `mode`
 *  may be offered: the only ones the check sees (a concept with no file
 *  yet gets a drawing of its own; an `adults` one never reaches a kids
 *  learner, so it is never matched for one). The list is
 *  content/pictures.yaml's merged with the ones an admin added from the
 *  picture library page (stockPictures.ts, pictures.mjs mergeStock). Never
 *  throws: a broken list is no stock (logged), not a failed run.
 *  With the learner's `rows`, their own shared drawings are left out
 *  (ld-ec9): matching a word to a copy of its own picture would only make
 *  a stock pointer of it, and Redraw would then unshare what it points at. */
async function stockOffer(mode: string, rows?: Map<string, PictureRow>): Promise<StockConcept[]> {
  try {
    const own = new Set([...(rows?.values() ?? [])].filter((r) => r.file && !r.stockId).map((r) => sharedConceptId(r.file!)));
    return stockForMode((await stockList()).filter((c) => c.drawn && !own.has(c.id)), mode);
  } catch (e) {
    console.warn("[lingo-dojo] pictures: the stock list couldn't be read:", String((e as Error)?.message || e));
    return [];
  }
}

/** A look-alike group as the check is offered it (pictures.mjs lookAlikeGroups). */
type LookAlikeGroup = { id: string; shows: string[] };

/** The look-alike groups the picturable check may name for a word it will
 *  draw (ld-44x): every group in the merged stock list, drawn or not (a
 *  group is about what the pictures look like), as a learner of `mode`
 *  sees the list. Never throws: none then, and the description's words
 *  decide (pictures.mjs ownLookAlike). */
async function groupOffer(mode: string): Promise<LookAlikeGroup[]> {
  try {
    return lookAlikeGroups(stockForMode(await stockList(), mode));
  } catch (e) {
    console.warn("[lingo-dojo] pictures: the look-alike groups couldn't be read:", String((e as Error)?.message || e));
    return [];
  }
}

/** Whether any stock picture is drawn in the current theme, read from the
 *  folder alone (no list, no database): the quick, synchronous guard that
 *  lets a run start with no image key. The run itself is offered only the
 *  listed concepts a learner of its mode may have (stockOffer). */
function anyStockDrawn(): boolean {
  try {
    return fs.readdirSync(stockDir(PICTURE_THEME.id)).some((f) => !f.startsWith("."));
  } catch {
    return false;
  }
}

/** Every stock concept by id (drawn or not), from the merged list
 *  (content/pictures.yaml and the ones added from the picture library), for
 *  the game's rules: its look-alike group and its adults flag. Never throws:
 *  a list that can't be read is the file's alone, and if that fails too,
 *  null (playable then shows a kids learner no stock picture at all). */
async function stockById(): Promise<Map<string, StockConcept> | null> {
  try {
    return new Map((await stockList()).map((c) => [c.id, c as StockConcept]));
  } catch {
    try {
      // With the admin's Adults only settings still laid over the file's.
      return new Map(mergeStock(loadPictureStock().concepts, [], await adultsOverrides()).concepts.map((c) => [c.id, c as StockConcept]));
    } catch {
      return null;
    }
  }
}

/** Where a word matched to stock concept `id` points, if its file is
 *  drawn in the current theme; null otherwise (the word is drawn instead). */
function stockPointer(id: string): StockPointer | null {
  const at = stockPicture(PICTURE_THEME.id, id);
  return at ? { stockId: id, theme: PICTURE_THEME.id, file: stockKey(PICTURE_THEME.id, id), contentType: at.type } : null;
}

/** The rows as the game sees them for a learner of `mode`:
 *  - a word pointing at a stock picture whose file isn't on disk (removed,
 *    or another theme's never drawn here) has no picture to show, so it
 *    leaves the game (and the round's draw) until the file is there;
 *  - for a kids learner, a word pointing at an `adults` concept leaves it
 *    too (one matched before the flag was set), whether the concept is
 *    pictures.yaml's or added from the picture library; and so does one
 *    whose concept is gone or unknown (deleted, or the list unreadable):
 *    for a child, a stock picture nobody can vouch for isn't shown;
 *  - a stock row carries its concept's look-alike `group`, and a word's
 *    own drawing its own (pictures.mjs ownLookAlike), so a round never
 *    offers two of one (pictures.mjs roundChoices).
 *  The background work reads the rows as they are. */
async function playable(rows: Map<string, PictureRow>, mode: string): Promise<Map<string, PictureRow & { group?: string | null }>> {
  const concepts = await stockById();
  const out = new Map<string, PictureRow & { group?: string | null }>();
  for (const [k, r] of rows) {
    if (r.status === "ready" && r.stockId) {
      const c = concepts?.get(r.stockId);
      if (!r.theme || !stockPicture(r.theme, r.stockId)) continue;
      if (mode === "kids" && (!c || c.adults)) continue;
      out.set(k, c?.group ? { ...r, group: c.group } : r);
    } else {
      // A word's own drawing: the check's look-alike group, else its
      // description's (ld-44x), so it never meets a picture that looks the same.
      const group = ownLookAlike(r);
      out.set(k, group ? { ...r, group } : r);
    }
  }
  return out;
}

/** Whether a learner of `mode` is kept from a row's stock picture: for a
 *  kids learner, a row pointing at an `adults` concept, or at one that
 *  isn't in the list (deleted, or the list unreadable: fails closed), the
 *  same rule as playable. Read once per request (`stockById`), so an
 *  admin's Adults only toggle (ld-cvd) applies from the next one. Never
 *  true for an adult, nor for a word's own drawing. */
export async function stockWithheld(mode: string): Promise<(row: Pick<PictureRow, "stockId">) => boolean> {
  if (mode !== "kids") return () => false;
  const concepts = await stockById();
  return (row) => {
    if (!row.stockId) return false;
    const c = concepts?.get(row.stockId);
    return !c || c.adults === true;
  };
}

/** A ready picture's file as its URL names it: a word's own file key, or
 *  for a stock picture the stock key and the file's version (picture-store
 *  stockVersion), so a stock picture drawn again in the same theme gets a
 *  new URL instead of the browser's year-old cached copy. */
export function pictureRef(row: Pick<PictureRow, "status" | "file" | "stockId" | "theme">): string | null {
  if (row.status !== "ready" || !row.file) return null;
  if (!row.stockId || !row.theme) return row.file;
  const v = stockVersion(row.theme, row.stockId);
  return v ? `${row.file}.${v}` : row.file;
}

/* ---------------------------------- the run --------------------------------- */

/**
 * Start a background run that judges and draws this language's waiting
 * words, while today's caps last; unless one is already going, the last
 * one failed less than RETRY_AFTER_MS ago, or nothing can come of it: no
 * image key and no stock picture drawn (nothing is judged then, so no call
 * is spent on words that can't get a picture). With no key but some stock,
 * the check runs and only stock matches get pictures; the rest wait for a
 * key. Returns at once; whether a run started.
 */
export function fillPictures(t: FillTarget): boolean {
  const id = t.profile.id;
  if (filling.has(id) || (retryAt.get(id) ?? 0) > Date.now()) return false;
  if (imageProvider().problem() && !anyStockDrawn()) return false;
  const run = (async () => {
    // Every learner name on the account (archived ones too), read once a
    // run: no word of one goes to the check's description or the image
    // provider (pictures.mjs cleanDescription).
    const names = (await listLearners(rawDb(), t.familyId, { archived: true })).map((l) => l.name);
    // Each pass is one call: re-reading between them picks up an edit, a
    // removal, a redraw or a key added meanwhile.
    for (;;) {
      const [phrases, rows] = await Promise.all([practiceCandidates(rawDb(), t.profile), pictureRows(rawDb(), t.profile)]);
      const work = pictureWork(phrases, rows);
      const canDraw = !imageProvider().problem();
      const offer = await stockOffer(t.mode, rows);
      const judgeRoom = (await pictureCallsSince(rawDb(), t.profile, "judge", since())) < PICTURE_DAILY_JUDGES;
      if (work.judge.length && judgeRoom && (canDraw || offer.length)) {
        if (!(await judge(t, work.judge.slice(0, JUDGE_BATCH), names, offer, await groupOffer(t.mode)))) return;
        continue;
      }
      if (work.restyleCheck.length && (judgeRoom || !offer.length)) {
        if (!(await restyleCheck(t, work.restyleCheck.slice(0, JUDGE_BATCH), names, offer, canDraw))) return;
        continue;
      }
      // A grown-up's "check again for a shared picture": what is still
      // worth asking (edited, drawn or settled since: dropped).
      const asked = rechecks.get(id);
      const again = asked?.size ? recheckTargets(phrases, rows, newestStock(offer)).filter((p) => asked.has(p.id)) : [];
      if (asked && !again.length) rechecks.delete(id);
      if (again.length && judgeRoom) {
        if (!(await recheck(t, again.slice(0, JUDGE_BATCH), names, offer))) return;
        continue;
      }
      const imageRoom = (await pictureCallsSince(rawDb(), t.profile, "image", since())) < PICTURE_DAILY_IMAGES;
      if (canDraw && imageRoom && work.draw.length) {
        const p = work.draw[0];
        if (!(await draw(t, p.id, pictureKey(p), rows.get(p.id)!.description!, names))) return;
        continue;
      }
      if (canDraw && imageRoom && work.restyleDraw.length) {
        const p = work.restyleDraw[0];
        if (!(await draw(t, p.id, pictureKey(p), rows.get(p.id)!.description!, names, true))) return;
        continue;
      }
      const left = work.judge.length + work.draw.length + work.restyleCheck.length + work.restyleDraw.length;
      if (left) console.log(`[lingo-dojo] pictures: ${canDraw ? "today's calls for this language are used up" : "no image key"}; ${left} word(s) wait`);
      // Last, this language's drawings join the shared picture pool
      // (ld-ec9), and the pool's naming run names what it brought.
      if (await shareDrawings(t, phrases, rows, SLOT_WAIT)) fillPoolWords(t.userId);
      return;
    }
  })()
    .catch((e) => {
      retryAt.set(id, Date.now() + RETRY_AFTER_MS);
      console.error("[lingo-dojo] pictures: drawing stopped:", String((e as Error)?.message || e));
    })
    .finally(() => {
      if (filling.get(id) === run) filling.delete(id);
    });
  filling.set(id, run);
  return true;
}

/** Told apart from a call's own reply: the day's cap was reached while the
 *  call waited for its slot, so it wasn't made (nothing paid, no ledger
 *  row). The run's next pass sees the cap and ends. */
const CAPPED = Symbol("capped");

/**
 * Delete a picture's file from disk once no row names it (ld-0dl): after a
 * removal, a redraw, a new verdict for edited words, or its phrase's
 * delete. Kept while any row still uses the key, or when that can't be
 * asked (a file left behind is a small leak; a picture deleted under a
 * live row is a paid image lost). Never throws: no caller should fail over
 * a file. A missing file is fine, and nothing outside the pictures
 * directory is ever touched (picture-store.mjs deletePicture), nor any
 * stock picture: the callers pass only a word's own file, and a stock
 * picture is never a file named by a key (picture-store.mjs).
 */
export async function dropPictureFile(file: string | null | undefined): Promise<void> {
  if (!file) return;
  try {
    if (await pictureFileInUse(rawDb(), file)) return;
    deletePicture(file);
  } catch (e) {
    console.warn("[lingo-dojo] pictures: a picture file wasn't deleted:", String((e as Error)?.message || e));
  }
}

type Word = { id: string; text: string | null; meaning: string | null };

/**
 * One picturable check call for `words` in the background slot, with the
 * ledger and the cap: the verdicts, or false when the slot stayed busy past
 * SLOT_WAIT (nothing paid), or CAPPED. Throws on a failed call or an
 * unusable reply (the ledger row says so).
 */
async function askCheck(t: FillTarget, sent: (Word & { key: string })[], names: string[], offer: StockConcept[], groups: LookAlikeGroup[] = []) {
  const { system, user } = judgePrompt({ words: sent.map((w) => ({ text: w.text ?? "", meaning: w.meaning })), targetLanguage: t.targetLanguage, nativeLanguage: t.nativeLanguage, stock: offer, groups });
  let callId = "";
  let text: string | typeof CAPPED;
  try {
    text = await backgroundSlotWhenFree(t.userId, async () => {
      // Counted again here: the wait for the slot may have been long.
      if ((await pictureCallsSince(rawDb(), t.profile, "judge", since())) >= PICTURE_DAILY_JUDGES) return CAPPED;
      // In the ledger before the model is asked: a call that then fails
      // was (or may have been) paid all the same.
      callId = await pictureCallStarted(rawDb(), t.profile, "judge", sent.length, since());
      const { result } = startClaude({ usageKind: "picture-check", prompt: user, systemPrompt: system, model: JUDGE_MODEL, cwd: os.tmpdir(), tools: "none", maxTurns: 1, timeoutSec: JUDGE_TIMEOUT_SEC });
      return (await result).text;
    }, SLOT_WAIT);
  } catch (e) {
    if (e instanceof BackgroundBusy) return false;
    if (callId) await pictureCallDone(rawDb(), t.profile, callId, "failed").catch(() => {});
    const msg = String((e as Error)?.message || e);
    throw new Error(`the picturable check failed: ${failureHint(msg) || msg}`);
  }
  if (text === CAPPED) return CAPPED;
  const parsed = parseJudgeReply(text, sent.length, names, offer, groups);
  if (!parsed.ok) {
    await pictureCallDone(rawDb(), t.profile, callId, "failed").catch(() => {});
    throw new Error(`the picturable check's reply wasn't usable (${parsed.error})`);
  }
  await pictureCallDone(rawDb(), t.profile, callId, "ok").catch(() => {});
  return parsed.verdicts;
}

/** The look-alike group a verdict stores (ld-44x): a stock match's
 *  concept's group (kept in case the word becomes a drawing of its own
 *  later: the stock file gone at the match, or Redraw all with no stock
 *  picture in the new theme; while it points at stock, playable reads the
 *  concept's own), else the one the check named for a word it draws. */
const matchedGroup = (v: { stock: string | null; lookAlike: string | null }, offer: StockConcept[]): string | null =>
  v.stock ? (offer.find((c) => c.id === v.stock)?.group ?? null) : v.lookAlike;

/** One picturable check for words with no verdict; false when the
 *  background slot stayed busy past SLOT_WAIT (the run stops; nothing was
 *  paid). A word matched to a drawn stock picture is ready at once (no
 *  image call, no image in the ledger). Throws on a failed call. */
async function judge(t: FillTarget, words: Word[], names: string[], offer: StockConcept[], groups: LookAlikeGroup[]): Promise<boolean> {
  const sent = words.map((w) => ({ ...w, key: pictureKey(w) }));
  const verdicts = await askCheck(t, sent, names, offer, groups);
  if (verdicts === false) return false;
  if (verdicts === CAPPED) return true;
  let judged = 0;
  let stocked = 0;
  for (const [i, v] of verdicts.entries()) {
    // A word the reply left out stays unjudged: a later call asks again.
    if (!v) continue;
    // A stock match whose file has gone since the offer is drawn instead.
    const stock = v.stock ? stockPointer(v.stock) : null;
    const { oldFile } = await storeVerdict(rawDb(), t.profile, {
      phraseId: sent[i].id, phraseKey: sent[i].key, status: stock ? "ready" : v.picturable ? "pending" : "none", description: v.description, kidsSafe: stock ? null : v.kidsSafe, lookAlike: matchedGroup(v, offer), ...(stock ? { stock } : {}),
    });
    await dropPictureFile(oldFile);
    judged++;
    if (stock) stocked++;
  }
  console.log(`[lingo-dojo] pictures: ${judged} of ${sent.length} word(s) judged, ${stocked} from the stock pictures`);
  // Every word left out again would loop: the cap bounds it, but a reply
  // that judged nothing ends this run.
  return judged > 0;
}

/** When the newest of the offered stock pictures was drawn (ms); null
 *  with none. */
function newestStock(offer: StockConcept[]): number | null {
  let newest: number | null = null;
  for (const c of offer) {
    const at = stockDrawnAt(PICTURE_THEME.id, c.id);
    if (at != null && (newest == null || at > newest)) newest = at;
  }
  return newest;
}

/**
 * A grown-up's "check again for a shared picture" (ld-30r): words the
 * check once left out as having no clear picture are asked about once more
 * with the stock pictures drawn now on offer (one check call, on the judge
 * ledger and under its cap). Only a stock match changes anything: the word
 * is ready on that picture, with no image call. A word the check now calls
 * picturable with no stock picture stays out (a verdict is given once; the
 * grown-up's Draw anyway is the way to a drawing). Every word asked about
 * leaves the request, answered or not, so a reply that skips one can't
 * loop. False when the slot stayed busy.
 */
async function recheck(t: FillTarget, words: Word[], names: string[], offer: StockConcept[]): Promise<boolean> {
  const sent = words.map((w) => ({ ...w, key: pictureKey(w) }));
  const offeredAt = newestStock(offer) ?? Date.now();
  const verdicts = await askCheck(t, sent, names, offer);
  if (verdicts === false) return false;
  if (verdicts === CAPPED) return true;
  const asked = rechecks.get(t.profile.id);
  // The stock the check was offered, as a time: read before the call, and
  // rounded up to the row's millisecond so the newest offered picture is
  // never "newer" than the row it was offered to.
  const asOf = new Date(Math.ceil(offeredAt));
  let matched = 0;
  for (const [i, v] of verdicts.entries()) {
    asked?.delete(sent[i].id);
    const stock = v?.stock ? stockPointer(v.stock) : null;
    if (await noneRechecked(rawDb(), t.profile, sent[i].id, sent[i].key, asOf, stock ? { stock, description: v!.description, lookAlike: matchedGroup(v!, offer) } : undefined)) matched++;
  }
  console.log(`[lingo-dojo] pictures: ${sent.length} word(s) with no picture checked again, ${matched} matched to a stock picture`);
  return true;
}

/**
 * Redraw all in the current style, first step: words waiting with
 * `restyle: check` are asked about against the stock pictures drawn now (one
 * check call, on the judge ledger). A match points the word at the stock
 * picture (no image call; its own old file is deleted); anything else is
 * drawn again (`restyle: draw`). With no stock drawn there is nothing to
 * ask: all go to drawing, with no call.
 */
async function restyleCheck(t: FillTarget, words: Word[], names: string[], offer: StockConcept[], canDraw: boolean): Promise<boolean> {
  const sent = words.map((w) => ({ ...w, key: pictureKey(w) }));
  const verdicts = offer.length ? await askCheck(t, sent, names, offer) : sent.map(() => undefined);
  if (verdicts === false) return false;
  if (verdicts === CAPPED) return true;
  let answered = 0;
  for (const [i, v] of verdicts.entries()) {
    if (offer.length && !v) continue;
    answered++;
    const stock = v?.stock ? stockPointer(v.stock) : null;
    if (stock) {
      const done = await restyleToStock(rawDb(), t.profile, sent[i].id, sent[i].key, stock, matchedGroup(v!, offer));
      await dropPictureFile(done?.oldFile);
    } else if (canDraw) {
      await restyleToDraw(rawDb(), t.profile, sent[i].id, sent[i].key);
    } else {
      // No stock picture fits and nothing can draw one: not left waiting
      // for ever. It keeps its picture, stays counted as out of the theme,
      // and the status says how many need a key (needKey).
      await restyleDropped(rawDb(), t.profile, sent[i].id, sent[i].key, "check");
    }
  }
  return answered > 0;
}

/**
 * One picture for a word: a pending one (`restyle` false), or a ready one
 * waiting to be drawn again in the theme (`restyle` true: its old picture
 * stays in the game until the new one is stored). False when the slot
 * stayed busy. A refusal leaves a pending word failed (a restyled one keeps
 * its picture) and the run goes on; any other failure throws (the run
 * stops and waits).
 */
async function draw(t: FillTarget, phraseId: string, phraseKey: string, description: string, names: string[], restyle = false): Promise<boolean> {
  const provider = imageProvider();
  const prompt = picturePrompt(description, names);
  if (!prompt) {
    // Nothing left once the names are out (a learner added since the
    // check, say): no call, and the word gets no picture.
    if (restyle) await restyleDropped(rawDb(), t.profile, phraseId, phraseKey);
    else await markNone(rawDb(), t.profile, phraseId, phraseKey);
    console.log("[lingo-dojo] pictures: a word's description had nothing left to draw; it is left out");
    return true;
  }
  let callId = "";
  const failKey = `${phraseId}:${phraseKey}:${restyle ? "restyle" : "draw"}`;
  let got: DrawnImage | typeof CAPPED;
  try {
    got = await backgroundSlotWhenFree(t.userId, async () => {
      // Counted again here: the wait for the slot may have been long, and
      // the cap is never passed.
      if ((await pictureCallsSince(rawDb(), t.profile, "image", since())) >= PICTURE_DAILY_IMAGES) return CAPPED;
      callId = await pictureCallStarted(rawDb(), t.profile, "image", 1, since());
      return provider.draw(prompt);
    }, SLOT_WAIT);
  } catch (e) {
    if (e instanceof BackgroundBusy) return false;
    if (e instanceof ImageRefused) {
      if (restyle) await restyleDropped(rawDb(), t.profile, phraseId, phraseKey);
      else await markFailed(rawDb(), t.profile, phraseId, phraseKey);
      await pictureCallDone(rawDb(), t.profile, callId, "refused").catch(() => {});
      console.warn(`[lingo-dojo] pictures: ${provider.name} drew nothing for a word (${e.message}); ${restyle ? "it keeps its old picture" : "it is left out"}`);
      return true;
    }
    if (callId) await pictureCallDone(rawDb(), t.profile, callId, "failed").catch(() => {});
    if (e instanceof ImageFailed && e.perWord) {
      // The word's own failure (a task that ended with no picture): after
      // PICTURE_WORD_FAILURES in a row it is given up like a refusal and
      // the run goes on; before that, the run stops and waits as usual.
      const n = (wordFailures.get(failKey) ?? 0) + 1;
      if (n >= PICTURE_WORD_FAILURES) {
        wordFailures.delete(failKey);
        if (restyle) await restyleDropped(rawDb(), t.profile, phraseId, phraseKey);
        else await markFailed(rawDb(), t.profile, phraseId, phraseKey);
        console.warn(`[lingo-dojo] pictures: ${provider.name} failed ${n} times in a row on a word (${e.message}); ${restyle ? "it keeps its old picture" : "it is left out"}`);
        return true;
      }
      wordFailures.set(failKey, n);
    }
    throw e instanceof ImageFailed ? e : new Error(String((e as Error)?.message || e));
  }
  wordFailures.delete(failKey);
  if (got === CAPPED) return true;
  const file = newPictureKey();
  writePicture(file, got.bytes, got.type);
  const theme = drawnTheme(provider.key);
  if (restyle) {
    const done = await restyleDone(rawDb(), t.profile, phraseId, phraseKey, { file, contentType: got.type, theme });
    // Edited or removed while it was drawn: the new picture is for nothing.
    if (!done) await dropPictureFile(file);
    else await dropPictureFile(done.oldFile);
  } else {
    const row = await markReady(rawDb(), t.profile, phraseId, phraseKey, file, got.type, theme);
    // Edited or removed while it was drawn: the picture is for nothing now.
    if (!row) await dropPictureFile(file);
  }
  await pictureCallDone(rawDb(), t.profile, callId, "ok").catch(() => {});
  return true;
}

/**
 * The end of a session (extraction.ts, after its recap: the session's
 * words are in the bank by then): draw pictures for that language's new
 * words in the background. Kids and adults alike (ld-318: adults have the
 * picture game too), under the same per-language ledger and cap.
 */
export async function picturesAfterSession(profile: LanguageProfileRef): Promise<boolean> {
  const owner = await languageProfileOwner(rawDb(), profile);
  if (!owner) return false;
  return fillPictures({
    mode: owner.mode, profile, userId: owner.familyId, familyId: owner.familyId, targetLanguage: owner.targetLanguage || "the target language", nativeLanguage: owner.nativeLanguage || "English",
    locale: localeFor(owner.targetLanguage, owner.targetVariant) ?? "",
  });
}

/** Ids of the words the game has a picture for, for a learner of `mode`:
 *  exactly what the status line counts (`pictured`), so the Phrase bank's
 *  With picture chip and the line always agree. Reads the rows once and
 *  stats one stock file per stock-picture row (playable), the same as the
 *  status line does on every poll. */
export async function pictureWordIds(profile: LanguageProfileRef, mode: string, language: { targetLanguage: string; targetVariant: string }): Promise<Set<string>> {
  const [phrases, rows] = await Promise.all([gameCandidates(profile, mode, language), pictureRows(rawDb(), profile)]);
  return new Set(pictureBank(phrases, await playable(rows, mode)).map((x: { phrase: { id: string } }) => x.phrase.id));
}

/** A word a kids learner may have as a sticker (stickers.ts, ld-j09.2):
 *  one of the language's own words with a ready, current picture the game
 *  would show a child (playable for `kids`: no adults-only or reported
 *  stock concept, no missing file; settledForKids: no Mandarin reading
 *  still guessed). Never the shared pool's virtual words: a sticker names a
 *  word of the bank. */
export interface StickerWord {
  phraseId: string;
  text: string;
  reading: string | null;
  picture: PictureRow;
}

/** The kids sticker bank of one language: no call, only rows and files. */
export async function kidsStickerBank(profile: LanguageProfileRef, language: { targetLanguage: string; targetVariant: string }): Promise<StickerWord[]> {
  const [phrases, rows] = await Promise.all([gameCandidates(profile, "kids", language), pictureRows(rawDb(), profile)]);
  const bank = pictureBank(phrases, await playable(rows, "kids")) as { phrase: { id: string; text: string | null; reading?: string | null }; picture: PictureRow }[];
  return bank.filter((x) => x.phrase.text).map((x) => ({ phraseId: x.phrase.id, text: x.phrase.text!, reading: x.phrase.reading ?? null, picture: x.picture }));
}

/** The status: counts from the rows and the ledger; starts nothing. The
 *  key problem is shown only when a word needs a real drawing (one to
 *  draw, or words to judge with no stock picture to match them to). */
async function statusOf(ctx: LearnerCtx): Promise<PictureStatus> {
  const profile = profileOf(ctx);
  const cap = defaultCap(ctx);
  const [all, rows, images, audio, game] = await Promise.all([
    practiceCandidates(rawDb(), profile),
    pictureRows(rawDb(), profile),
    pictureCallsSince(rawDb(), profile, "image", since()),
    audioProblem(ctx),
    gameWords(ctx, cap),
  ]);
  // As gameCandidates: a kids word still uncertain is held back (counted, so
  // the grown-up is told why the game may be short of words).
  const phrases = await settledForKids(profile, ctx.learner.mode === "kids", mandarinLocale(ctx.language), all);
  const note = audio ? null : await audioNote(ctx);
  const pictured = pictureBank(phrases, await playable(rows, ctx.learner.mode)).length;
  // The shared pool's words the game may add at the default level (ld-ec9).
  const pool = pictureBank(game.phrases.filter((p) => p.pool), game.rows).length;
  const work = pictureWork(phrases, rows);
  const provider = imageProvider();
  const offered = await stockOffer(ctx.learner.mode, rows);
  const stock = (await stockOffer(ctx.learner.mode)).length;
  const outOfTheme = restyleTargets(phrases, rows, currentThemes(provider.key)).length;
  const restyling = work.restyleCheck.length + work.restyleDraw.length;
  const needsDraw = work.draw.length > 0 || work.restyleDraw.length > 0 || (work.judge.length > 0 && !stock);
  return {
    pictured,
    pool,
    poolLevel: cap,
    poolByLevel: game.byLevel,
    // A game with at least one round of two or more pictures (gameRounds:
    // a bank of look-alikes only, a car, a taxi and a truck, has none).
    ready: pictured + pool >= MIN_PICTURED && gameRounds(game.phrases, game.rows, { now: new Date(), rounds: 1 }).ready,
    drawing: filling.has(profile.id),
    waiting: work.judge.length + work.draw.length,
    limited: images >= PICTURE_DAILY_IMAGES,
    problem: needsDraw ? provider.problem() : null,
    audio,
    audioNote: note,
    theme: PICTURE_THEME.id,
    stock,
    outOfTheme,
    restyling,
    // Out of the theme, with no stock picture fitting (or none asked yet)
    // and no image key to redraw them: Redraw all can't finish these.
    needKey: provider.problem() && !restyling ? outOfTheme : 0,
    // Words left out as having no clear picture, judged before the newest
    // shared picture on offer was drawn, and not already being asked about.
    recheckable: recheckTargets(phrases, rows, newestStock(offered)).filter((p) => !rechecks.get(profile.id)?.has(p.id)).length,
    imagesToday: images,
    imagesCap: PICTURE_DAILY_IMAGES,
    heldForReading: all.length - phrases.length,
  };
}

/* ---------------------------------- the game --------------------------------- */

const op = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof PracticeError) throw new HttpError(e.code === "ENOENT" ? 404 : 409, e.message);
    throw e;
  }
};

/** A game's rounds from the ready pictures only; a top-up of missing ones
 *  starts in the background (never waited for). */
async function start(req: IncomingMessage, ctx: LearnerCtx): Promise<GameStartReply> {
  const profile = profileOf(ctx);
  const body = (await readJsonBody(req)) as { level?: unknown } | null;
  const asked = readPoolLevel(body?.level);
  if (asked.error !== undefined) throw new HttpError(400, asked.error);
  // A kids learner has no level picker: their level is their profile's,
  // whatever is sent (a level the game never offers them is ignored).
  const cap = ctx.learner.mode === "kids" ? defaultCap(ctx) : (asked.level ?? defaultCap(ctx));
  const { phrases, rows } = await gameWords(ctx, cap);
  // The pool's new words in an order of the language and the day; the
  // game's own order new every time (ld-wx6).
  const game = gameRounds(phrases, rows, { now: new Date(), seed: `${profile.id}:${new Date().toISOString().slice(0, 10)}`, shuffle: randomUUID() });
  fillPictures(targetOf(ctx));
  // A top-up of the pool's words for concepts the table lacks (the
  // install-wide naming run: capped, and nothing when nothing is missing).
  fillPoolWords(ctx.user.id);
  const byId = new Map([...rows.values()].map((r) => [r.id, r]));
  return {
    rounds: game.rounds.map((r) => ({
      phraseId: r.phraseId, version: r.version, revision: r.revision,
      choices: (r.choices ?? []).map((id) => ({ id, file: pictureRef(byId.get(id)!)! })),
    })),
    status: await statusOf(ctx),
  };
}

/** Whether this language's bank has a phrase of that id (any id: a
 *  malformed one is simply not there). */
async function bankHas(profile: LanguageProfileRef, id: string): Promise<boolean> {
  try {
    await practiceCard(rawDb(), profile, id, "listen");
    return true;
  } catch (e) {
    if (e instanceof PracticeError && e.code === "ENOENT") return false;
    throw e;
  }
}

/** The pool word a game played under `phraseId` for this learner, or
 *  undefined: looked up in the pool as wide as it goes, for their mode
 *  (no adults-only or unchecked picture for a kids learner) and, for a
 *  kids learner of Mandarin, only with a settled reading. */
async function poolWord(ctx: LearnerCtx, phraseId: string) {
  const { phrases, rows } = await gameWords(ctx, lookupCap(ctx));
  const word = phrases.find((p) => p.id === phraseId && p.pool);
  return word ? { word, row: rows.get(word.id)! } : undefined;
}

/** A pool picture's row by the id the round gave it, as poolWord finds it.
 *  Held POOL_PICTURE_MS per language and mode: a game fetches a dozen or so
 *  pictures at once, and one pool read serves them all. */
const poolPictures = new Map<string, { at: number; rows: Map<string, PictureRow> }>();
const POOL_PICTURE_MS = 20_000;
async function poolPicture(ctx: LearnerCtx, id: string): Promise<PictureRow | undefined> {
  const key = `${ctx.language.id}:${ctx.learner.mode}`;
  let held = poolPictures.get(key);
  if (!held || Date.now() - held.at > POOL_PICTURE_MS) {
    const { phrases, rows } = await gameWords(ctx, lookupCap(ctx));
    const byId = new Map<string, PictureRow>();
    for (const p of phrases) if (p.pool) byId.set(rows.get(p.id)!.id, rows.get(p.id)!);
    held = { at: Date.now(), rows: byId };
    poolPictures.set(key, held);
    // Kept small: one entry per language played in the last moments.
    for (const [k, v] of poolPictures) if (Date.now() - v.at > POOL_PICTURE_MS) poolPictures.delete(k);
  }
  return held.rows.get(id);
}

/**
 * A pool word's first answer: it becomes a phrase of the bank, with the id
 * and picture the round gave it (scripts/db/picturePool.ts adoptPoolWord).
 * 404 when the pool has no such word for this learner; 409 when its words
 * changed since the round was drawn (the table edited, say).
 */
async function adopt(ctx: LearnerCtx, phraseId: string, revision: string): Promise<void> {
  const found = await poolWord(ctx, phraseId);
  if (!found) {
    // A word the pool gave this learner and no longer does (they added it
    // themselves since, or it left the pool): the round is stale.
    if (await isPoolPhraseId(profileOf(ctx).id, phraseId)) throw new HttpError(409, EDITED);
    throw new HttpError(404, "no such phrase");
  }
  const { word, row } = found;
  if (phraseRevision(word) !== revision) throw new HttpError(409, EDITED);
  const made = await adoptPoolWord(rawDb(), profileOf(ctx), {
    phraseId: word.id, lang: targetLocale(ctx), text: word.text!, meaning: word.meaning!,
    picture: { id: row.id, phraseKey: row.phraseKey, description: row.description!, stock: { stockId: row.stockId!, theme: row.theme!, file: row.file!, contentType: row.contentType! } },
  });
  // The learner added these words themselves since the round was drawn:
  // the round's id is no word of theirs, so it is a stale round (the game
  // moves on), never an answer to some other phrase.
  if (made.phraseId !== word.id) throw new HttpError(409, EDITED);
}

const RIGHT = { rating: 3, verdict: "exact", note: null } as const;
const WRONG = { rating: 1, verdict: "wrong", note: null } as const;

/**
 * One tap: graded by the server against the round's own draw (made again
 * from the same seed and the pictures as they are), recorded as a review of
 * the word's listen card (mode `picture`) with the lock order, versions and
 * replay rules every practice answer has (scripts/db/practice.ts
 * recordAnswer). A tap on a picture the round never offered is a 409, as is
 * a stale card, an edited word or a picture changed since.
 */
async function answer(req: IncomingMessage, res: ServerResponse, ctx: LearnerCtx): Promise<void> {
  const r = readGameAnswer(await readJsonBody(req));
  if (r.error !== undefined) throw new HttpError(400, r.error);
  const a = r.value;
  const profile = profileOf(ctx);
  // A word of the shared pool answered for the first time becomes a word
  // of the bank (ld-ec9: source `picture`, the id and picture the round
  // gave it), then is answered like any other.
  if (!(await bankHas(profile, a.phraseId))) await adopt(ctx, a.phraseId, a.revision);
  const { phrase, card } = await op(() => practiceCard(rawDb(), profile, a.phraseId, "listen"));
  const stale = cardVersion(card ? { reps: card.reps, last_review: card.last_review } : null) !== a.version;
  if (!stale && phraseRevision(phrase) !== a.revision) throw new HttpError(409, EDITED);
  // The pool as wide as it goes: the round may have been drawn at any level.
  const { phrases, rows } = await gameWords(ctx, lookupCap(ctx));
  const bank = pictureBank(phrases, rows);
  const own = bank.find((x) => x.phrase.id === phrase.id)?.picture ?? rows.get(phrase.id);
  let outcome: typeof RIGHT | typeof WRONG | null = null;
  let tappedText: string | null = null;
  if (!stale) {
    const self = phrases.find((p) => p.id === phrase.id);
    const offered = self ? roundChoices(self, bank, a.version) : null;
    if (!offered) throw new HttpError(409, "this word's picture changed since the round was shown; skip it");
    // A round of its own picture alone is never played (gameRounds leaves
    // it out, ld-44x): a tap there would be a right answer on no evidence,
    // so it records no review.
    if (!isRound(offered)) throw new HttpError(409, "this word has no other picture to tell it from now; skip it");
    // The bank may have grown since the round was drawn (a picture made
    // meanwhile reshuffles it): a tap on any ready picture of this
    // language is graded (the right one is always offered); anything else
    // was never on offer.
    const tapped = bank.find((x) => x.picture.id === a.pictureId);
    if (!offered.includes(a.pictureId) && !tapped) throw new HttpError(409, "that picture isn't one this round offered; skip it");
    const right = a.pictureId === own!.id;
    outcome = right ? RIGHT : WRONG;
    tappedText = tapped?.phrase.text ?? null;
  }
  const out = await op(() =>
    recordAnswer(rawDb(), profile, {
      phraseId: a.phraseId, skill: "listen", drill: "picture", version: a.version, revision: a.revision, submitId: a.submitId,
      outcome: outcome as Parameters<typeof recordAnswer>[2]["outcome"], answer: tappedText, durationMs: a.durationMs, utcOffsetMinutes: a.utcOffsetMinutes,
      keepAlternate: false, targetLocale: "", cloze: null, now: new Date(),
    }),
  );
  if (!own) throw new HttpError(409, "this word has no picture now; skip it");
  // The word heard, shown after the tap: an adult's with its meaning, like
  // the other adult drills' answers; a child's the word alone (ld-yls), with
  // the locale the page reads it in (the kids page has no profile info).
  const adult = learnerMode(req, ctx) === "adult";
  const word = { text: phrase.text ?? "", meaning: adult ? (phrase.meaning ?? null) : null, lang: targetLocale(ctx), ...(phrase.reading ? { reading: phrase.reading } : {}) };
  sendJson(res, 200, { right: out.review.rating >= 3, pictureId: own.id, replayed: out.replayed, word } satisfies GameAnswerReply);
}

/** A picture's bytes, by its id and file: only this language's, only while
 *  ready with that file. Cached by the browser for a year (a redraw is a
 *  new file, so a new URL); Vary on the page's learner and language, which
 *  the fetch carries, so another learner on this browser never reads it
 *  from the cache. */
async function servePicture(res: ServerResponse, ctx: LearnerCtx, id: string, file: string): Promise<void> {
  // A row of this language's, else a pool word's picture (ld-ec9: a stock
  // picture this learner's pool offers, by the id the round gave it).
  const row = isUuid(id) ? ((await pictureById(rawDb(), profileOf(ctx), id.toLowerCase())) ?? (await poolPicture(ctx, id.toLowerCase()))) : undefined;
  if (!row || row.status !== "ready" || pictureRef(row) !== file || !row.contentType) throw new HttpError(404, "no such picture");
  // A stock picture a kids learner is kept from (Adults only, set before
  // or after the word was matched to it): not served, like playable keeps
  // it out of the game.
  if ((await stockWithheld(ctx.learner.mode))(row)) throw new HttpError(404, "no such picture");
  // A word's own file, or the shared stock picture it points at (by the
  // row: the same owner check, the same headers; the URL's file is the
  // stock key and the file's version, so another theme's picture, or one
  // drawn again, is another URL).
  const pic = row.stockId && row.theme ? readStockPicture(row.theme, row.stockId) : (() => {
    const bytes = readPicture(row.file!, row.contentType!);
    return bytes ? { bytes, type: row.contentType! } : null;
  })();
  if (!pic) throw new HttpError(404, "no such picture");
  // Immutable for a stock picture too: a stock redraw from the picture
  // library (ld-318) changes the file's version, so the URL (pictureRef).
  res.writeHead(200, {
    "Content-Type": pic.type,
    "Content-Length": pic.bytes.length,
    "Cache-Control": "private, max-age=31536000, immutable",
    Vary: "Cookie, X-Learner-Id, X-Language-Profile-Id",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(pic.bytes);
}

/** /api/game, mounted with wrap's `learner: true`: kids and adult learners
 *  alike (ld-318; a kids learner's adult drills stay a 403 in practice.ts). */
export async function handleGame(req: IncomingMessage, res: ServerResponse, ctx: LearnerCtx): Promise<void> {
  const parts = subPath(req).split("/").filter(Boolean);
  if (parts.length === 0) {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    return sendJson(res, 200, { status: await statusOf(ctx) } satisfies GameStatusReply);
  }
  if (parts.length === 1 && parts[0] === "start") {
    if (req.method !== "POST") return methodNotAllowed(res, "POST");
    return sendJson(res, 200, (await start(req, ctx)) satisfies GameStartReply);
  }
  if (parts.length === 1 && parts[0] === "answer") {
    if (req.method !== "POST") return methodNotAllowed(res, "POST");
    return answer(req, res, ctx);
  }
  if (parts.length === 2 && parts[0] === "audio") {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    const ctrl = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    res.on("close", onClose);
    try {
      // Practice's phrase audio, its checks and its cache (404 for a
      // phrase this language can't practise).
      // A pool word not in the bank yet (ld-ec9) is said by its words, in
      // the same voice and cache.
      const pool = isUuid(parts[1]) && !(await bankHas(profileOf(ctx), parts[1].toLowerCase())) ? await poolWord(ctx, parts[1].toLowerCase()) : undefined;
      const out = pool ? await wordClip(ctx, pool.word.text ?? "", ctrl.signal) : await phraseClip(ctx, parts[1], ctrl.signal);
      res.writeHead(200, { "Content-Type": out.type, "Content-Length": out.audio.length, "Cache-Control": "private, no-store" });
      res.end(out.audio);
      return;
    } finally {
      res.off("close", onClose);
    }
  }
  if (parts.length === 3 && parts[0] === "pictures") {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    return servePicture(res, ctx, parts[1], parts[2]);
  }
  sendJson(res, 404, { error: "no such route" });
}

/* ------------------------------- the grown-up ------------------------------- */

/**
 * Redraw all in the current style: every ready picture of this language not
 * in PICTURE_THEME (a word's own drawn before themes or by another
 * provider, or another theme's stock picture) is brought into it. A word
 * already pointing at a stock concept drawn in the theme is re-pointed at
 * once (no call); the rest wait for the background run: `check` when stock
 * pictures exist (the check may match one: no image call), else `draw`.
 * The old pictures stay in the game until each new one is stored, so a
 * child never meets a gap. Drawing counts against the daily ledger and
 * cap; what is past the cap waits for the next trigger.
 */
async function restyleAll(ctx: LearnerCtx): Promise<RestyleReply> {
  const profile = profileOf(ctx);
  const provider = imageProvider();
  const offer = await stockOffer(ctx.learner.mode);
  if (provider.problem() && !offer.length) throw new HttpError(400, provider.problem()!);
  const [phrases, rows] = await Promise.all([practiceCandidates(rawDb(), profile), pictureRows(rawDb(), profile)]);
  const targets = restyleTargets(phrases, rows, currentThemes(provider.key));
  let moved = 0;
  const check: string[] = [];
  for (const row of targets) {
    const pointer = row.stockId ? stockPointer(row.stockId) : null;
    if (pointer) {
      // Another theme's stock picture of a concept drawn in this one.
      await requestRestyle(rawDb(), profile, [row.id], "check");
      const done = await restyleToStock(rawDb(), profile, row.phraseId, row.phraseKey, pointer, offer.find((c) => c.id === row.stockId)?.group ?? null);
      if (done) moved++;
    } else check.push(row.id);
  }
  const waiting = await requestRestyle(rawDb(), profile, check, offer.length ? "check" : "draw");
  if (waiting) fillPictures(targetOf(ctx));
  return { restyled: moved + waiting, status: await statusOf(ctx) };
}

/**
 * Check again for a shared picture (ld-30r): this language's words left out
 * as having no clear picture, judged before the newest stock picture on
 * offer was drawn, are queued for one more check against the stock
 * pictures (the run's recheck: the judge ledger and cap; no image call).
 * Returns how many were queued.
 */
async function recheckNone(ctx: LearnerCtx): Promise<RecheckReply> {
  const profile = profileOf(ctx);
  const [all, rows] = await Promise.all([practiceCandidates(rawDb(), profile), pictureRows(rawDb(), profile)]);
  const phrases = await settledForKids(profile, ctx.learner.mode === "kids", mandarinLocale(ctx.language), all);
  const offer = await stockOffer(ctx.learner.mode, rows);
  if (!offer.length) throw new HttpError(400, "there are no shared pictures drawn to check against yet");
  const targets = recheckTargets(phrases, rows, newestStock(offer));
  if (targets.length) {
    const asked = rechecks.get(profile.id) ?? new Set<string>();
    for (const p of targets) asked.add(p.id);
    rechecks.set(profile.id, asked);
    fillPictures(targetOf(ctx));
  }
  return { rechecking: targets.length, status: await statusOf(ctx) };
}

/** A word's picture as the Phrase bank and My word pictures show it.
 *  `withheld` (stockWithheld): a kids learner's row pointing at an
 *  Adults only stock concept has no file to show (servePicture is a 404
 *  for it too). */
const pictureView = (row: PictureRow, withheld: (row: PictureRow) => boolean = () => false): PhrasePicture => ({
  id: row.id, status: row.status, description: row.description, file: withheld(row) ? null : pictureRef(row),
  stock: !!row.stockId, inTheme: row.status === "ready" && currentThemes(imageProvider().key).has(row.theme ?? ""), restyling: !!row.restyle,
});

const REPLACED = "This picture was already replaced since you saw it, so nothing was changed. Look at the new one first.";

/** /api/pictures, mounted with wrap's `learner: true`: the managing side,
 *  from the Phrase bank (a kids learner's grown-up, or an adult learner
 *  for their own words) and the picture library page's "My word
 *  pictures". Kids and adult learners alike (ld-318). */
export async function handlePictures(req: IncomingMessage, res: ServerResponse, ctx: LearnerCtx): Promise<void> {
  const parts = subPath(req).split("/").filter(Boolean);
  const profile = profileOf(ctx);
  if (parts.length === 0) {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    return sendJson(res, 200, { status: await statusOf(ctx) } satisfies GameStatusReply);
  }
  if (parts.length === 1 && parts[0] === "words") {
    if (req.method !== "GET") return methodNotAllowed(res, "GET");
    // Every word of this language (practisable: with words and a meaning,
    // not suspended) with a verdict or a picture for its words as they are
    // now; newest first. Reads only.
    const [phrases, rows, withheld] = await Promise.all([practiceCandidates(rawDb(), profile), pictureRows(rawDb(), profile), stockWithheld(ctx.learner.mode)]);
    const words: WordPictureItem[] = [];
    for (const p of [...phrases].sort((a, b) => +new Date(b.createdAt ?? 0) - +new Date(a.createdAt ?? 0))) {
      const row = rows.get(p.id);
      if (row && isCurrent(row, p)) words.push({ phraseId: p.id, text: p.text, meaning: p.meaning, ...(p.reading ? { reading: p.reading } : {}), picture: pictureView(row, withheld) });
    }
    return sendJson(res, 200, { words, status: await statusOf(ctx) } satisfies WordPicturesReply);
  }
  if (parts.length === 1 && parts[0] === "fill") {
    if (req.method !== "POST") return methodNotAllowed(res, "POST");
    // With no key, only the stock pictures can be had: a 400 when there
    // are none either.
    const problem = imageProvider().problem();
    if (problem && !(await stockOffer(ctx.learner.mode)).length) throw new HttpError(400, problem);
    fillPictures(targetOf(ctx));
    return sendJson(res, 202, { status: await statusOf(ctx) } satisfies GameStatusReply);
  }
  if (parts.length === 1 && parts[0] === "restyle") {
    if (req.method !== "POST") return methodNotAllowed(res, "POST");
    return sendJson(res, 202, (await restyleAll(ctx)) satisfies RestyleReply);
  }
  if (parts.length === 1 && parts[0] === "recheck") {
    if (req.method !== "POST") return methodNotAllowed(res, "POST");
    return sendJson(res, 202, (await recheckNone(ctx)) satisfies RecheckReply);
  }
  if (parts[0] === "phrase" && (parts.length === 2 || parts.length === 3)) {
    if (!isUuid(parts[1])) throw new HttpError(404, "no such phrase");
    const phraseId = parts[1].toLowerCase();
    const { phrase } = await op(() => practiceCard(rawDb(), profile, phraseId, "listen"));
    if (parts.length === 2) {
      if (req.method !== "GET") return methodNotAllowed(res, "GET");
      const row = await pictureOf(rawDb(), profile, phraseId);
      const withheld = await stockWithheld(ctx.learner.mode);
      return sendJson(res, 200, { picture: row && isCurrent(row, phrase) ? pictureView(row, withheld) : null, status: await statusOf(ctx) } satisfies PhrasePictureReply);
    }
    const action = parts[2];
    if (action !== "remove" && action !== "redraw" && action !== "draw") return sendJson(res, 404, { error: "no such route" });
    if (req.method !== "POST") return methodNotAllowed(res, "POST");
    if (action !== "remove") {
      const problem = imageProvider().problem();
      if (problem) throw new HttpError(400, problem);
    }
    if (action === "draw") {
      // A grown-up's override of "no clear picture" (ld-of0): what they
      // typed, else the word's meaning, by the check's own rules; a name
      // or nothing to draw is said plainly and nothing is stored or sent.
      const body = (await readJsonBody(req)) as { description?: unknown } | null;
      const typed = body?.description;
      if (typed != null && typeof typed !== "string") throw new HttpError(400, "description must be text");
      const own = typeof typed === "string" && typed.trim() !== "";
      const names = (await listLearners(rawDb(), ctx.family.id, { archived: true })).map((l) => l.name);
      const d = grownUpDescription(own ? typed : (phrase.meaning ?? ""), names);
      if (d.error !== undefined) {
        throw new HttpError(
          400,
          d.error === "name"
            ? own
              ? "A picture's description can't have a learner's name in it. Say what to draw without the name."
              : "This word's meaning has a learner's name in it. Type what the picture should show, without the name."
            : own
              ? "That description doesn't say what to draw. Use a few plain words, like \"a waving hand\"."
              : "Type what the picture should show, in a few plain words, like \"a waving hand\".",
        );
      }
      const drawn = await drawAnyway(rawDb(), profile, phraseId, pictureKey(phrase), d.description);
      if ("problem" in drawn) {
        throw new HttpError(409, drawn.problem === "state" ? "this word isn't one left out for having no clear picture now" : "this word hasn't been judged for a picture yet");
      }
      // A trigger like Draw again: the same run, slot, ledger and caps.
      fillPictures(targetOf(ctx));
      return sendJson(res, 200, { picture: pictureView(drawn.row, await stockWithheld(ctx.learner.mode)), status: await statusOf(ctx) } satisfies PhrasePictureReply);
    }
    // Draw again with a note (ld-ur3): a reason, and what it should show
    // instead (the word's new description, by the check's own rules).
    let description: string | undefined;
    let reason: ReportReason | undefined;
    let seen: string | undefined;
    if (action === "redraw") {
      const body = ((await readJsonBody(req)) ?? {}) as { reason?: unknown; show?: unknown; seen?: unknown };
      if (body.seen != null && (typeof body.seen !== "string" || !body.seen || body.seen.length > 300)) throw new HttpError(400, "seen must be a picture file");
      seen = (body.seen ?? undefined) as string | undefined;
      if (body.reason != null && !REPORT_REASONS.includes(body.reason as ReportReason)) throw new HttpError(400, `reason must be one of ${REPORT_REASONS.join(", ")}`);
      reason = (body.reason ?? undefined) as ReportReason | undefined;
      if (body.show != null && typeof body.show !== "string") throw new HttpError(400, "show must be text");
      if (typeof body.show === "string" && body.show.trim() !== "") {
        const names = (await listLearners(rawDb(), ctx.family.id, { archived: true })).map((l) => l.name);
        const d = grownUpDescription(body.show, names);
        if (d.error !== undefined) {
          throw new HttpError(
            400,
            d.error === "name"
              ? "A picture's description can't have a learner's name in it. Say what to draw without the name."
              : "That doesn't say what to draw. Use a few plain words, like \"a sleeping cat\".",
          );
        }
        description = d.description;
      }
    }
    // A word on a shared picture (a stock concept, someone's drawing) gets
    // its own drawing, and with a reason the shared one is reported to an
    // admin; past the day's cap that's a 429 before anything changes.
    // `seen` names the picture as the page got it (pictureRef: a shared
    // one's file with its version); the row's own file is what the update
    // then holds still, so a picture replaced meanwhile is never touched.
    const now = action === "redraw" && (reason || seen) ? await pictureOf(rawDb(), profile, phraseId) : null;
    if (seen !== undefined && (!now || pictureRef(now) !== seen)) throw new HttpError(409, REPLACED);
    const seenFile = seen !== undefined ? (now!.file ?? undefined) : undefined;
    const sharedFrom = action === "redraw" && reason ? now?.stockId ?? null : null;
    if (sharedFrom && !(await mayReport(rawDb(), ctx.user.id))) throw new HttpError(429, "That's enough picture reports for today. Draw it again without a reason, or try tomorrow.");
    const changed = await changePicture(rawDb(), profile, phraseId, pictureKey(phrase), action, description, seenFile);
    if ("problem" in changed) {
      if (changed.problem === "changed") throw new HttpError(409, REPLACED);
      throw new HttpError(409, changed.problem === "state" ? `this picture can't be ${action === "remove" ? "removed" : "drawn again"} now` : "this word hasn't been judged for a picture yet");
    }
    // A picture taken away (or replaced) by its grown-up leaves the shared
    // pool too (ld-ec9): its copy, words and concept go.
    await unshareFile(changed.oldFile);
    await dropPictureFile(changed.oldFile);
    // A grown-up's explicit redraw is a trigger (the same caps and ledger).
    let reported = false;
    if (sharedFrom) {
      await addPictureReport(rawDb(), { userId: ctx.user.id, languageProfileId: profile.id, conceptId: sharedFrom, reason: reason!, note: description ?? null });
      reported = true;
    }
    if (action === "redraw") fillPictures(targetOf(ctx));
    return sendJson(res, 200, { picture: pictureView(changed.row, await stockWithheld(ctx.learner.mode)), status: await statusOf(ctx), ...(reported ? { reported } : {}) } satisfies PhrasePictureReply);
  }
  sendJson(res, 404, { error: "no such route" });
}
