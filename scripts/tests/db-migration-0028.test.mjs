// Migration 0028 (ld-6uq) on PGlite, from a 0027 database: every language
// profile already there is learned from its learner's native language,
// archived ones too; a learner with none leaves it blank. Plain ALTER and
// UPDATE … FROM: nothing PostgreSQL 18 only. Every name here is made up.
//   node --test scripts/tests/db-migration-0028.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { applyMigrations, migrationState, migrationsOnDisk } from "../db/migrations.mjs";

test("0028 on a 0027 database: each profile takes its learner's native language", async (t) => {
  const pg = await PGlite.create({ extensions: { pg_trgm } });
  t.after(() => pg.close());
  const query = async (text, params) => (await pg.query(text, params)).rows;
  const disk = migrationsOnDisk();
  const i = disk.findIndex((m) => m.sql.some((s) => s.includes("0028 backfill")));
  assert.ok(i >= 0, "0028 is on disk");
  await applyMigrations(query, disk.slice(0, i));

  const [user] = await query(`insert into users (username, password_hash) values ('ada', 'scrypt$x') returning id`);
  const [robyn] = await query(`insert into learners (user_id, name, mode, native_language) values ($1, 'Robyn', 'adult', 'English') returning id`, [user.id]);
  const [ash] = await query(`insert into learners (user_id, name, mode) values ($1, 'Ash', 'adult') returning id`, [user.id]);
  await query(`insert into language_profiles (learner_id, target_language) values ($1, 'Spanish'), ($1, 'German')`, [robyn.id]);
  await query(`insert into language_profiles (learner_id, target_language, archived_at) values ($1, 'French', now())`, [robyn.id]);
  await query(`insert into language_profiles (learner_id, target_language) values ($1, 'Arabic')`, [ash.id]);

  await applyMigrations(query, disk.slice(0, i + 1));
  assert.equal((await migrationState(query, disk.slice(0, i + 1))).status, "current");
  const rows = await query(`select target_language, native_language from language_profiles order by target_language`);
  assert.deepEqual(rows.map((r) => [r.target_language, r.native_language]), [
    ["Arabic", ""],
    ["French", "English"],
    ["German", "English"],
    ["Spanish", "English"],
  ]);
});
