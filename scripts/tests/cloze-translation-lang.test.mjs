// A gap sentence's translation shows only in the language's native
// language now (ld-rzu, migration 0029): written in another, it is kept but
// hidden, and shows again when the native language is changed back. A
// generated sentence records the language its call asked for. Every name
// here is made up.
//   node --test scripts/tests/cloze-translation-lang.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDb } from "./testdb.mjs";
import { createLearner, createUser } from "../db/accounts.ts";
import { clozeStates, shownTranslation, storeGenerated } from "../db/cloze.ts";
import { clozeKey } from "../cloze.mjs";

test("shownTranslation: only in today's native language, any case or spacing; never without a language", () => {
  const row = (translation, translationLang) => ({ translation, translationLang });
  assert.equal(shownTranslation(row("The bill.", "English"), "English"), "The bill.");
  assert.equal(shownTranslation(row("The bill.", " english "), "English"), "The bill.");
  assert.equal(shownTranslation(row("The bill.", "English"), "German"), null);
  assert.equal(shownTranslation(row("The bill.", null), "English"), null);
  assert.equal(shownTranslation(row(null, "English"), "English"), null);
});

test("a generated sentence records its call's language; the queue hides it in another and shows it again on the way back", async (t) => {
  const { db, query, close } = await freshDb();
  t.after(close);
  const user = await createUser(db, { username: "ada", passwordHash: "scrypt$x" });
  const robyn = await createLearner(db, user.id, { name: "Robyn", mode: "adult", nativeLanguage: "English", targetLanguage: "Spanish", level: "A2" });
  const profile = { id: robyn.language.id, learnerId: robyn.id };
  const [ph] = await query(
    `insert into phrases (learner_id, language_profile_id, lang, text, norm, meaning, source) values ($1, $2, 'es-MX', 'la cuenta', 'la cuenta', 'the bill', 'manual') returning id, text, meaning`,
    [robyn.id, robyn.language.id],
  );
  const sentence = "¿Me trae la cuenta, por favor?";
  await storeGenerated(db, profile, [{ phraseId: ph.id, phraseKey: clozeKey(ph), lang: "English", sentences: [{ sentence, start: 8, end: 17, translation: "Could you bring me the bill?" }] }]);
  assert.deepEqual(await query(`select translation_lang from cloze_items`), [{ translation_lang: "English" }]);

  const shown = async (native) => (await clozeStates(db, profile, [ph], { locale: "es-MX", level: "A2", native })).get(ph.id).items[0].translation;
  assert.equal(await shown("English"), "Could you bring me the bill?");
  assert.equal(await shown("German"), null, "learned from German now: hidden");
  assert.equal(await shown("English"), "Could you bring me the bill?", "and back again");
  assert.equal((await query(`select translation from cloze_items`))[0].translation, "Could you bring me the bill?", "never cleared");
});
