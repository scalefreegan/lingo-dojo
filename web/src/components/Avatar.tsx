import { isAvatarId } from "../../shared/avatars";
import type { LearnerInfo } from "../types";
import { AvatarPicture } from "./Avatars";

/* A learner's face in the top bar, the account menu and the Who's
 * practicing screen: the picture they picked (learners.avatar, one of the
 * fixed set in Avatars.tsx; ld-9sp), else their initial on their own
 * colour. That colour is the learner's place in the account's list (oldest
 * first), so the first six never share one and it stays put as learners
 * are added; it isn't stored, so archiving an earlier learner moves the
 * later ones up a colour. Fixed colours, the same in light and dark: white
 * bold text reads on each. */
const COLORS = ["#4653c9", "#b84e15", "#0d7f82", "#b83a66", "#3c8548", "#7647c2"];

function avatarColor(id: string, learners: LearnerInfo[]): string {
  const at = learners.findIndex((l) => l.id === id);
  return COLORS[(at < 0 ? 0 : at) % COLORS.length]!;
}

export function LearnerAvatar({
  learner,
  learners,
  size = 28,
  className = "",
}: {
  /** `avatar` may be a choice not saved yet (the edit form's preview). */
  learner: Pick<LearnerInfo, "id" | "name" | "avatar">;
  learners: LearnerInfo[];
  size?: number;
  className?: string;
}) {
  // An id this build doesn't draw (a newer server's, a retired one) is no picture.
  if (isAvatarId(learner.avatar)) return <AvatarPicture id={learner.avatar} size={size} className={className} />;
  // Array.from keeps a name that starts with an emoji or an astral letter whole.
  const initial = Array.from(learner.name.trim())[0]?.toUpperCase() ?? "?";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-[family-name:var(--font-display)] font-semibold text-white select-none ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.46), background: avatarColor(learner.id, learners) }}
    >
      {initial}
    </span>
  );
}
