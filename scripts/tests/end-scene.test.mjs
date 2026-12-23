// Ending a scene on the Go tab (web/src/endScene.ts, ld-1rx4): what End
// does, whose recap it shows and what the button after it promises.
//   node --test scripts/tests/end-scene.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { againLabel, endAction, packScene, recapConversation } from "../../web/src/endScene.ts";

test("End with nothing whole said goes back to Start; otherwise it ends", () => {
  const opening = { role: "master" }, said = { role: "learner" }, reply = { role: "master" };
  const act = (shown, partial = null, redrawing = false) => endAction({ shown, partial, redrawing });
  assert.equal(act([]), "restart", "the opening is on its way");
  assert.equal(act([opening], opening), "restart", "the opening is still streaming");
  assert.equal(act([opening]), "end");
  assert.equal(act([opening, said, reply], reply), "end", "a later reply still streaming");
  assert.equal(act([opening], said), "end", "a partial no longer on screen counts for nothing");
  assert.equal(act([opening], null, true), "restart", "Draw another is swapping the conversation");
});

test("the recap is of the latest conversation the learner said something in", () => {
  assert.equal(recapConversation({ answered: "A", open: "B", latest: "B" }), "A", "B's only turn was cut off by End");
  assert.equal(recapConversation({ answered: null, open: "B", latest: "B" }), "B");
  assert.equal(recapConversation({ answered: null, open: null, latest: "A" }), "A", "leaving Go closed it");
  assert.equal(recapConversation({ answered: null, open: null, latest: null }), null);
});

test("the button after End promises the same scene only while the draft holds it", () => {
  const scene = (scenario, quick_scenario = "", random_scene = null) => packScene({ scenario, quick_scenario, random_scene });
  assert.equal(againLabel(scene("market"), scene("market")), "Play it again");
  assert.equal(againLabel(scene("market"), scene("haircut")), "Start the scene");
  assert.equal(againLabel(scene("", "a picnic"), scene("", " a picnic ")), "Play it again");
  assert.equal(againLabel(scene("", "", { collections: [] }), scene("", "", { collections: ["Travel"] })), "Draw another scene");
  assert.equal(againLabel(scene("market"), scene("", "", { collections: [] })), "Start the scene");
  assert.equal(againLabel(null, scene("market")), "Start the scene", "a session kept before this was recorded");
});
