// The learner's picture (ld-9sp): the fixed set's ids, and migration 0027's
// column, which checks only an id's shape.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AVATARS, AVATAR_GROUPS, avatarName, isAvatarId } from "../../web/shared/avatars.ts";
import { freshDb } from "./testdb.mjs";
import { ADULT, addUser } from "./http-session.mjs";

test("the set: unique ids the column's check takes, each named and in a group", () => {
  const ids = AVATARS.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length, "no id twice");
  assert.ok(ids.length >= 20, "a bunch to choose from");
  for (const a of AVATARS) {
    assert.match(a.id, /^[a-z][a-z0-9-]{0,39}$/, `${a.id} fits learners_avatar`);
    assert.ok(a.name.trim(), `${a.id} has a name`);
    assert.ok(AVATAR_GROUPS.includes(a.group), `${a.id}'s group is listed`);
  }
  for (const g of AVATAR_GROUPS) assert.ok(AVATARS.some((a) => a.group === g), `${g} is not empty`);
  assert.equal(isAvatarId("panda"), true);
  for (const no of ["", "Panda", "panda ", "constructor", "__proto__", null, undefined, 3]) assert.equal(isAvatarId(no), false, String(no));
  assert.equal(avatarName("robot-gizmo"), "Gizmo the robot");
  assert.equal(avatarName("retired-one"), null);
  assert.equal(avatarName(null), null);
});

test("0027: learners.avatar is null until picked, and takes an id's shape only", async (t) => {
  const testDb = await freshDb();
  t.after(() => testDb.close());
  const { query } = testDb;
  const { learners } = await addUser(testDb.db, "faces", undefined, { learners: [ADULT] });
  const [sam] = learners;
  const read = async () => (await query("select avatar from learners where id = $1", [sam.id]))[0].avatar;
  assert.equal(await read(), null);
  await query("update learners set avatar = 'owl' where id = $1", [sam.id]);
  assert.equal(await read(), "owl");
  // The set is the code's, not the database's: a well-formed id the code
  // no longer draws stays a valid row (the page shows the initial).
  await query("update learners set avatar = 'retired-one' where id = $1", [sam.id]);
  for (const bad of ["", "Owl", "owl!", "9lives", "https://example.com/a.png", "x".repeat(41)]) {
    await assert.rejects(query("update learners set avatar = $2 where id = $1", [sam.id, bad]), /learners_avatar/, bad);
  }
  await query("update learners set avatar = null where id = $1", [sam.id]);
  assert.equal(await read(), null);
});
