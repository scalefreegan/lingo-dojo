/* How fast a scene's voices play (ld-j5q): one kept choice per language
 * profile (`scene-speed`, docs/DATA.md §Kept choices), applied in the
 * browser as the clip's playback rate with its pitch kept, so tones stay
 * tones. It multiplies the rate the server may already ask for a slow piece
 * a voice couldn't slow itself (`X-Lingo-Playback-Rate`), and changes
 * nothing that is fetched, cached or paid for. The dojo master's own
 * <slow> marking still slows what it marks, on top. */

export const SCENE_SPEEDS = [0.75, 0.9, 1, 1.15, 1.3] as const;
export type SceneSpeed = (typeof SCENE_SPEEDS)[number];

/** A kept value as a speed: anything this build doesn't offer is 1. */
export function readSceneSpeed(raw: string | null | undefined): SceneSpeed {
  const n = Number(raw);
  return (SCENE_SPEEDS as readonly number[]).includes(n) ? (n as SceneSpeed) : 1;
}

/** The rate a clip plays at: the scene's speed times its own (a slow piece's
 *  stretch), kept to what browsers play with pitch intact. */
export function clipRate(speed: number, own: number | undefined): number {
  const r = speed * (own && Number.isFinite(own) && own > 0 ? own : 1);
  return Math.min(2, Math.max(0.5, Math.round(r * 1000) / 1000));
}

/** "0.75×", "1×": the button's text. */
export const speedLabel = (s: number) => `${s}×`;
