// A spoken Practice answer corrected by hand (ld-vco6): what counts as an
// edit, and which answer a replayed result is about.
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerWords, recordedAnswer, wasEdited } from "../../web/src/spokenAnswer.ts";

const take = new Blob(["a"]);
const heard = { text: "soy mecanica", edited: false, take };
const fixed = { text: "soy mecánico", edited: true, take };
const reply = (answer, replayed) => ({ replayed, review: { answer } });

test("an edit is a change of words, not of spacing or of how an accent is encoded", () => {
  assert.equal(wasEdited(" soy  mecánico ", "soy mecánico"), false);
  assert.equal(wasEdited("sí", "si\u0301"), false);
  assert.equal(wasEdited("soy mecanica", "soy mecánico"), true);
  assert.equal(answerWords("soy\nmecánico "), "soy mecánico");
});

test("a result is about the last answer sent", () => {
  assert.deepEqual(recordedAnswer([heard, fixed], reply("soy mecánico", false)), { answer: fixed, superseded: false });
  assert.deepEqual(recordedAnswer([heard], reply("soy mecanica", true)), { answer: heard, superseded: false });
  assert.deepEqual(recordedAnswer([], reply("x", true)), { answer: null, superseded: false });
});

test("a replay after a lost reply is about the answer recorded, whichever way it was changed", () => {
  assert.deepEqual(recordedAnswer([heard, fixed], reply("soy mecanica", true)), { answer: heard, superseded: true });
  assert.deepEqual(recordedAnswer([fixed, heard], reply("soy mecánico", true)), { answer: fixed, superseded: true });
});
