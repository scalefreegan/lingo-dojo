// What the picker says a learner speaks (web/src/learners.ts, ld-6uq).
//   node --test scripts/tests/learners-speaks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

const { speaks } = await import("../../web/src/learners.ts");
const g = (n) => ({ native_language: n });

test("speaks: every language the learner's languages are learned from, once, in order", () => {
  assert.equal(speaks({ native_language: "English", languages: [g("English"), g("English")] }), "English");
  assert.equal(speaks({ native_language: "English", languages: [g("English"), g("German")] }), "English and German");
  assert.equal(speaks({ native_language: "English", languages: [g("English"), g("German"), g("French"), g("German")] }), "English, German and French");
  assert.equal(speaks({ native_language: "English", languages: [g(""), g("German")] }), "English and German", "a blank one is the learner's");
  assert.equal(speaks({ native_language: "English", languages: [] }), "English", "no languages yet: the learner's");
  assert.equal(speaks({ native_language: "", languages: [g("")] }), "", "none at all");
});
