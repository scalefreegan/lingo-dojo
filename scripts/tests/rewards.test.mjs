// The big build and the prize shelf (ld-j09.3; docs/DATA.md §The big build
// and the prize shelf): the pure rules (the picture's layout and scaling,
// the progress maths, the bodies, which stickers a hand-over takes) and
// the queries on an in-process PGlite (scripts/db/rewards.ts): pile sums
// after a spend and a hand-over, carry-over, one live goal, the shelf's
// cap, two hand-overs racing, and ownership across learners and accounts.
//   node --test scripts/tests/rewards.test.mjs

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { buildLayout, drawnCount, filledPieces, MAX_DRAWN, CAR_PARTS } from "../../web/shared/build.ts";
import { goalProgress, prizeProgress, PRIZE_SHELF_MAX, PRIZE_ICONS, PRIZE_SUGGESTIONS, readWhole } from "../../web/shared/rewards.ts";
import { oldestFirst, readGoal, readGoalHandOver, readPrize, readPrizeHandOver } from "../rewards.mjs";
import { pileCounts } from "../stickers.mjs";
import { freshDb } from "./testdb.mjs";
import { KID, addUser } from "./http-session.mjs";

/* -------------------------------- pure rules -------------------------------- */

test("the build's picture is deterministic, fills in order, and scales", () => {
  for (const kind of ["bricks", "cars", "other"]) {
    for (const pieces of [5, 20, 37, 60, 61, 300, 500]) {
      const a = buildLayout(kind, pieces);
      assert.deepEqual(a, buildLayout(kind, pieces), `${kind} ${pieces} draws the same twice`);
      const drawn = drawnCount(kind, pieces);
      assert.equal(a.pieces.length, drawn);
      assert.ok(drawn <= MAX_DRAWN && drawn >= 4);
      if (kind === "cars") assert.equal(drawn % CAR_PARTS, 0, "cars come whole");
      assert.deepEqual(a.pieces.map((p) => p.i), a.pieces.map((_, i) => i), "numbered in the filling order");
      for (const p of a.pieces) assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= a.width + 1e-9 && p.y + p.h <= a.height + 1e-9, `${kind} ${pieces}: inside the picture`);
      // None filled at 0, all at the goal, never early, one step at a time.
      assert.equal(filledPieces(pieces, drawn, 0), 0);
      assert.equal(filledPieces(pieces, drawn, pieces), drawn);
      assert.equal(filledPieces(pieces, drawn, pieces - 1) < drawn, true, "the last piece waits for the last sticker");
      let prev = 0;
      for (let h = 0; h <= pieces; h++) {
        const f = filledPieces(pieces, drawn, h);
        assert.ok(f >= prev && f - prev <= 1);
        prev = f;
      }
      assert.equal(filledPieces(pieces, drawn, pieces + 50), drawn, "extras draw nothing more");
    }
  }
  // Twenty stickers: one brick each, a five-row pyramid laid bottom up.
  const twenty = buildLayout("bricks", 20);
  assert.equal(twenty.pieces.length, 20);
  assert.ok(twenty.pieces[0].y > twenty.pieces[19].y, "the first brick is at the bottom");
  // Three hundred: sixty bricks, five stickers a brick.
  assert.equal(drawnCount("bricks", 300), 60);
  assert.equal(filledPieces(300, 60, 4), 0);
  assert.equal(filledPieces(300, 60, 5), 1);
  // Cars: body, cabin, wheel, wheel.
  assert.deepEqual(buildLayout("cars", 20).pieces.slice(0, 4).map((p) => p.shape), ["body", "cabin", "wheel", "wheel"]);
});

test("progress toward a goal and a prize", () => {
  assert.deepEqual(goalProgress(7, 20), { have: 7, left: 13, extra: 0, complete: false, share: 0.35 });
  assert.deepEqual(goalProgress(23, 20), { have: 20, left: 0, extra: 3, complete: true, share: 1 });
  assert.deepEqual(prizeProgress(4, 10), { left: 6, share: 0.4, afford: false });
  assert.deepEqual(prizeProgress(12, 10), { left: 0, share: 1, afford: true });
  assert.deepEqual(prizeProgress(0, 1), { left: 1, share: 0, afford: false });
});

test("the bodies a grown-up sends", () => {
  assert.deepEqual(readGoal({ name: "  The   fire station ", kind: "bricks", pieces: 40 }).value, { name: "The fire station", kind: "bricks", pieces: 40, note: null });
  assert.ok(readGoal({ name: "x".repeat(41), kind: "bricks", pieces: 40 }).error);
  assert.ok(readGoal({ name: "Cars", kind: "trains", pieces: 40 }).error);
  for (const pieces of [4, 501, 2.5, "40"]) assert.ok(readGoal({ name: "Cars", kind: "cars", pieces }).error, String(pieces));
  assert.ok(readGoal({ name: "Cars", kind: "cars", pieces: 9, note: "n".repeat(121) }).error);
  assert.equal(readGoal({ name: "Cars", kind: "cars", pieces: 9, note: " from the shop " }).value.note, "from the shop");
  assert.deepEqual(readPrize({ name: "An ice cream", icon: "ice-cream", cost: 10 }).value, { name: "An ice cream", icon: "ice-cream", cost: 10, onlyFor: null });
  assert.ok(readPrize({ name: "A".repeat(25), icon: "film", cost: 10 }).error);
  assert.ok(readPrize({ name: "Sweets", icon: "🍬", cost: 10 }).error, "only the fixed icons");
  assert.ok(readPrize({ name: "Sweets", icon: "__proto__", cost: 10 }).error);
  for (const cost of [0, 1000, 1.5]) assert.ok(readPrize({ name: "Sweets", icon: "cookie", cost }).error);
  assert.ok(readPrize({ name: "Sweets", icon: "cookie", cost: 3, onlyFor: "pip" }).error);
  for (const s of PRIZE_SUGGESTIONS) assert.ok(readPrize(s).value, s.name);
  assert.ok(Object.keys(PRIZE_ICONS).every((k) => /^[a-z][a-z-]{0,23}$/.test(k)), "every icon id fits the column's check");
  // A hand-over names what the screen showed, and a prize's its own id.
  const goalId = crypto.randomUUID();
  assert.deepEqual(readGoalHandOver({ goalId, pieces: 30 }).value, { goalId, pieces: 30 });
  assert.ok(readGoalHandOver({ goalId }).error, "pieces as shown is required");
  const submitId = crypto.randomUUID();
  assert.deepEqual(readPrizeHandOver({ cost: 10, submitId }).value, { cost: 10, submitId });
  for (const bad of [{ cost: 10 }, { submitId }, { cost: 0, submitId }, { cost: 10, submitId: "short" }, { cost: 10, submitId: "has space in it" }]) {
    assert.ok(readPrizeHandOver(bad).error, JSON.stringify(bad));
  }
});

test("a typed number is read on save, never clamped on the way", () => {
  assert.deepEqual(readWhole("100", 5, 500), { value: 100 });
  assert.deepEqual(readWhole(" 5 ", 5, 500), { value: 5 });
  for (const t of ["1", "10", "4", "501", "", "1.5", "-5", "1e2", "abc", "9999999"]) {
    const r = readWhole(t, t === "10" ? 11 : 5, 500);
    assert.equal(r.error, `Type a whole number from ${t === "10" ? 11 : 5} to 500.`, t);
  }
});

test("a hand-over takes the stickers there longest, then the oldest made", () => {
  const rows = [
    { id: "c", placedAt: "2026-11-03T00:00:00Z", made: 9 },
    { id: "a", placedAt: "2026-11-01T00:00:00Z", made: 5 },
    { id: "b", placedAt: "2026-11-01T00:00:00Z", made: 2 },
    { id: "d", placedAt: "2026-11-02T00:00:00Z", made: 1 },
  ];
  assert.deepEqual(oldestFirst(rows, 3).map((r) => r.id), ["b", "a", "d"]);
  assert.equal(oldestFirst(rows, 5), null, "short");
  assert.equal(oldestFirst(rows, 0), null);
});

/* --------------------------------- database --------------------------------- */

const testDb = await freshDb();
after(() => testDb.close());
const { db, query: q } = testDb;
const { addStickers, moveSticker, movesOf } = await import("../db/stickers.ts");
const R = await import("../db/rewards.ts");

let n = 0;
async function family(learners = [KID]) {
  return addUser(db, `family${++n}`, undefined, { learners });
}
/** What the screen showed for a prize, with a fresh submit id (one press). */
const seen = (p) => ({ cost: p.cost, submitId: crypto.randomUUID() });
const piles = async (learnerId) => pileCounts(await movesOf(db, learnerId));
/** `count` stickers straight into a pile, one call each (so each has its own time). */
async function seed(learnerId, pile, count, start = Date.UTC(2026, 10, 1)) {
  for (let i = 0; i < count; i++) await addStickers(db, learnerId, [], 1, pile, null, new Date(start + i * 60_000));
}

test("a build hand-over consumes the goal's pieces, oldest first, and the extras carry over", async () => {
  const { learners: [pip] } = await family();
  // Placed before any goal existed: they count toward the first one.
  await seed(pip.id, "build", 7);
  const g = await R.setGoal(db, pip.id, { name: "Fire station", kind: "bricks", pieces: 5, note: null });
  assert.equal((await R.liveGoal(db, pip.id)).id, g.id);
  // One live goal: setting again changes it.
  const g2 = await R.setGoal(db, pip.id, { name: "Fire station", kind: "bricks", pieces: 6, note: "on the shelf in the hall" });
  assert.equal(g2.id, g.id);
  assert.equal(g2.pieces, 6);
  const oldest = (await q("select id from stickers where learner_id = $1 order by placed_at limit 6", [pip.id])).map((r) => r.id);
  const done = await R.handOverGoal(db, pip.id, g.id, { pieces: 6 }, new Date(Date.UTC(2026, 10, 5)));
  assert.deepEqual(done.spent.sort(), oldest.sort());
  assert.equal(done.redemption.kind, "build");
  assert.equal(done.redemption.cost, 6);
  assert.equal(done.redemption.name, "Fire station");
  const p = await piles(pip.id);
  assert.equal(p.build, 1, "one carries over");
  assert.equal(p.spent, 6);
  // The cache agrees with the ledger.
  const [{ cached }] = await q("select count(*)::int as cached from stickers where learner_id = $1 and pile = 'spent'", [pip.id]);
  assert.equal(cached, 6);
  const moves = await q("select reason, from_pile, to_pile, redemption_id from sticker_moves where learner_id = $1 and to_pile = 'spent'", [pip.id]);
  assert.ok(moves.every((m) => m.reason === "built" && m.from_pile === "build" && m.redemption_id === done.redemption.id));
  assert.equal(done.replayed, false);
  // Handed over: no live goal; a resend (its first reply lost) replays the
  // same redemption and spends nothing; with other pieces it is stale; a
  // new goal starts from the carry-over.
  assert.equal(await R.liveGoal(db, pip.id), undefined);
  const again = await R.handOverGoal(db, pip.id, g.id, { pieces: 6 });
  assert.deepEqual([again.replayed, again.redemption.id, again.spent], [true, done.redemption.id, []]);
  assert.deepEqual([(await piles(pip.id)).build, (await piles(pip.id)).spent], [1, 6], "the replay spent nothing");
  await assert.rejects(R.handOverGoal(db, pip.id, g.id, { pieces: 7 }), (e) => e instanceof R.RewardRefused && e.why === "stale");
  // No goal of this learner's by that id at all: gone.
  await assert.rejects(R.handOverGoal(db, pip.id, crypto.randomUUID(), { pieces: 6 }), (e) => e instanceof R.RewardRefused && e.why === "gone");
  const next = await R.setGoal(db, pip.id, { name: "Car garage", kind: "cars", pieces: 5, note: null });
  assert.notEqual(next.id, g.id);
  await assert.rejects(R.handOverGoal(db, pip.id, next.id, { pieces: 5 }), (e) => e instanceof R.RewardRefused && e.why === "short");
  assert.equal((await piles(pip.id)).build, 1, "a refused hand-over writes nothing");
  // A second live goal can't exist even past the code.
  await assert.rejects(q("insert into build_goals (learner_id, name, kind, pieces) values ($1, 'x', 'other', 5)", [pip.id]));
});

test("a prize is paid from the jar's oldest stickers, snapshotted, and the jar must hold its cost", async () => {
  const { user, learners: [pip] } = await family();
  await seed(pip.id, "jar", 4);
  await seed(pip.id, "build", 2);
  const ice = await R.addPrize(db, user.id, { name: "An ice cream", icon: "ice-cream", cost: 3, onlyForLearnerId: null });
  const film = await R.addPrize(db, user.id, { name: "A film night", icon: "film", cost: 5, onlyForLearnerId: null });
  await assert.rejects(R.handOverPrize(db, { familyId: user.id, learnerId: pip.id }, film.id, seen(film)), (e) => e.why === "short");
  const oldest = (await q("select id from stickers where learner_id = $1 and pile = 'jar' order by placed_at limit 3", [pip.id])).map((r) => r.id);
  const done = await R.handOverPrize(db, { familyId: user.id, learnerId: pip.id }, ice.id, seen(ice));
  assert.deepEqual(done.spent.sort(), oldest.sort());
  assert.deepEqual(await piles(pip.id), { waiting: 0, build: 2, jar: 1, removed: 0, spent: 3 }, "the build is untouched");
  // The snapshot stays when the prize changes or goes.
  await R.editPrize(db, user.id, ice.id, { name: "Two ice creams", icon: "ice-cream", cost: 6, onlyForLearnerId: null });
  assert.equal(await R.removePrize(db, user.id, ice.id), true);
  assert.equal(await R.removePrize(db, user.id, ice.id), false);
  const [h] = await R.handOversOf(db, pip.id);
  assert.deepEqual([h.kind, h.name, h.icon, h.cost, h.prizeId], ["prize", "An ice cream", "ice-cream", 3, ice.id]);
  await assert.rejects(R.handOverPrize(db, { familyId: user.id, learnerId: pip.id }, ice.id, seen(ice)), (e) => e.why === "gone", "a removed prize is gone");
  // A spent sticker can't be moved back by a grown-up.
  await assert.rejects(moveSticker(db, pip.id, oldest[0], "jar", "moved"), (e) => e.why === "gone");
});

test("two hand-overs racing spend each sticker once", async () => {
  const { user, learners: [pip] } = await family();
  await seed(pip.id, "jar", 5);
  const a = await R.addPrize(db, user.id, { name: "Cookie", icon: "cookie", cost: 3, onlyForLearnerId: null });
  const b = await R.addPrize(db, user.id, { name: "Cake", icon: "cake", cost: 3, onlyForLearnerId: null });
  const who = { familyId: user.id, learnerId: pip.id };
  const out = await Promise.allSettled([R.handOverPrize(db, who, a.id, seen(a)), R.handOverPrize(db, who, b.id, seen(b)), R.handOverPrize(db, who, a.id, seen(a))]);
  assert.equal(out.filter((o) => o.status === "fulfilled").length, 1, "five stickers pay for one three-sticker prize");
  assert.ok(out.filter((o) => o.status === "rejected").every((o) => o.reason.why === "short"));
  assert.deepEqual(await piles(pip.id), { waiting: 0, build: 0, jar: 2, removed: 0, spent: 3 });
  const [{ dup }] = await q("select count(*)::int as dup from (select sticker_id from sticker_moves where learner_id = $1 and to_pile = 'spent' group by sticker_id having count(*) > 1) d", [pip.id]);
  assert.equal(dup, 0);
  // A grown-up's move racing a hand-over: the ledger stays a sum either way.
  await seed(pip.id, "jar", 1);
  const jarIds = (await q("select id from stickers where learner_id = $1 and pile = 'jar'", [pip.id])).map((r) => r.id);
  await Promise.allSettled([R.handOverPrize(db, who, b.id, seen(b)), moveSticker(db, pip.id, jarIds[0], "build", "moved")]);
  const p = await piles(pip.id);
  const cache = Object.fromEntries((await q("select pile, count(*)::int as n from stickers where learner_id = $1 group by pile", [pip.id])).map((r) => [r.pile, r.n]));
  for (const k of ["build", "jar", "spent"]) assert.equal(p[k], cache[k] ?? 0, k);
});

test("the shelf holds twelve, is the account's, and 'only for' keeps a prize from the other children", async () => {
  const { user, learners: [pip, tove] } = await family([KID, { ...KID, name: "Tove" }]);
  const other = await family([{ ...KID, name: "Ola" }]);
  const made = [];
  for (let i = 0; i < PRIZE_SHELF_MAX; i++) made.push(await R.addPrize(db, user.id, { name: `Treat ${i}`, icon: "star", cost: i + 1, onlyForLearnerId: null }));
  await assert.rejects(R.addPrize(db, user.id, { name: "One more", icon: "star", cost: 1, onlyForLearnerId: null }), (e) => e.why === "full");
  // Racing adds at the cap: only one gets in after a removal.
  await R.removePrize(db, user.id, made[0].id);
  const race = await Promise.allSettled([1, 2, 3].map((k) => R.addPrize(db, user.id, { name: `Race ${k}`, icon: "star", cost: 1, onlyForLearnerId: null })));
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await R.listPrizes(db, user.id)).length, PRIZE_SHELF_MAX);
  // Only for Tove: on her shelf, not Pip's.
  await R.removePrize(db, user.id, made[1].id);
  const hers = await R.addPrize(db, user.id, { name: "Pony ride", icon: "teddy", cost: 2, onlyForLearnerId: tove.id });
  assert.ok((await R.listPrizes(db, user.id, tove.id)).some((p) => p.id === hers.id));
  assert.ok(!(await R.listPrizes(db, user.id, pip.id)).some((p) => p.id === hers.id));
  await seed(pip.id, "jar", 3);
  await assert.rejects(R.handOverPrize(db, { familyId: user.id, learnerId: pip.id }, hers.id, seen(hers)), (e) => e.why === "gone");
  // Another account sees none of it, and can't use it.
  assert.deepEqual(await R.listPrizes(db, other.user.id), []);
  await seed(other.learners[0].id, "jar", 5);
  await assert.rejects(R.handOverPrize(db, { familyId: other.user.id, learnerId: other.learners[0].id }, made[2].id, seen(made[2])), (e) => e.why === "gone");
  assert.equal(await R.editPrize(db, other.user.id, made[2].id, { name: "Mine now", icon: "star", cost: 1, onlyForLearnerId: null }), undefined);
  assert.equal(await R.removePrize(db, other.user.id, made[2].id), false);
  // "Only for" can only name the account's own learner (the composite key).
  await assert.rejects(q("insert into prizes (family_id, name, icon, cost, only_for_learner_id) values ($1, 'x', 'star', 1, $2)", [other.user.id, pip.id]));
  // A goal is the learner's own.
  const g = await R.setGoal(db, pip.id, { name: "Bricks", kind: "bricks", pieces: 5, note: null });
  assert.equal(await R.liveGoal(db, tove.id), undefined);
  await assert.rejects(R.handOverGoal(db, tove.id, g.id, { pieces: 5 }), (e) => e.why === "gone");
  assert.equal(await R.removeGoal(db, tove.id, g.id), false);
  assert.equal(await R.removeGoal(db, pip.id, g.id), true);
});

test("a learner's goal, hand-overs and only-for prizes go with the learner", async () => {
  const { user, learners: [pip] } = await family();
  await seed(pip.id, "build", 5);
  const g = await R.setGoal(db, pip.id, { name: "Bricks", kind: "bricks", pieces: 5, note: null });
  await R.handOverGoal(db, pip.id, g.id, { pieces: 5 });
  await R.addPrize(db, user.id, { name: "Just for Pip", icon: "gift", cost: 1, onlyForLearnerId: pip.id });
  const shared = await R.addPrize(db, user.id, { name: "For all", icon: "gift", cost: 1, onlyForLearnerId: null });
  await q("delete from learners where id = $1", [pip.id]);
  for (const t of ["build_goals", "redemptions", "stickers", "sticker_moves"]) {
    const [{ left }] = await q(`select count(*)::int as left from ${t} where learner_id = $1`, [pip.id]);
    assert.equal(left, 0, t);
  }
  assert.deepEqual((await R.listPrizes(db, user.id)).map((p) => p.id), [shared.id]);
});

test("a hand-over pays the price the screen showed, and a resend of it pays nothing", async () => {
  const { user, learners: [pip] } = await family();
  await seed(pip.id, "jar", 7);
  const who = { familyId: user.id, learnerId: pip.id };
  const ice = await R.addPrize(db, user.id, { name: "An ice cream", icon: "ice-cream", cost: 3, onlyForLearnerId: null });
  // Repriced elsewhere after the screen was drawn: refused, nothing spent.
  await R.editPrize(db, user.id, ice.id, { name: "An ice cream", icon: "ice-cream", cost: 4, onlyForLearnerId: null });
  await assert.rejects(R.handOverPrize(db, who, ice.id, { cost: 3, submitId: crypto.randomUUID() }), (e) => e.why === "stale");
  assert.equal((await piles(pip.id)).jar, 7);
  // One press, sent three times (a retry, a double tap): one hand-over.
  const press = { cost: 4, submitId: crypto.randomUUID() };
  const first = await R.handOverPrize(db, who, ice.id, press);
  assert.equal(first.replayed, false);
  const again = await Promise.all([R.handOverPrize(db, who, ice.id, press), R.handOverPrize(db, who, ice.id, press)]);
  for (const a of again) {
    assert.equal(a.replayed, true);
    assert.equal(a.redemption.id, first.redemption.id);
    assert.deepEqual(a.spent, []);
  }
  assert.equal((await piles(pip.id)).jar, 3);
  assert.equal((await R.handOversOf(db, pip.id)).length, 1);
  // A replay stands even after the price changes again (it is the first reply).
  await R.editPrize(db, user.id, ice.id, { name: "An ice cream", icon: "ice-cream", cost: 2, onlyForLearnerId: null });
  assert.equal((await R.handOverPrize(db, who, ice.id, press)).redemption.cost, 4);
  // The same id for another prize is no replay of this one.
  const cake = await R.addPrize(db, user.id, { name: "Cake", icon: "cake", cost: 1, onlyForLearnerId: null });
  await assert.rejects(R.handOverPrize(db, who, cake.id, { cost: 1, submitId: press.submitId }), (e) => e.why === "stale");
  // Two presses are two hand-overs, as far as the jar goes: 3 pay for one 2 and no second.
  const two = await Promise.allSettled([1, 2].map(() => R.handOverPrize(db, who, ice.id, { cost: 2, submitId: crypto.randomUUID() })));
  assert.equal(two.filter((o) => o.status === "fulfilled").length, 1);
  assert.ok(two.filter((o) => o.status === "rejected").every((o) => o.reason.why === "short"));
  await seed(pip.id, "jar", 3);
  const both = await Promise.allSettled([1, 2].map(() => R.handOverPrize(db, who, ice.id, { cost: 2, submitId: crypto.randomUUID() })));
  assert.equal(both.filter((o) => o.status === "fulfilled").length, 2, "4 in the jar pay for two");
  assert.deepEqual(await piles(pip.id), { waiting: 0, build: 0, jar: 0, removed: 0, spent: 10 });
  // The database holds it too: one row per (learner, submit id), and a
  // prize's hand-over always has one.
  await assert.rejects(q("insert into redemptions (learner_id, kind, prize_id, name, icon, cost, submit_id) values ($1, 'prize', $2, 'x', 'gift', 1, $3)", [pip.id, ice.id, press.submitId]));
  await assert.rejects(q("insert into redemptions (learner_id, kind, prize_id, name, icon, cost) values ($1, 'prize', $2, 'x', 'gift', 1)", [pip.id, ice.id]));
});

test("a goal changed or taken away while it is handed over: refused, nothing spent", async () => {
  const { learners: [pip] } = await family();
  await seed(pip.id, "build", 12);
  const g = await R.setGoal(db, pip.id, { name: "Bricks", kind: "bricks", pieces: 10, note: null });
  // Made bigger elsewhere (still finished): the hand-over saw 10, so no.
  await R.setGoal(db, pip.id, { name: "Bricks", kind: "bricks", pieces: 12, note: null });
  await assert.rejects(R.handOverGoal(db, pip.id, g.id, { pieces: 10 }), (e) => e.why === "stale");
  assert.equal((await piles(pip.id)).build, 12);
  // Racing: a change and a hand-over of what was shown; one order or the other, never a mix.
  const race = await Promise.allSettled([R.handOverGoal(db, pip.id, g.id, { pieces: 12 }), R.setGoal(db, pip.id, { name: "Bricks", kind: "bricks", pieces: 11, note: null })]);
  const p = await piles(pip.id);
  if (race[0].status === "fulfilled") assert.deepEqual([p.build, p.spent], [0, 12]);
  else {
    assert.equal(race[0].reason.why, "stale");
    assert.deepEqual([p.build, p.spent], [12, 0]);
  }
  // Taken away, then handed over: gone, nothing spent.
  await seed(pip.id, "build", 12 - (await piles(pip.id)).build);
  const g3 = await R.setGoal(db, pip.id, { name: "Cars", kind: "cars", pieces: 8, note: null });
  assert.equal(await R.removeGoal(db, pip.id, g3.id), true);
  await assert.rejects(R.handOverGoal(db, pip.id, g3.id, { pieces: 8 }), (e) => e.why === "gone");
  assert.equal((await piles(pip.id)).build, 12);
});
