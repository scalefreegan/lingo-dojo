/* The pictures a learner can pick as their face in the app (ld-9sp): a
 * fixed set drawn in the page (web/src/components/Avatars.tsx), nothing
 * uploaded and nothing generated, so a child's picture is never a photo
 * and never leaves the code. The server stores the id alone
 * (learners.avatar) and takes only an id from this list.
 *
 * An id is forever: it is in people's rows. A drawing may be redrawn; an
 * id taken out of the list falls back to the learner's initial. */

export const AVATARS = [
  { id: "cat", name: "Cat", group: "Animals" },
  { id: "dog", name: "Dog", group: "Animals" },
  { id: "panda", name: "Panda", group: "Animals" },
  { id: "frog", name: "Frog", group: "Animals" },
  { id: "owl", name: "Owl", group: "Animals" },
  { id: "penguin", name: "Penguin", group: "Animals" },
  { id: "bunny", name: "Bunny", group: "Animals" },
  { id: "bear", name: "Bear", group: "Animals" },
  { id: "tiger", name: "Tiger", group: "Animals" },
  { id: "koala", name: "Koala", group: "Animals" },
  { id: "monkey", name: "Monkey", group: "Animals" },
  { id: "pig", name: "Pig", group: "Animals" },
  { id: "robot-bolt", name: "Bolt the robot", group: "Robots" },
  { id: "robot-gizmo", name: "Gizmo the robot", group: "Robots" },
  { id: "robot-pixel", name: "Pixel the robot", group: "Robots" },
  { id: "robot-sprocket", name: "Sprocket the robot", group: "Robots" },
  { id: "cyclops", name: "One-eyed monster", group: "Creatures" },
  { id: "alien", name: "Alien", group: "Creatures" },
  { id: "ghost", name: "Ghost", group: "Creatures" },
  { id: "dragon", name: "Dragon", group: "Creatures" },
  { id: "dino", name: "Dinosaur", group: "Creatures" },
  { id: "unicorn", name: "Unicorn", group: "Creatures" },
  { id: "yeti", name: "Yeti", group: "Creatures" },
  { id: "slime", name: "Slime", group: "Creatures" },
] as const;

export type AvatarId = (typeof AVATARS)[number]["id"];
export type AvatarGroup = (typeof AVATARS)[number]["group"];

export const AVATAR_GROUPS: readonly AvatarGroup[] = ["Animals", "Robots", "Creatures"];

const IDS: ReadonlySet<string> = new Set(AVATARS.map((a) => a.id));

export function isAvatarId(value: unknown): value is AvatarId {
  return typeof value === "string" && IDS.has(value);
}

/** The picture's name for a label ("Cat"), or null for an id this set
 *  doesn't draw (the learner's initial is shown instead). */
export function avatarName(id: string | null | undefined): string | null {
  return AVATARS.find((a) => a.id === id)?.name ?? null;
}
