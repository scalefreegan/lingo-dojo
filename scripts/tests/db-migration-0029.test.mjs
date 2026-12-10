// Migration 0029 (ld-rzu) on PGlite, from a 0028 database: every gap
// sentence with a translation is marked with its language's native
// language (the profile's own, else its learner's); one without stays null.
// Every name here is made up.
//   node --test scripts/tests/db-migration-0029.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { applyMigrations, migrationsOnDisk } from "../db/migrations.mjs";

test("0029 on a 0028 database: translations get their language's native language", async (t) => {
  const pg = await PGlite.create({ extensions: { pg_trgm } });
  t.after(() => pg.close());
  const query = async (text, params) => (await pg.query(text, params)).rows;
  const disk = migrationsOnDisk();
  const i = disk.findIndex((m) => m.sql.some((s) => s.includes("0029 backfill")));
  assert.ok(i >= 0, "0029 is on disk");
  await applyMigrations(query, disk.slice(0, i));

  const [user] = await query(`insert into users (username, password_hash) values ('ada', 'scrypt$x') returning id`);
  const [robyn] = await query(`insert into learners (user_id, name, mode, native_language) values ($1, 'Robyn', 'adult', 'English') returning id`, [user.id]);
  const [es] = await query(`insert into language_profiles (learner_id, target_language, native_language) values ($1, 'Spanish', 'German') returning id`, [robyn.id]);
  const [fr] = await query(`insert into language_profiles (learner_id, target_language, native_language) values ($1, 'French', '') returning id`, [robyn.id]);
  const item = async (lp, text, translation) => {
    const [ph] = await query(
      `insert into phrases (learner_id, language_profile_id, lang, text, norm, meaning, source) values ($1, $2, 'xx', $3, $3, 'm', 'manual') returning id`,
      [robyn.id, lp, text],
    );
    await query(
      `insert into cloze_items (phrase_id, learner_id, language_profile_id, phrase_key, origin, sentence, blank_start, blank_end, translation) values ($1, $2, $3, 'k', 'generated', $4, 0, 2, $5)`,
      [ph.id, robyn.id, lp, `${text} …`, translation],
    );
  };
  await item(es.id, "la cuenta", "Die Rechnung.");
  await item(es.id, "la mesa", null);
  await item(fr.id, "le pain", "The bread.");

  await applyMigrations(query, disk.slice(0, i + 1));
  const rows = await query(`select p.target_language, c.translation, c.translation_lang from cloze_items c join language_profiles p on p.id = c.language_profile_id order by p.target_language, c.translation nulls last`);
  assert.deepEqual(rows.map((r) => [r.target_language, r.translation, r.translation_lang]), [
    ["French", "The bread.", "English"],
    ["Spanish", "Die Rechnung.", "German"],
    ["Spanish", null, null],
  ]);
});
