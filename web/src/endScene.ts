/* Ending a scene on the Go tab (docs/VOICE.md, "End"; ld-1rx4). Pure, so
 * `node --test` covers it (scripts/tests/end-scene.test.mjs); VoicePanel
 * holds the refs. */

/** What End does.
 *   end      the session is over: its transcript stays, with its recap.
 *   restart  nothing whole was said yet (the opening is on its way, or still
 *            streaming: `partial` is taken back off the transcript when its
 *            turn is stopped), or Draw another is swapping the conversation,
 *            which only happens before the learner has spoken. There is
 *            nothing to read or recap, so the page goes back to Start. */
export function endAction<T>(o: { shown: readonly T[]; partial: T | null; redrawing: boolean }): "end" | "restart" {
  const last = o.shown[o.shown.length - 1];
  const whole = o.shown.length - (o.partial !== null && last === o.partial ? 1 : 0);
  return whole > 0 && !o.redrawing ? "end" : "restart";
}

/** The conversation whose recap End shows. A session may have had several
 *  (leaving Go closes one, the next turn makes another): the latest that
 *  stored something the learner said, else the open one, else the latest. */
export function recapConversation(o: { answered: string | null; open: string | null; latest: string | null }): string | null {
  return o.answered ?? o.open ?? o.latest;
}

/** Which scene a pack plays, to tell whether the draft still holds the one
 *  that was just played. */
export function packScene(p: { scenario: string; quick_scenario: string; random_scene?: unknown }): string {
  if (p.random_scene) return "random";
  const quick = p.quick_scenario.trim();
  return quick ? `q:${quick}` : `s:${p.scenario}`;
}

/** The ended session's own start button. It starts what the draft holds, so
 *  it promises the same scene only while that is the one that was played. */
export function againLabel(played: string | null, next: string): string {
  if (played !== next) return "Start the scene";
  return next === "random" ? "Draw another scene" : "Play it again";
}
