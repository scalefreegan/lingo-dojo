// The big build and the prize shelf over HTTP (web/server/rewards.ts,
// mounted under /api/stickers/grownup/ by web/server/stickers.ts; docs/
// DATA.md §The big build and the prize shelf): every grown-up write refused
// without the PIN or with a wrong one, an adult learner refused, a prize
// the jar can't afford a 409, another account's prize a 404, a child's
// shelf never showing another child's prize, and what the book, a placing
// and a hand-over reply. The real plugin on an in-process PGlite; no model
// or provider is reached. Every name is made up.
//   node --test scripts/tests/rewards.http.test.mjs

import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serveApi } from "./connect-stack.mjs";
import { copyFixture } from "./helpers.mjs";
import { ADULT, KID, PASSWORD, addUser, client } from "./http-session.mjs";
import { freshDb } from "./testdb.mjs";

const root = copyFixture();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lingo-dojo-data-"));
process.env.LINGO_CONTENT_DIR = root;
process.env.LINGO_DATA_DIR = dataDir;
process.env.LINGO_ENV_FILE = path.join(dataDir, "no-such.env");
for (const k of ["ELEVENLABS_API_KEY", "AZURE_SPEECH_KEY", "AZURE_SPEECH_REGION", "OPENAI_API_KEY", "BFL_API_KEY", "LINGO_IMAGE_PROVIDER", "LINGO_IMAGES_DIR"]) delete process.env[k];

const { apiPlugins } = await import("../../web/server/api.ts");
const { resetPinThrottle } = await import("../../web/server/pin.ts");

const testDb = await freshDb();
const q = testDb.query;
let base, close;
const logged = [];
const realLog = { log: console.log, warn: console.warn, error: console.error };
before(async () => {
  for (const k of Object.keys(realLog)) console[k] = (...a) => (logged.push(a.map(String).join(" ")), realLog[k](...a));
  ({ base, close } = await serveApi(apiPlugins, { db: testDb.db }));
});
after(async () => {
  Object.assign(console, realLog);
  await close();
  await testDb.close();
});
beforeEach(() => resetPinThrottle());

const PIN = "4821";
const pin = (p = PIN) => ({ "X-Grownup-Pin": p });

let n = 0;
/** A logged-in account with these learners, the first one picked, its PIN chosen. */
async function someone(learners = [KID], { choosePin = true } = {}) {
  const name = `family${++n}`;
  const made = await addUser(testDb.db, name, undefined, { learners });
  const c = client(base);
  await c.login(name);
  await c.pick(learners[0].name);
  c.made = made;
  if (choosePin && learners[0].mode === "kids") assert.equal((await c.call("POST", "/api/stickers/pin", { password: PASSWORD, pin: PIN })).status, 200);
  return c;
}

/** `count` stickers into `where`, by the grown-up's add (10 at a time). */
async function seed(c, where, count) {
  for (let left = count; left > 0; left -= 10) {
    const r = await c.call("POST", "/api/stickers/grownup/add", { count: Math.min(10, left), where }, pin());
    assert.equal(r.status, 201, r.text);
  }
}

const GOAL = { name: "Fire station", kind: "bricks", pieces: 6 };
const ICE = { name: "An ice cream", icon: "ice-cream", cost: 3 };
/** A hand-over press: the price shown and a fresh submit id. */
const press = (p) => ({ cost: p.cost, submitId: crypto.randomUUID() });

test("every grown-up reward route needs the PIN, every time; a wrong one is refused and counts", async () => {
  const pip = await someone();
  const routes = [
    ["GET", "/api/stickers/grownup/rewards"],
    ["POST", "/api/stickers/grownup/goal", GOAL],
    ["POST", "/api/stickers/grownup/goal/remove", { goalId: crypto.randomUUID() }],
    ["POST", "/api/stickers/grownup/goal/handover", { goalId: crypto.randomUUID(), pieces: 6 }],
    ["POST", "/api/stickers/grownup/prizes", ICE],
    ["POST", `/api/stickers/grownup/prizes/${crypto.randomUUID()}`, ICE],
    ["POST", `/api/stickers/grownup/prizes/${crypto.randomUUID()}/remove`, {}],
    ["POST", `/api/stickers/grownup/prizes/${crypto.randomUUID()}/handover`, { cost: 3, submitId: crypto.randomUUID() }],
  ];
  for (const [m, url, body] of routes) {
    const none = await pip.call(m, url, body);
    assert.equal(none.status, 403, `${m} ${url}`);
    assert.equal(none.body.code, "pin_needed");
  }
  for (const [m, url, body] of routes.slice(0, 4)) {
    const wrong = await pip.call(m, url, body, pin("0000"));
    assert.equal(wrong.status, 403, `${m} ${url}`);
    assert.equal(wrong.body.code, "pin_wrong");
  }
  // The fifth wrong try locks it, whatever comes next.
  const locked = await pip.call("POST", "/api/stickers/grownup/goal", GOAL, pin("1111"));
  assert.equal(locked.status, 429);
  assert.equal((await pip.call("POST", "/api/stickers/grownup/goal", GOAL, pin())).status, 429);
  assert.equal(await q("select count(*)::int as n from build_goals").then((r) => r[0].n), 0, "nothing was written");
  // No PIN chosen yet: a 409, not a 401.
  const fresh = await someone([KID], { choosePin: false });
  assert.equal((await fresh.call("POST", "/api/stickers/grownup/goal", GOAL, pin())).status, 409);
  assert.ok(!logged.some((l) => l.includes(PIN) || l.includes("Fire station")), "no PIN and nothing typed in a log line");
});

test("an adult learner is refused every reward route and sees no goal or shelf", async () => {
  const sam = await someone([ADULT]);
  const book = await sam.call("GET", "/api/stickers");
  assert.equal(book.body.goal, null);
  assert.deepEqual(book.body.shelf, []);
  for (const [m, url, body] of [
    ["GET", "/api/stickers/grownup/rewards"],
    ["POST", "/api/stickers/grownup/goal", GOAL],
    ["POST", "/api/stickers/grownup/prizes", ICE],
  ]) {
    assert.equal((await sam.call(m, url, body, pin())).status, 403, `${m} ${url}`);
  }
});

test("a goal fills from the build, stickers placed before it count, and a finished one is handed over with the PIN", async () => {
  const pip = await someone();
  await seed(pip, "build", 4);
  const set = await pip.call("POST", "/api/stickers/grownup/goal", { ...GOAL, note: "in the hall cupboard" }, pin());
  assert.equal(set.status, 200, set.text);
  assert.deepEqual({ ...set.body.goal, id: undefined }, { id: undefined, name: "Fire station", kind: "bricks", pieces: 6, have: 4, complete: false, note: "in the hall cupboard", extra: 0 });
  const goalId = set.body.goal.id;
  // The child's book has the goal, without the grown-up's note.
  let book = (await pip.call("GET", "/api/stickers")).body;
  assert.deepEqual(book.goal, { id: goalId, name: "Fire station", kind: "bricks", pieces: 6, have: 4, complete: false });
  // Bad bodies.
  for (const body of [{ ...GOAL, pieces: 4 }, { ...GOAL, kind: "trains" }, { ...GOAL, name: "" }, [], null]) {
    assert.equal((await pip.call("POST", "/api/stickers/grownup/goal", body, pin())).status, 400, JSON.stringify(body));
  }
  // Not finished: a 409, nothing spent.
  const early = await pip.call("POST", "/api/stickers/grownup/goal/handover", { goalId, pieces: 6 }, pin());
  assert.equal(early.status, 409);
  assert.equal(early.body.code, "not_enough");
  // The child places a sticker on the build: the reply moves the goal on.
  await seed(pip, "waiting", 1);
  const waiting = (await pip.call("GET", "/api/stickers")).body.stickers.find((s) => s.pile === "waiting");
  const placed = await pip.call("POST", `/api/stickers/${waiting.id}/place`, { where: "build" });
  assert.equal(placed.status, 200);
  assert.equal(placed.body.goal.have, 5);
  await seed(pip, "build", 3);
  book = (await pip.call("GET", "/api/stickers")).body;
  assert.equal(book.goal.complete, true);
  assert.equal(book.goal.have, 6);
  // Another goal id is a 404; the right one hands it over.
  assert.equal((await pip.call("POST", "/api/stickers/grownup/goal/handover", { goalId: crypto.randomUUID(), pieces: 6 }, pin())).status, 404);
  const done = await pip.call("POST", "/api/stickers/grownup/goal/handover", { goalId, pieces: 6 }, pin());
  assert.equal(done.status, 200, done.text);
  assert.deepEqual([done.body.handOver.kind, done.body.handOver.name, done.body.handOver.cost, done.body.handOver.icon], ["build", "Fire station", 6, "bricks"]);
  assert.equal(done.body.goal, null);
  assert.equal(done.body.piles.build, 2, "two carry over");
  assert.equal(done.body.replayed, undefined);
  // Once only: a resend (the first reply lost) is the same hand-over again,
  // replayed for the celebration, nothing more spent.
  const again = await pip.call("POST", "/api/stickers/grownup/goal/handover", { goalId, pieces: 6 }, pin());
  assert.equal(again.status, 200, again.text);
  assert.deepEqual([again.body.replayed, again.body.handOver.id, again.body.piles.build], [true, done.body.handOver.id, 2]);
  const r = (await pip.call("GET", "/api/stickers/grownup/rewards", undefined, pin())).body;
  assert.equal(r.goal, null);
  assert.deepEqual(r.handOvers.map((h) => h.name), ["Fire station"]);
  // The spent stickers stay in the book, as spent; the ledger names them.
  book = (await pip.call("GET", "/api/stickers")).body;
  assert.equal(book.stickers.filter((s) => s.pile === "spent").length, 6);
  const ledger = (await pip.call("GET", "/api/stickers/grownup", undefined, pin())).body;
  assert.equal(ledger.moves.filter((m) => m.reason === "built").length, 6);
  // Removing a live goal leaves the build's stickers where they are.
  const next = (await pip.call("POST", "/api/stickers/grownup/goal", { name: "Car garage", kind: "cars", pieces: 20 }, pin())).body.goal;
  assert.equal(next.have, 2);
  assert.equal((await pip.call("POST", "/api/stickers/grownup/goal/remove", { goalId: next.id }, pin())).status, 200);
  assert.equal((await pip.call("GET", "/api/stickers")).body.piles.build, 2);
});

test("the prize shelf: added with the PIN, seen with progress, paid from the jar, and only the account's", async () => {
  const pip = await someone([KID, { ...KID, name: "Tove" }]);
  const tove = pip.made.learners[1];
  const add = await pip.call("POST", "/api/stickers/grownup/prizes", ICE, pin());
  assert.equal(add.status, 201, add.text);
  const ice = add.body.prize;
  const film = (await pip.call("POST", "/api/stickers/grownup/prizes", { name: "A film night", icon: "film", cost: 20 }, pin())).body.prize;
  const hers = (await pip.call("POST", "/api/stickers/grownup/prizes", { name: "Pony ride", icon: "teddy", cost: 1, onlyFor: tove.id }, pin())).body.prize;
  // Bad bodies; "only for" must be this account's kids learner.
  for (const body of [{ ...ICE, icon: "🍬" }, { ...ICE, cost: 0 }, { ...ICE, name: "x".repeat(25) }, { ...ICE, onlyFor: crypto.randomUUID() }]) {
    assert.equal((await pip.call("POST", "/api/stickers/grownup/prizes", body, pin())).status, 400, JSON.stringify(body));
  }
  // Pip's shelf: everything but Tove's, cheapest first.
  let book = (await pip.call("GET", "/api/stickers")).body;
  assert.deepEqual(book.shelf.map((p) => p.name), ["An ice cream", "A film night"]);
  assert.ok(!JSON.stringify(book).includes("Pony ride"), "another child's prize is never in the reply");
  // Can't afford: a 409, the jar untouched.
  await seed(pip, "jar", 4);
  const short = await pip.call("POST", `/api/stickers/grownup/prizes/${film.id}/handover`, press(film), pin());
  assert.equal(short.status, 409);
  assert.equal(short.body.code, "not_enough");
  // Tove's prize, from Pip's book: as if there were none.
  assert.equal((await pip.call("POST", `/api/stickers/grownup/prizes/${hers.id}/handover`, press(hers), pin())).status, 404);
  // Affordable: handed over, the jar's oldest three spent.
  const done = await pip.call("POST", `/api/stickers/grownup/prizes/${ice.id}/handover`, press(ice), pin());
  assert.equal(done.status, 200, done.text);
  assert.deepEqual([done.body.handOver.kind, done.body.handOver.name, done.body.handOver.icon, done.body.handOver.cost], ["prize", "An ice cream", "ice-cream", 3]);
  assert.equal(done.body.piles.jar, 1);
  // The grown-up corner sees the whole shelf and the account's kids learners.
  const r = (await pip.call("GET", "/api/stickers/grownup/rewards", undefined, pin())).body;
  assert.deepEqual(r.prizes.map((p) => p.name).sort(), ["A film night", "An ice cream", "Pony ride"]);
  assert.deepEqual(r.learners.map((l) => l.name), ["Pip", "Tove"]);
  assert.deepEqual(r.handOvers.map((h) => h.name), ["An ice cream"]);
  // Edit and remove.
  const edited = await pip.call("POST", `/api/stickers/grownup/prizes/${ice.id}`, { ...ICE, name: "Two ice creams", cost: 6 }, pin());
  assert.equal(edited.status, 200);
  assert.equal(edited.body.prize.cost, 6);
  assert.equal((await pip.call("POST", `/api/stickers/grownup/prizes/${ice.id}/remove`, {}, pin())).status, 200);
  assert.equal((await pip.call("POST", `/api/stickers/grownup/prizes/${ice.id}/remove`, {}, pin())).status, 404);
  assert.equal((await pip.call("POST", "/api/stickers/grownup/prizes/not-a-uuid/handover", {}, pin())).status, 404);
  // The hand-over kept its snapshot.
  assert.equal((await pip.call("GET", "/api/stickers/grownup/rewards", undefined, pin())).body.handOvers[0].name, "An ice cream");

  // Another account: can't see, change, remove or use this shelf.
  const ola = await someone([{ ...KID, name: "Ola" }]);
  await seed(ola, "jar", 30);
  assert.deepEqual((await ola.call("GET", "/api/stickers")).body.shelf, []);
  assert.equal((await ola.call("POST", `/api/stickers/grownup/prizes/${film.id}/handover`, press(film), pin())).status, 404);
  assert.equal((await ola.call("POST", `/api/stickers/grownup/prizes/${film.id}`, ICE, pin())).status, 404);
  assert.equal((await ola.call("POST", `/api/stickers/grownup/prizes/${film.id}/remove`, {}, pin())).status, 404);
  assert.equal((await ola.call("POST", "/api/stickers/grownup/prizes", { ...ICE, onlyFor: tove.id }, pin())).status, 400);
  const olaRewards = (await ola.call("GET", "/api/stickers/grownup/rewards", undefined, pin())).body;
  assert.deepEqual([olaRewards.prizes, olaRewards.handOvers, olaRewards.learners.map((l) => l.name)], [[], [], ["Ola"]]);
});

test("the shelf holds twelve", async () => {
  const pip = await someone();
  for (let i = 0; i < 12; i++) assert.equal((await pip.call("POST", "/api/stickers/grownup/prizes", { name: `Treat ${i}`, icon: "star", cost: i + 1 }, pin())).status, 201);
  const full = await pip.call("POST", "/api/stickers/grownup/prizes", ICE, pin());
  assert.equal(full.status, 409);
});

test("a hand-over names what the screen showed: changed since is a 409 reward_changed, and a resend replays", async () => {
  const pip = await someone();
  await seed(pip, "jar", 7);
  const ice = (await pip.call("POST", "/api/stickers/grownup/prizes", ICE, pin())).body.prize;
  const url = `/api/stickers/grownup/prizes/${ice.id}/handover`;
  // No price shown or no submit id: a 400, nothing spent.
  for (const body of [{}, { cost: 3 }, { submitId: crypto.randomUUID() }, { cost: 3, submitId: "x" }]) {
    assert.equal((await pip.call("POST", url, body, pin())).status, 400, JSON.stringify(body));
  }
  // Repriced in another tab: the screen's 3 is refused.
  assert.equal((await pip.call("POST", `/api/stickers/grownup/prizes/${ice.id}`, { ...ICE, cost: 4 }, pin())).status, 200);
  const stale = await pip.call("POST", url, { cost: 3, submitId: crypto.randomUUID() }, pin());
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, "reward_changed");
  assert.equal((await pip.call("GET", "/api/stickers")).body.piles.jar, 7);
  // One press sent twice: the same hand-over, paid once.
  const one = { cost: 4, submitId: crypto.randomUUID() };
  const first = await pip.call("POST", url, one, pin());
  assert.equal(first.status, 200, first.text);
  assert.equal(first.body.replayed, undefined);
  const again = await pip.call("POST", url, one, pin());
  assert.equal(again.status, 200);
  assert.equal(again.body.replayed, true);
  assert.equal(again.body.handOver.id, first.body.handOver.id);
  assert.equal(again.body.piles.jar, 3);
  assert.equal((await pip.call("GET", "/api/stickers/grownup/rewards", undefined, pin())).body.handOvers.length, 1);
  // A second press is a second hand-over, and the jar decides it.
  const second = await pip.call("POST", url, { cost: 4, submitId: crypto.randomUUID() }, pin());
  assert.equal(second.status, 409);
  assert.equal(second.body.code, "not_enough");
  // The build: pieces as shown; a goal changed since is reward_changed.
  await seed(pip, "build", 8);
  const g = (await pip.call("POST", "/api/stickers/grownup/goal", GOAL, pin())).body.goal;
  assert.equal((await pip.call("POST", "/api/stickers/grownup/goal", { ...GOAL, pieces: 8 }, pin())).status, 200);
  const changed = await pip.call("POST", "/api/stickers/grownup/goal/handover", { goalId: g.id, pieces: 6 }, pin());
  assert.equal(changed.status, 409);
  assert.equal(changed.body.code, "reward_changed");
  assert.equal((await pip.call("POST", "/api/stickers/grownup/goal/handover", { goalId: g.id }, pin())).status, 400);
  assert.equal((await pip.call("GET", "/api/stickers")).body.piles.build, 8);
  // Taken away in another tab: gone.
  assert.equal((await pip.call("POST", "/api/stickers/grownup/goal/remove", { goalId: g.id }, pin())).status, 200);
  assert.equal((await pip.call("POST", "/api/stickers/grownup/goal/handover", { goalId: g.id, pieces: 8 }, pin())).status, 404);
});

test("a prize only for a learner archived since still saves as it is, and names no one", async () => {
  const pip = await someone([KID, { ...KID, name: "Tove" }]);
  const tove = pip.made.learners[1];
  const hers = (await pip.call("POST", "/api/stickers/grownup/prizes", { name: "Pony ride", icon: "teddy", cost: 2, onlyFor: tove.id }, pin())).body.prize;
  await q("update learners set archived_at = now() where id = $1", [tove.id]);
  const r = (await pip.call("GET", "/api/stickers/grownup/rewards", undefined, pin())).body;
  assert.deepEqual(r.learners.map((l) => l.name), ["Pip"]);
  assert.equal(r.learnerId, pip.made.learners[0].id);
  assert.equal(r.prizes.find((p) => p.id === hers.id).onlyFor, tove.id, "still on the shelf, for the page to name as removed");
  // Its Save, as it is or repriced: fine. Cleared: for everyone.
  const kept = await pip.call("POST", `/api/stickers/grownup/prizes/${hers.id}`, { name: "Pony ride", icon: "teddy", cost: 3, onlyFor: tove.id }, pin());
  assert.equal(kept.status, 200, kept.text);
  assert.equal(kept.body.prize.onlyFor, tove.id);
  // A new prize (or another prize) can't name the archived learner.
  assert.equal((await pip.call("POST", "/api/stickers/grownup/prizes", { ...ICE, onlyFor: tove.id }, pin())).status, 400);
  const ice = (await pip.call("POST", "/api/stickers/grownup/prizes", ICE, pin())).body.prize;
  assert.equal((await pip.call("POST", `/api/stickers/grownup/prizes/${ice.id}`, { ...ICE, onlyFor: tove.id }, pin())).status, 400);
  // Pip's shelf never shows it; handing it over from Pip's book is a 404.
  assert.ok(!(await pip.call("GET", "/api/stickers")).body.shelf.some((p) => p.id === hers.id));
  await seed(pip, "jar", 3);
  assert.equal((await pip.call("POST", `/api/stickers/grownup/prizes/${hers.id}/handover`, { cost: 3, submitId: crypto.randomUUID() }, pin())).status, 404);
  const cleared = await pip.call("POST", `/api/stickers/grownup/prizes/${hers.id}`, { name: "Pony ride", icon: "teddy", cost: 3, onlyFor: null }, pin());
  assert.equal(cleared.body.prize.onlyFor, null);
  assert.ok((await pip.call("GET", "/api/stickers")).body.shelf.some((p) => p.id === hers.id));
});
