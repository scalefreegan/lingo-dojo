// Migrations 0030 and 0031 (ld-f85, families) on PGlite, from a 0029
// database: every account becomes the owner of a family of its own with its
// id, and its learners, prize shelf, grown-up PIN and sessions move to that
// family; the user_id columns are gone and the new keys hold. Every name
// here is made up.
//   node --test scripts/tests/db-migration-0031.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { applyMigrations, migrationsOnDisk } from "../db/migrations.mjs";

const sqlState = (e) => e?.code ?? e?.cause?.code;

test("0030 + 0031 on a 0029 database: each account's rows move to a family of its own", async (t) => {
  const pg = await PGlite.create({ extensions: { pg_trgm } });
  t.after(() => pg.close());
  const query = async (text, params) => (await pg.query(text, params)).rows;
  const disk = migrationsOnDisk();
  const i = disk.findIndex((m) => m.sql.some((s) => s.includes("0030 backfill")));
  assert.ok(i >= 0, "0030 is on disk");
  await applyMigrations(query, disk.slice(0, i));

  const [ada] = await query(`insert into users (username, password_hash) values ('ada', 'scrypt$x') returning id`);
  const [bo] = await query(`insert into users (username, password_hash) values ('bo', 'scrypt$x') returning id`);
  const [robyn] = await query(`insert into learners (user_id, name, mode) values ($1, 'Robyn', 'adult') returning id`, [ada.id]);
  const [kit] = await query(`insert into learners (user_id, name, mode) values ($1, 'Kit', 'kids') returning id`, [ada.id]);
  const [es] = await query(`insert into language_profiles (learner_id, target_language) values ($1, 'Spanish') returning id`, [robyn.id]);
  await query(`insert into learners (user_id, name, mode) values ($1, 'Bea', 'adult')`, [bo.id]);
  await query(`insert into prizes (user_id, name, icon, cost, only_for_learner_id) values ($1, 'Ice cream', 'ice-cream', 3, $2)`, [ada.id, kit.id]);
  await query(`insert into grownup_pins (user_id, pin_hash) values ($1, 'scrypt$pin')`, [ada.id]);
  await query(
    `insert into auth_sessions (id, user_id, learner_id, language_profile_id, expires_at) values ('hash-1', $1, $2, $3, now() + interval '1 day'), ('hash-2', $4, null, null, now() + interval '1 day')`,
    [ada.id, robyn.id, es.id, bo.id],
  );

  await applyMigrations(query, disk.slice(0, i + 2));

  assert.deepEqual(
    (await query(`select f.id, f.name, m.user_id, m.role from families f join family_members m on m.family_id = f.id order by f.name`)).map((r) => [r.id, r.name, r.user_id, r.role]),
    [
      [ada.id, "ada", ada.id, "owner"],
      [bo.id, "bo", bo.id, "owner"],
    ],
    "one family per account, with its id and username, the account its owner",
  );
  assert.deepEqual(
    (await query(`select name, family_id from learners order by name`)).map((r) => [r.name, r.family_id]),
    [
      ["Bea", bo.id],
      ["Kit", ada.id],
      ["Robyn", ada.id],
    ],
  );
  assert.deepEqual((await query(`select family_id, only_for_learner_id from prizes`))[0], { family_id: ada.id, only_for_learner_id: kit.id });
  assert.deepEqual((await query(`select family_id, pin_hash from grownup_pins`))[0], { family_id: ada.id, pin_hash: "scrypt$pin" });
  assert.deepEqual(
    (await query(`select id, user_id, family_id, learner_id from auth_sessions order by id`)).map((r) => [r.id, r.user_id, r.family_id, r.learner_id]),
    [
      ["hash-1", ada.id, ada.id, robyn.id],
      ["hash-2", bo.id, bo.id, null],
    ],
    "sessions keep their learner, now through the family",
  );
  for (const table of ["learners", "prizes", "grownup_pins"]) {
    const cols = await query(`select column_name from information_schema.columns where table_name = $1 and column_name = 'user_id'`, [table]);
    assert.deepEqual(cols, [], `${table}.user_id is gone`);
  }

  // The new keys: a session can't name another family's learner, nor a
  // family its user isn't in; a prize can't be only for another family's
  // learner; deleting a learner nulls only the session's learner.
  await assert.rejects(query(`update auth_sessions set learner_id = $1 where id = 'hash-2'`, [robyn.id]), (e) => sqlState(e) === "23503");
  await assert.rejects(query(`update auth_sessions set family_id = $1 where id = 'hash-2'`, [ada.id]), (e) => sqlState(e) === "23503");
  const [bea] = await query(`select id from learners where name = 'Bea'`);
  await assert.rejects(query(`insert into prizes (family_id, name, icon, cost, only_for_learner_id) values ($1, 'x', 'star', 1, $2)`, [ada.id, bea.id]), (e) => sqlState(e) === "23503");
  await query(`delete from learners where id = $1`, [robyn.id]);
  const [s1] = await query(`select user_id, family_id, learner_id from auth_sessions where id = 'hash-1'`);
  assert.deepEqual(s1, { user_id: ada.id, family_id: ada.id, learner_id: null }, "back to the picker, still signed in");
});
