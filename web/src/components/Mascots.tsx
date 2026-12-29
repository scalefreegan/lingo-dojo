import type { ReactNode } from "react";

/* The dojo's critters: original characters drawn for Lingo Dojo.
 *
 * Sensei Mochi (a round rice cake with a black-belt headband) is the dojo
 * master and narrator, and the practice panel's one animated thing: its
 * mood follows the session (bowing when idle, thinking, talking, listening).
 * Tako-chan, a small octopus, stands for the first person in the scene, and
 * the other CAST critters for whoever comes next, one each; Pip, a bean-fox,
 * is the kids' sidekick. In the transcript they mark who is
 * speaking, so they carry information, not decoration.
 *
 * Every colour is fixed, outline included: a mascot keeps its look in dark
 * mode (a light-mode-only ink would vanish against its own pale body). */

const INK = "#1a1c3a";
const BLUSH = "#ff9db0";

export type MochiMood = "idle" | "thinking" | "talking" | "listening" | "happy";

export function Mochi({ mood = "idle", size = 64, className = "", title }: { mood?: MochiMood; size?: number; className?: string; title?: string }) {
  const moving = mood === "thinking" || mood === "talking" || mood === "listening";
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <g className={moving ? "mochi-bob" : undefined}>
        {/* body */}
        <path d="M7 45C7 25 19 13 32 13s25 12 25 32c0 10-11 14-25 14S7 55 7 45Z" fill="#fff8ec" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        {/* black-belt headband and its knot tails */}
        <path d="M10.5 29.5C20 25.5 44 25.5 53.5 29.5l.6 5.6C44 31.3 20 31.3 9.9 35.1Z" fill="#1a1c3a" />
        <path d="M53 31.5l7.5-3.5-2 6.5M53.5 33l6 4.5" fill="none" stroke="#1a1c3a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        {/* blush */}
        <ellipse cx="19" cy="47" rx="4" ry="2.4" fill={BLUSH} opacity="0.75" />
        <ellipse cx="45" cy="47" rx="4" ry="2.4" fill={BLUSH} opacity="0.75" />
        <MochiFace mood={mood} />
      </g>
      {mood === "thinking" && (
        <g fill="var(--accent)">
          <circle className="mochi-dot" cx="46" cy="8" r="2.2" />
          <circle className="mochi-dot" cx="53" cy="8" r="2.2" style={{ animationDelay: "0.2s" }} />
          <circle className="mochi-dot" cx="60" cy="8" r="2.2" style={{ animationDelay: "0.4s" }} />
        </g>
      )}
      {mood === "listening" && <path d="M4 18c-3 4-3 9 0 13M9 21c-1.6 2.3-1.6 4.7 0 7" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />}
    </svg>
  );
}

function MochiFace({ mood }: { mood: MochiMood }) {
  if (mood === "happy" || mood === "idle") {
    // Content, eyes closed in a smile: a bow's calm.
    return (
      <g fill="none" stroke={INK} strokeWidth="2.3" strokeLinecap="round">
        <path d="M21.5 41.5q2.5-2.6 5 0M37.5 41.5q2.5-2.6 5 0" />
        <path d="M28.5 47.5q3.5 3.4 7 0" />
      </g>
    );
  }
  if (mood === "thinking") {
    return (
      <g>
        <circle cx="25.5" cy="39.5" r="2.3" fill={INK} />
        <circle cx="40.5" cy="39.5" r="2.3" fill={INK} />
        <path d="M29.5 48.5h5" stroke={INK} strokeWidth="2.3" strokeLinecap="round" />
      </g>
    );
  }
  if (mood === "talking") {
    return (
      <g>
        <circle cx="24" cy="41" r="2.4" fill={INK} />
        <circle cx="40" cy="41" r="2.4" fill={INK} />
        <ellipse className="mochi-talk" cx="32" cy="49" rx="3.6" ry="3.2" fill="#b4314a" stroke={INK} strokeWidth="1.8" />
      </g>
    );
  }
  // listening: wide eyes with a glint, a small "o"
  return (
    <g>
      <circle cx="24" cy="41" r="3.3" fill={INK} />
      <circle cx="40" cy="41" r="3.3" fill={INK} />
      <circle cx="25.2" cy="39.8" r="1" fill="#fff" />
      <circle cx="41.2" cy="39.8" r="1" fill="#fff" />
      <circle cx="32" cy="49" r="1.8" fill="none" stroke={INK} strokeWidth="2" />
    </g>
  );
}

/** Whoever the learner talks to inside the scene. */
export function Tako({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <path
        d="M12 36c0-15 9-25 20-25s20 10 20 25c0 3-1 5-3 6 2 3 5 6 9 7-5 2-10 0-13-3-1 4-4 7-8 8 1-3 1-6 0-8-1 2-4 5-5 5s-4-3-5-5c-1 2-1 5 0 8-4-1-7-4-8-8-3 3-8 5-13 3 4-1 7-4 9-7-2-1-3-3-3-6Z"
        fill="#ff8a7a"
        stroke={INK}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M14 26c10-4 26-4 36 0" fill="none" stroke="#fff8ec" strokeWidth="4" strokeLinecap="round" />
      <circle cx="25" cy="34" r="2.4" fill={INK} />
      <circle cx="39" cy="34" r="2.4" fill={INK} />
      <path d="M29 40q3 2.6 6 0" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** The kids' sidekick: a bean-shaped fox. */
export function Pip({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <path d="M16 22 13 6l13 9M48 22l3-16-13 9" fill="#f7a23b" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M10 38c0-14 10-24 22-24s22 10 22 24-10 20-22 20-22-6-22-20Z" fill="#f7a23b" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M20 44c3 7 9 10 12 10s9-3 12-10c-4 2-8 3-12 3s-8-1-12-3Z" fill="#fff8ec" />
      <circle cx="24" cy="36" r="2.4" fill={INK} />
      <circle cx="40" cy="36" r="2.4" fill={INK} />
      <circle cx="32" cy="43" r="2" fill={INK} />
    </svg>
  );
}

/** Practice's own: Kame, a turtle (slow and steady, the drills' way),
 *  apart from Mochi (the scene's dojo master) and Tako (who you talk to in a
 *  scene), so Home's two cards don't show the same face twice (ld-o5a). */
export function Kame({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      {/* Feet, then the head peeking out to the right. */}
      <path d="M15 44q-3 6 2 7h5l1-6M41 45l1 6h5q5-1 2-7" fill="#8fd18a" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M46 34c2-7 13-8 14 0 1 6-5 9-10 8" fill="#8fd18a" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="54" cy="32" r="2.2" fill={INK} />
      <path d="M53.5 37.5q2 1.2 4 0" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      {/* The shell: a dome with its plates. */}
      <path d="M8 44c0-15 10-26 23-26s22 11 22 26Z" fill="#4fae8f" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M24 28h14l5 8-5 8H24l-5-8Z" fill="#7fd0b0" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M24 28l-6-6M38 28l5-6M19 36H9M43 36h9" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <path d="M6 44h50" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/* The rest of a scene's people: each its own animal and colour, told apart
 * by shape as well as colour. They say nothing of a person's age or gender. */

function Critter({ size, children, eyes = 34 }: { size: number; children: ReactNode; eyes?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <g stroke={INK} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">{children}</g>
      <circle cx="24" cy={eyes} r="2.6" fill={INK} />
      <circle cx="40" cy={eyes} r="2.6" fill={INK} />
    </svg>
  );
}
const mouth = <path d="M28 43q2 2.4 4 0q2 2.4 4 0" fill="none" />;

/** Usagi, a lavender rabbit: long ears. */
const Usagi = ({ size }: { size: number }) => (
  <Critter size={size} eyes={38}>
    <path d="M22 26C14 14 15 4 20 4s9 9 8 20M42 26c8-12 7-22 2-22s-9 9-8 20" fill="#c3b1f5" />
    <path d="M11 40c0-11 9-17 21-17s21 6 21 17-9 18-21 18-21-7-21-18Z" fill="#c3b1f5" />
    <path d="M32 44v3M28 49q2 2 4-2q2 4 4 2" fill="none" />
  </Critter>
);
/** Kaeru, a green frog: eyes on top, a wide mouth. */
const Kaeru = ({ size }: { size: number }) => (
  <Critter size={size} eyes={19}>
    <path d="M8 40c0-8 5-13 8-15-3-9 4-15 9-14 4 0 6 3 7 6 1-3 3-6 7-6 5-1 12 5 9 14 3 2 8 7 8 15 0 11-11 17-24 17S8 51 8 40Z" fill="#7ccf6b" />
    <path d="M18 41q14 11 28 0" fill="none" />
  </Critter>
);
/** Neko, a yellow cat: pointed ears, whiskers. */
const Neko = ({ size }: { size: number }) => (
  <Critter size={size} eyes={35}>
    <path d="M12 30 11 8l13 9q8-2 16 0l13-9-1 22c3 15-6 27-20 27S9 45 12 30Z" fill="#ffd45e" />
    {mouth}
    <path d="M4 37l8 1M5 45l8-2M60 37l-8 1M59 45l-8-2" fill="none" strokeWidth="2" />
  </Critter>
);
/** Fugu, a blue pufferfish: round, with spikes. */
const Fugu = ({ size }: { size: number }) => (
  <Critter size={size} eyes={31}>
    <path d="M32 5l5 8 9-4 1 10 10 1-4 9 7 6-8 5 2 9-10 1-3 9-9-4-9 4-3-9-10-1 2-9-8-5 7-6-4-9 10-1 1-10 9 4Z" fill="#5bb8f0" />
    <path d="M17 42c4 9 26 9 30 0-9 3-21 3-30 0Z" fill="#fff8ec" strokeWidth="2" />
  </Critter>
);
/** Kuma, a brown bear: round ears, a pale muzzle. */
const Kuma = ({ size }: { size: number }) => (
  <Critter size={size} eyes={32}>
    <circle cx="16" cy="17" r="8" fill="#b98056" />
    <circle cx="48" cy="17" r="8" fill="#b98056" />
    <path d="M9 36c0-14 10-23 23-23s23 9 23 23-10 21-23 21S9 50 9 36Z" fill="#b98056" />
    <ellipse cx="32" cy="45" rx="10" ry="8" fill="#fff0dc" strokeWidth="2" />
    <path d="M30 42h4M32 43v4" fill="none" />
  </Critter>
);
/** Fukuro, a teal owl: ear tufts, a beak. */
const Fukuro = ({ size }: { size: number }) => (
  <Critter size={size} eyes={29}>
    <path d="M12 9q9 5 20 5t20-5c2 9 3 17 3 26 0 13-9 22-23 22S9 48 9 35c0-9 1-17 3-26Z" fill="#3fb5a8" />
    <circle cx="24" cy="29" r="8.5" fill="#fff8ec" strokeWidth="2" />
    <circle cx="40" cy="29" r="8.5" fill="#fff8ec" strokeWidth="2" />
    <path d="M29 38h6l-3 6Z" fill="#ffb347" strokeWidth="2" />
  </Critter>
);
/** Pengin, a pink-cheeked penguin: a dark hood, a pale face. */
const Pengin = ({ size }: { size: number }) => (
  <Critter size={size} eyes={33}>
    <path d="M9 37C9 20 19 9 32 9s23 11 23 28-10 20-23 20S9 54 9 37Z" fill="#6f7fd6" />
    <path d="M32 26c-4-7-17-5-17 8 0 12 8 18 17 18s17-6 17-18c0-13-13-15-17-8Z" fill="#fff8ec" strokeWidth="2" />
    <path d="M27 39h10l-5 5Z" fill="#ffb347" strokeWidth="2" />
    <path d="M18.5 41h3M42.5 41h3" stroke={BLUSH} strokeWidth="3" />
  </Critter>
);

const CAST = [Tako, Usagi, Kaeru, Neko, Fugu, Kuma, Fukuro, Pengin];

/** The critter for a transcript line's speaker; `look` numbers the scene's
 *  people (whoIsWho), so nobody shares one until there are more than eight. */
export function SpeakerCritter({ speaker, look = 0, size = 28 }: { speaker: "narrator" | "character" | "sidekick"; look?: number; size?: number }) {
  if (speaker === "character") {
    const Who = CAST[look % CAST.length];
    return <Who size={size} />;
  }
  if (speaker === "sidekick") return <Pip size={size} />;
  return <Mochi size={size} />;
}
