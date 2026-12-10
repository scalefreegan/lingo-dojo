// A language's native language changes (ld-rzu): its gap sentences'
// translations, written in the old one, are dropped; the sentences stay;
// another language's are untouched; the same name again changes nothing.
// Every name here is made up.
//   node --test scripts/tests/cloze-native-change.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDb } from "./testdb.mjs";
import { createLanguageProfile, createLearner, createUser, updateLanguageProfile } from "../db/accounts.ts";

test("changing a language's native language drops its gap sentences' translations, nothing else", async (t) => {
  const { db, query, close } = await freshDb();
  t.after(close);
  const user = await createUser(db, { username: "ada", passwordHash: "scrypt$x" });
  const robyn = await createLearner(db, user.id, { name: "Robyn", mode: "adult", nativeLanguage: "English", targetLanguage: "Spanish", level: "A2" });
  const arabic = await createLanguageProfile(db, robyn.id, { targetLanguage: "Arabic", nativeLanguage: "English" });
  const seed = async (lp, text, sentence, translation) => {
    const [ph] = await query(
      `insert into phrases (learner_id, language_profile_id, lang, text, norm, meaning, source) values ($1, $2, 'xx', $3, $3, 'm', 'manual') returning id`,
      [robyn.id, lp.id, text],
    );
    await query(
      `insert into cloze_items (phrase_id, learner_id, language_profile_id, phrase_key, origin, sentence, blank_start, blank_end, translation) values ($1, $2, $3, 'k', 'generated', $4, 0, 2, $5)`,
      [ph.id, robyn.id, lp.id, sentence, translation],
    );
  };
  await seed(robyn.language, "la cuenta", "La cuenta, por favor.", "The bill, please.");
  await seed(arabic, "شكرا", "شكرا جزيلا.", "Thank you very much.");
  const items = () => query(`select c.sentence, c.translation, p.target_language from cloze_items c join language_profiles p on p.id = c.language_profile_id order by p.target_language`);

  // The same name (other spacing) is no change.
  await updateLanguageProfile(db, robyn.id, robyn.language.id, { nativeLanguage: " English " });
  assert.equal((await items())[1].translation, "The bill, please.");

  // Spanish now learned from German: its translation goes, its sentence stays; Arabic's stays.
  await updateLanguageProfile(db, robyn.id, robyn.language.id, { nativeLanguage: "German" });
  assert.deepEqual((await items()).map((r) => [r.target_language, r.sentence, r.translation]), [
    ["Arabic", "شكرا جزيلا.", "Thank you very much."],
    ["Spanish", "La cuenta, por favor.", null],
  ]);

  // A patch without the native language leaves translations alone.
  await updateLanguageProfile(db, robyn.id, arabic.id, { level: "A1" });
  assert.equal((await items())[0].translation, "Thank you very much.");
});
