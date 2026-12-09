import type { LearnerInfo } from "../types";

/* A learner's face in the top bar and the account menu: their initial on
 * their own colour. The colour is the learner's place in the account's
 * list (oldest first), so the first six never share one and it stays put
 * as learners are added; nothing is stored, so archiving an earlier learner
 * moves the later ones up a colour (a chosen icon is ld-9sp). Fixed colours, the same in
 * light and dark: white bold text reads on each. */
const COLORS = ["#4653c9", "#b84e15", "#0d7f82", "#b83a66", "#3c8548", "#7647c2"];

function avatarColor(id: string, learners: LearnerInfo[]): string {
  const at = learners.findIndex((l) => l.id === id);
  return COLORS[(at < 0 ? 0 : at) % COLORS.length]!;
}

export function LearnerAvatar({ learner, learners, size = 28, className = "" }: { learner: LearnerInfo; learners: LearnerInfo[]; size?: number; className?: string }) {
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
