import assert from "node:assert/strict";
import { test } from "node:test";
import { phraseToSay, MAX_PHRASE_CHARS } from "../../web/shared/phrase.ts";
import { hearOffers, takeFor, WaitingTake } from "../../web/src/hearBack.ts";

const take = { text: "¿A cómo están?", wav: new Blob(["x"]) };

test("a recording belongs only to the exact message its transcript became", () => {
  assert.equal(takeFor(take, "¿A cómo están?"), take);
  assert.equal(takeFor(take, "¿A cómo están hoy?"), null, "edited or joined");
  assert.equal(takeFor(take, "[direct] ¿A cómo están?"), null, "turned into a request");
  assert.equal(takeFor(null, "hola"), null);
});

test("a spoken line offers both voices; a typed one the narrator's only", () => {
  assert.deepEqual(hearOffers({ said: "hola", direct: false, recorded: true }), { me: true, say: "hola", both: true });
  assert.deepEqual(hearOffers({ said: "hola", direct: false, recorded: false }), { me: false, say: "hola", both: false });
});

test("a request to the dojo master, or a line too long to say, offers the recording only", () => {
  assert.deepEqual(hearOffers({ said: "slower please", direct: true, recorded: true }), { me: true, say: null, both: false });
  assert.deepEqual(hearOffers({ said: "a".repeat(MAX_PHRASE_CHARS + 1), direct: false, recorded: true }), { me: true, say: null, both: false });
  assert.deepEqual(hearOffers({ said: "slower please", direct: true, recorded: false }), { me: false, say: null, both: false });
});

test("what a voice is asked to say: one line, no closing note, words or a number", () => {
  assert.equal(phraseToSay("la vuelta (el cambio)"), "la vuelta");
  assert.equal(phraseToSay("uno\ndos"), "uno dos");
  assert.equal(phraseToSay("25"), "25", "how transcription writes a spoken number");
  assert.equal(phraseToSay("…?!"), "");
  assert.equal(phraseToSay(undefined), "");
});

test("words waiting in the box keep their recording until they are sent", () => {
  const box = new WaitingTake();
  const held = new WaitingTake();
  const [a, b] = [new Blob(["a"]), new Blob(["b"])];
  box.add("hola", a);
  // A request held meanwhile has its own place.
  held.add("slower please", b);
  assert.equal(box.send("hola"), a);
  assert.equal(box.send("hola"), null, "the same words typed later weren't said");
  assert.equal(held.send("slower please"), b);
});

test("edited, joined and dropped words lose it; the first take's words alone again have it", () => {
  const box = new WaitingTake();
  const [a, b] = [new Blob(["a"]), new Blob(["b"])];
  box.add("hola", a);
  assert.equal(box.send("hola, amigo"), null);
  box.add("hola", a);
  box.add("gracias", b);
  assert.equal(box.send("hola gracias"), null);
  box.add("hola", a);
  box.add("gracias", b);
  assert.equal(box.send("hola"), a, "the second was deleted again");
  box.add("hola", a);
  box.clear();
  assert.equal(box.send("hola"), null);
  box.add("uno", a);
  box.clear();
  box.add("dos", b);
  assert.equal(box.send("dos"), b, "an emptied box starts over");
});
