// Hand-overs racing on a real Postgres (scripts/db/rewards.ts): several
// prize hand-overs, a build hand-over and a grown-up's moves at once must
// spend each sticker once, never pay with a sticker that moved away, and
// leave the piles equal to the ledger's sums; adds racing at the shelf's
// cap let one through. PGlite runs one transaction at a time and can't
// show a race, so these run only when LINGO_TEST_PG_URL names a Postgres;
// skipped otherwise. A throwaway database per test (pg-scratch.mjs).
//   LINGO_TEST_PG_URL=postgres://localhost/some_scratch_db node --test scripts/tests/rewards.pg.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { applyMigrations } from "../db/migrations.mjs";
import * as schema from "../db/schema.ts";
import { createLearner, createUser } from "../db/accounts.ts";
import { addPrize, handOverGoal, handOverPrize, listPrizes, setGoal } from "../db/rewards.ts";
import { addStickers, moveSticker, movesOf } from "../db/stickers.ts";
import { pileCounts } from "../stickers.mjs";
import { PRIZE_SHELF_MAX } from "../../web/shared/rewards.ts";
import { KID } from "./http-session.mjs";
import { scratchDatabase } from "./pg-scratch.mjs";

const url = process.env.LINGO_TEST_PG_URL;
const skip = !url && "set LINGO_TEST_PG_URL to run";
const ROUNDS = 10;
const RACERS = 6;

async function withKid(t, fn) {
  const scratch = await scratchDatabase(url, "rewards");
  const pool = new pg.Pool({ connectionString: scratch.url, max: RACERS + 4 });
  t.after(async () => {
    await pool.end();
    await scratch.drop();
  });
  await applyMigrations(scratch.query);
  const db = drizzle(pool, { schema });
  const user = await createUser(db, { username: "racer", passwordHash: "x" });
  const learner = await createLearner(db, user.id, KID);
  await fn(pool, db, { userId: user.id, learnerId: learner.id });
}

/** The piles from the ledger, and the stickers.pile cache, must agree. */
async function consistent(pool, db, learnerId) {
  const sums = pileCounts(await movesOf(db, learnerId));
  const { rows } = await pool.query("select pile, count(*)::int as n from stickers where learner_id = $1 group by pile", [learnerId]);
  const cache = Object.fromEntries(rows.map((r) => [r.pile, r.n]));
  for (const k of ["waiting", "build", "jar", "spent", "removed"]) assert.equal(sums[k], cache[k] ?? 0, k);
  const dup = await pool.query("select sticker_id from sticker_moves where learner_id = $1 and to_pile = 'spent' group by sticker_id having count(*) > 1", [learnerId]);
  assert.equal(dup.rows.length, 0, "no sticker spent twice");
  return sums;
}

test("prize hand-overs and moves racing spend each sticker once and keep the piles the ledger's sums", { skip }, async (t) => {
  await withKid(t, async (pool, db, who) => {
    const prize = await addPrize(db, who.userId, { name: "Cookie", icon: "cookie", cost: 3, onlyForLearnerId: null });
    let paid = 0;
    for (let round = 0; round < ROUNDS; round++) {
      await addStickers(db, who.learnerId, [], 7, "jar", null);
      const { rows } = await pool.query("select id from stickers where learner_id = $1 and pile = 'jar' order by random() limit 2", [who.learnerId]);
      const out = await Promise.allSettled([
        ...Array.from({ length: RACERS }, () => handOverPrize(db, who, prize.id, { cost: 3, submitId: crypto.randomUUID() })),
        ...rows.map((r) => moveSticker(db, who.learnerId, r.id, "build", "moved")),
      ]);
      const won = out.slice(0, RACERS).filter((o) => o.status === "fulfilled");
      paid += won.length;
      for (const o of out.slice(0, RACERS)) if (o.status === "rejected") assert.equal(o.reason.why, "short", String(o.reason));
      const sums = await consistent(pool, db, who.learnerId);
      assert.equal(sums.spent, paid * 3);
      assert.ok(sums.jar >= 0);
    }
    assert.ok(paid >= ROUNDS * 1, "each round paid at least once");
  });
});

test("a build hand-over racing itself and a prize: one hand-over, the extras carry over", { skip }, async (t) => {
  await withKid(t, async (pool, db, who) => {
    for (let round = 0; round < ROUNDS; round++) {
      await addStickers(db, who.learnerId, [], 7, "build", null);
      await addStickers(db, who.learnerId, [], 3, "jar", null);
      const goal = await setGoal(db, who.learnerId, { name: `Build ${round}`, kind: "bricks", pieces: 6, note: null });
      const prize = await addPrize(db, who.userId, { name: `Treat ${round}`, icon: "star", cost: 3, onlyForLearnerId: null }).catch(() => null);
      const before = await consistent(pool, db, who.learnerId);
      const out = await Promise.allSettled([...Array.from({ length: RACERS }, () => handOverGoal(db, who.learnerId, goal.id, { pieces: 6 })), ...(prize ? [handOverPrize(db, who, prize.id, { cost: 3, submitId: crypto.randomUUID() })] : [])]);
      // One pays; the rest wait for it under the lock and replay it (ld-j09.4).
      const goals = out.slice(0, RACERS);
      assert.ok(goals.every((o) => o.status === "fulfilled"), `round ${round}`);
      assert.equal(goals.filter((o) => !o.value.replayed).length, 1, `round ${round}`);
      assert.equal(new Set(goals.map((o) => o.value.redemption.id)).size, 1, `round ${round}`);
      const sums = await consistent(pool, db, who.learnerId);
      assert.equal(sums.build, before.build - 6);
      await pool.query("update prizes set removed_at = now() where id = $1", [prize?.id ?? null]);
    }
  });
});

test("one press resent at once pays once; a goal changed mid hand-over spends nothing or the whole of what was shown", { skip }, async (t) => {
  await withKid(t, async (pool, db, who) => {
    const prize = await addPrize(db, who.userId, { name: "Cookie", icon: "cookie", cost: 3, onlyForLearnerId: null });
    for (let round = 0; round < ROUNDS; round++) {
      await addStickers(db, who.learnerId, [], 7, "jar", null);
      const before = await consistent(pool, db, who.learnerId);
      const one = { cost: 3, submitId: crypto.randomUUID() };
      const out = await Promise.allSettled(Array.from({ length: RACERS }, () => handOverPrize(db, who, prize.id, one)));
      assert.ok(out.every((o) => o.status === "fulfilled"), "every resend answers");
      assert.equal(new Set(out.map((o) => o.value.redemption.id)).size, 1, "one redemption");
      assert.equal(out.filter((o) => !o.value.replayed).length, 1, "one paid, the rest replayed");
      const sums = await consistent(pool, db, who.learnerId);
      assert.equal(sums.spent, before.spent + 3);
    }
    for (let round = 0; round < ROUNDS; round++) {
      await addStickers(db, who.learnerId, [], 8, "build", null);
      const goal = await setGoal(db, who.learnerId, { name: `Build ${round}`, kind: "bricks", pieces: 6, note: null });
      const before = await consistent(pool, db, who.learnerId);
      const [hand] = await Promise.allSettled([
        handOverGoal(db, who.learnerId, goal.id, { pieces: 6 }),
        setGoal(db, who.learnerId, { name: `Build ${round}`, kind: "bricks", pieces: 7, note: null }),
      ]);
      const sums = await consistent(pool, db, who.learnerId);
      if (hand.status === "fulfilled") assert.equal(sums.build, before.build - 6);
      else {
        assert.equal(hand.reason.why, "stale", String(hand.reason));
        assert.equal(sums.build, before.build);
      }
      await pool.query("delete from build_goals where learner_id = $1 and handed_over_at is null", [who.learnerId]);
    }
  });
});

test("adds racing at the shelf's cap let one through", { skip }, async (t) => {
  await withKid(t, async (pool, db, who) => {
    for (let i = 0; i < PRIZE_SHELF_MAX - 1; i++) await addPrize(db, who.userId, { name: `T${i}`, icon: "star", cost: 1, onlyForLearnerId: null });
    const out = await Promise.allSettled(Array.from({ length: RACERS }, (_, k) => addPrize(db, who.userId, { name: `R${k}`, icon: "star", cost: 1, onlyForLearnerId: null })));
    assert.equal(out.filter((o) => o.status === "fulfilled").length, 1);
    assert.equal((await listPrizes(db, who.userId)).length, PRIZE_SHELF_MAX);
  });
});
