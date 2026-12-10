import type { ReactNode } from "react";
import type { AvatarId } from "../../shared/avatars";

/* The pictures a learner can pick as their face (ld-9sp; the list and its
 * ids are web/shared/avatars.ts): original critters drawn for Lingo Dojo,
 * inline like the mascots, so there is no asset and nothing to load. Each
 * is a head on its own round backdrop in a 64-unit box, flat and bold
 * enough to read at the top bar's 28 px. Colours are fixed, the same in
 * light and dark. None of them is a mascot (Mochi, Tako-chan and Pip mark
 * who is speaking in a transcript; a learner's face must not look like one). */

const INK = "#1a1c3a";
const PINK = "#ff9db0";

/** A round eye with its glint. */
function Eye({ x, y, r = 3.2 }: { x: number; y: number; r?: number }) {
  return (
    <>
      <circle cx={x} cy={y} r={r} fill={INK} />
      <circle cx={x + r * 0.35} cy={y - r * 0.38} r={r * 0.34} fill="#fff" />
    </>
  );
}

const line = { fill: "none", stroke: INK, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const DRAWINGS: Record<AvatarId, { bg: string; art: ReactNode }> = {
  cat: {
    bg: "#ffe2b0",
    art: (
      <>
        <path d="M13 30 17 9l14 10ZM51 30 47 9 33 19Z" fill="#f0933a" />
        <path d="M17.5 24 19 14l7 5ZM46.5 24 45 14l-7 5Z" fill={PINK} />
        <ellipse cx="32" cy="38" rx="20" ry="17" fill="#f0933a" />
        <Eye x={24} y={35} />
        <Eye x={40} y={35} />
        <path d="M29.6 40.5h4.8L32 43.2Z" fill={PINK} stroke={INK} strokeWidth="1" strokeLinejoin="round" />
        <path d="M32 43.5c-1.2 3-4.6 3.2-6 1M32 43.5c1.2 3 4.6 3.2 6 1" {...line} strokeWidth={1.8} />
        <path d="M8 38l8 1.5M8.5 45l7.5-1.5M56 38l-8 1.5M55.5 45 48 43.5" {...line} strokeWidth={1.4} />
      </>
    ),
  },
  dog: {
    bg: "#bfe3f5",
    art: (
      <>
        <ellipse cx="32" cy="36" rx="18" ry="19" fill="#d39a5f" />
        <ellipse cx="13.5" cy="33" rx="6.5" ry="13" transform="rotate(12 13.5 33)" fill="#7a4a25" />
        <ellipse cx="50.5" cy="33" rx="6.5" ry="13" transform="rotate(-12 50.5 33)" fill="#7a4a25" />
        <ellipse cx="39.5" cy="31" rx="6.5" ry="7.5" fill="#fbe7c8" />
        <ellipse cx="32" cy="44.5" rx="10.5" ry="8.5" fill="#fbe7c8" />
        <Eye x={25} y={31} />
        <Eye x={39.5} y={31} />
        <ellipse cx="32" cy="40" rx="3.8" ry="2.7" fill={INK} />
        <path d="M32 42.7v3M26.5 45.5c1.5 2 4 2 5.5 0 1.5 2 4 2 5.5 0" {...line} strokeWidth={1.8} />
        <path d="M29.5 47.2h5v3.2a2.5 2.5 0 0 1-5 0Z" fill="#ff7f96" stroke={INK} strokeWidth="1.2" />
      </>
    ),
  },
  panda: {
    bg: "#c9efc6",
    art: (
      <>
        <circle cx="15" cy="18" r="7.5" fill={INK} />
        <circle cx="49" cy="18" r="7.5" fill={INK} />
        <circle cx="32" cy="36" r="20.5" fill="#fff" />
        <ellipse cx="23" cy="34" rx="5.6" ry="7.4" transform="rotate(18 23 34)" fill={INK} />
        <ellipse cx="41" cy="34" rx="5.6" ry="7.4" transform="rotate(-18 41 34)" fill={INK} />
        <circle cx="23.6" cy="33.4" r="2.5" fill="#fff" />
        <circle cx="40.4" cy="33.4" r="2.5" fill="#fff" />
        <circle cx="23.9" cy="33.6" r="1.2" fill={INK} />
        <circle cx="40.1" cy="33.6" r="1.2" fill={INK} />
        <ellipse cx="32" cy="42.5" rx="3" ry="2.1" fill={INK} />
        <path d="M32 44.5c-1 2.6-3.8 2.8-5 1M32 44.5c1 2.6 3.8 2.8 5 1" {...line} strokeWidth={1.7} />
        <ellipse cx="17.5" cy="44" rx="3" ry="1.8" fill={PINK} opacity="0.8" />
        <ellipse cx="46.5" cy="44" rx="3" ry="1.8" fill={PINK} opacity="0.8" />
      </>
    ),
  },
  frog: {
    bg: "#fff1a8",
    art: (
      <>
        <circle cx="20" cy="24" r="9.5" fill="#4fae56" />
        <circle cx="44" cy="24" r="9.5" fill="#4fae56" />
        <ellipse cx="32" cy="41" rx="22.5" ry="16" fill="#4fae56" />
        <circle cx="20" cy="23.5" r="6.2" fill="#fff" />
        <circle cx="44" cy="23.5" r="6.2" fill="#fff" />
        <Eye x={21} y={24} r={3.3} />
        <Eye x={43} y={24} r={3.3} />
        <path d="M17 41c8 10 22 10 30 0" {...line} strokeWidth={2.2} />
        <circle cx="29.5" cy="36" r="0.9" fill={INK} />
        <circle cx="34.5" cy="36" r="0.9" fill={INK} />
        <ellipse cx="14.5" cy="44" rx="3.2" ry="2" fill={PINK} opacity="0.85" />
        <ellipse cx="49.5" cy="44" rx="3.2" ry="2" fill={PINK} opacity="0.85" />
      </>
    ),
  },
  owl: {
    bg: "#d7ccf5",
    art: (
      <>
        <path d="M13 24 15 8l11 8ZM51 24 49 8l-11 8Z" fill="#8b5e3c" />
        <ellipse cx="32" cy="37" rx="20" ry="21" fill="#8b5e3c" />
        <path d="M22 50c3 3 6 3 10 0 4 3 7 3 10 0-2 6-6 8-10 8s-8-2-10-8Z" fill="#f3d9a8" />
        <circle cx="23" cy="32" r="9.5" fill="#fbe9c6" />
        <circle cx="41" cy="32" r="9.5" fill="#fbe9c6" />
        <Eye x={23.5} y={32} r={4.4} />
        <Eye x={40.5} y={32} r={4.4} />
        <path d="M28.6 38.5h6.8L32 45Z" fill="#f29a1f" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
      </>
    ),
  },
  penguin: {
    bg: "#bfe9f0",
    art: (
      <>
        <ellipse cx="32" cy="36" rx="19.5" ry="22" fill="#2b3157" />
        <circle cx="25" cy="35" r="9.5" fill="#fff" />
        <circle cx="39" cy="35" r="9.5" fill="#fff" />
        <ellipse cx="32" cy="45" rx="13.5" ry="11.5" fill="#fff" />
        <Eye x={25.5} y={34} />
        <Eye x={38.5} y={34} />
        <path d="M27.5 40h9L32 45.5Z" fill="#f29a1f" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
        <ellipse cx="20.5" cy="42" rx="3" ry="1.9" fill={PINK} opacity="0.85" />
        <ellipse cx="43.5" cy="42" rx="3" ry="1.9" fill={PINK} opacity="0.85" />
      </>
    ),
  },
  bunny: {
    bg: "#ffd3e0",
    art: (
      <>
        <ellipse cx="23.5" cy="16" rx="5.6" ry="13.5" transform="rotate(-8 23.5 16)" fill="#fff" />
        <ellipse cx="40.5" cy="16" rx="5.6" ry="13.5" transform="rotate(8 40.5 16)" fill="#fff" />
        <ellipse cx="23.5" cy="17" rx="2.5" ry="9" transform="rotate(-8 23.5 17)" fill={PINK} />
        <ellipse cx="40.5" cy="17" rx="2.5" ry="9" transform="rotate(8 40.5 17)" fill={PINK} />
        <circle cx="32" cy="41" r="17.5" fill="#fff" />
        <Eye x={25} y={38} />
        <Eye x={39} y={38} />
        <path d="M29.8 43h4.4L32 45.4Z" fill="#ff7f96" />
        <path d="M32 45.4c-1 2.4-3.6 2.6-5 1M32 45.4c1 2.4 3.6 2.6 5 1" {...line} strokeWidth={1.7} />
        <path d="M29.6 47.6h4.8v3.6a1 1 0 0 1-1 1h-2.8a1 1 0 0 1-1-1Z" fill="#fff" stroke={INK} strokeWidth="1.2" />
        <path d="M32 47.8v4" stroke={INK} strokeWidth="1" />
        <ellipse cx="20" cy="45" rx="3" ry="1.9" fill={PINK} opacity="0.8" />
        <ellipse cx="44" cy="45" rx="3" ry="1.9" fill={PINK} opacity="0.8" />
      </>
    ),
  },
  bear: {
    bg: "#f5dcb8",
    art: (
      <>
        <circle cx="16" cy="20" r="7.5" fill="#a8693a" />
        <circle cx="48" cy="20" r="7.5" fill="#a8693a" />
        <circle cx="16" cy="20" r="3.8" fill="#e0a877" />
        <circle cx="48" cy="20" r="3.8" fill="#e0a877" />
        <circle cx="32" cy="37" r="20" fill="#a8693a" />
        <ellipse cx="32" cy="44" rx="9.5" ry="7.5" fill="#f6dfc0" />
        <Eye x={24} y={34} />
        <Eye x={40} y={34} />
        <ellipse cx="32" cy="41" rx="3.4" ry="2.4" fill={INK} />
        <path d="M32 43.4v2.2M28 46.4c1.2 1.8 2.8 1.8 4-.6 1.2 2.4 2.8 2.4 4 .6" {...line} strokeWidth={1.7} />
      </>
    ),
  },
  tiger: {
    bg: "#c6ecd9",
    art: (
      <>
        <circle cx="16" cy="20" r="7.5" fill="#f39a2b" />
        <circle cx="48" cy="20" r="7.5" fill="#f39a2b" />
        <circle cx="16" cy="20" r="3.6" fill="#fff" />
        <circle cx="48" cy="20" r="3.6" fill="#fff" />
        <circle cx="32" cy="37" r="20" fill="#f39a2b" />
        <path d="M32 17.5v7M26 18.5l1.4 5.5M38 18.5 36.6 24M12.5 35h6M13.5 41.5h5M51.5 35h-6M50.5 41.5h-5" {...line} strokeWidth={2.6} />
        <ellipse cx="32" cy="45" rx="10.5" ry="8" fill="#fff" />
        <Eye x={24} y={33.5} />
        <Eye x={40} y={33.5} />
        <path d="M29.4 41h5.2L32 44Z" fill="#ff7f96" stroke={INK} strokeWidth="1" strokeLinejoin="round" />
        <path d="M32 44.2c-1.2 3-4.4 3.2-5.8 1M32 44.2c1.2 3 4.4 3.2 5.8 1" {...line} strokeWidth={1.8} />
      </>
    ),
  },
  koala: {
    bg: "#d9e6f2",
    art: (
      <>
        <circle cx="13" cy="25" r="10.5" fill="#9aa5b1" />
        <circle cx="51" cy="25" r="10.5" fill="#9aa5b1" />
        <circle cx="13" cy="25" r="5.5" fill="#f7c4cf" />
        <circle cx="51" cy="25" r="5.5" fill="#f7c4cf" />
        <circle cx="32" cy="37" r="19.5" fill="#9aa5b1" />
        <Eye x={23} y={34} r={2.8} />
        <Eye x={41} y={34} r={2.8} />
        <ellipse cx="32" cy="40.5" rx="5" ry="7" fill={INK} />
        <ellipse cx="33.4" cy="37.2" rx="1.4" ry="2" fill="#fff" opacity="0.55" />
        <path d="M27 50.5c3 2 7 2 10 0" {...line} strokeWidth={1.7} />
      </>
    ),
  },
  monkey: {
    bg: "#ffe3a3",
    art: (
      <>
        <circle cx="11.5" cy="34" r="7.5" fill="#8a5a33" />
        <circle cx="52.5" cy="34" r="7.5" fill="#8a5a33" />
        <circle cx="11.5" cy="34" r="4" fill="#f3cfa0" />
        <circle cx="52.5" cy="34" r="4" fill="#f3cfa0" />
        <circle cx="32" cy="34" r="19.5" fill="#8a5a33" />
        <circle cx="25" cy="32" r="8.2" fill="#f3cfa0" />
        <circle cx="39" cy="32" r="8.2" fill="#f3cfa0" />
        <ellipse cx="32" cy="43" rx="13" ry="9.8" fill="#f3cfa0" />
        <Eye x={25.5} y={32} />
        <Eye x={38.5} y={32} />
        <circle cx="30.3" cy="40" r="0.9" fill={INK} />
        <circle cx="33.7" cy="40" r="0.9" fill={INK} />
        <path d="M24.5 44.5c4 5 11 5 15 0" {...line} strokeWidth={2} />
      </>
    ),
  },
  pig: {
    bg: "#cdeccd",
    art: (
      <>
        <path d="M14 27 15 12l12 7ZM50 27 49 12l-12 7Z" fill="#f58aa5" />
        <circle cx="32" cy="37" r="20" fill="#ffb3c4" />
        <Eye x={24} y={33} />
        <Eye x={40} y={33} />
        <ellipse cx="32" cy="43" rx="9.5" ry="6.8" fill="#f58aa5" />
        <ellipse cx="28.5" cy="43" rx="1.7" ry="2.5" fill="#a33d5c" />
        <ellipse cx="35.5" cy="43" rx="1.7" ry="2.5" fill="#a33d5c" />
        <path d="M27.5 52c3 1.8 6 1.8 9 0" {...line} strokeWidth={1.7} />
      </>
    ),
  },
  "robot-bolt": {
    bg: "#ffe08a",
    art: (
      <>
        <path d="M32 16V9" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="32" cy="7.5" r="3.4" fill="#e5484d" />
        <rect x="8.5" y="27" width="6" height="11" rx="2" fill="#6f8296" />
        <rect x="49.5" y="27" width="6" height="11" rx="2" fill="#6f8296" />
        <rect x="13.5" y="16" width="37" height="33" rx="7" fill="#a9bccd" />
        <rect x="13.5" y="16" width="37" height="8" rx="4" fill="#c3d2df" />
        <circle cx="24" cy="31" r="5.6" fill="#fff" />
        <circle cx="40" cy="31" r="5.6" fill="#fff" />
        <Eye x={24.6} y={31.2} r={2.8} />
        <Eye x={39.4} y={31.2} r={2.8} />
        <rect x="21.5" y="40" width="21" height="5.5" rx="1.5" fill={INK} />
        <path d="M26 40v5.5M30 40v5.5M34 40v5.5M38 40v5.5" stroke="#a9bccd" strokeWidth="1.2" />
      </>
    ),
  },
  "robot-gizmo": {
    bg: "#c9d6ff",
    art: (
      <>
        <path d="M22 18 18 9M42 18l4-9" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="17.5" cy="8" r="3" fill="#f5b81c" />
        <circle cx="46.5" cy="8" r="3" fill="#f5b81c" />
        <circle cx="32" cy="35" r="20" fill="#eef2f6" />
        <circle cx="12.5" cy="36" r="3.2" fill="#8b9aab" />
        <circle cx="51.5" cy="36" r="3.2" fill="#8b9aab" />
        <rect x="16" y="26" width="32" height="13" rx="6.5" fill={INK} />
        <circle cx="32" cy="32.5" r="4.6" fill="#4ee0c3" />
        <circle cx="33.5" cy="31" r="1.5" fill="#fff" />
        <circle cx="21.5" cy="32.5" r="1.2" fill="#ff6b6b" />
        <path d="M26 46.5c3.5 3 8.5 3 12 0" {...line} strokeWidth={2} />
      </>
    ),
  },
  "robot-pixel": {
    bg: "#bdf0d2",
    art: (
      <>
        <path d="M32 15 24.5 6M32 15l7.5-9" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
        <rect x="27" y="48" width="10" height="7" fill="#8794a3" />
        <rect x="11.5" y="14" width="41" height="36" rx="6" fill="#ff7a59" />
        <rect x="16" y="18.5" width="32" height="24" rx="3" fill="#173042" />
        <path d="M21.5 23.5h6.5V30h-6.5ZM36 23.5h6.5V30H36ZM21.5 33h4v3.2h-4ZM38.5 33h4v3.2h-4ZM25.5 36.2h13v3.2h-13Z" fill="#7dfbd0" />
        <circle cx="19" cy="46.3" r="1.5" fill="#fff3d6" />
        <circle cx="24" cy="46.3" r="1.5" fill="#fff3d6" />
        <rect x="37" y="45.2" width="9" height="2.2" rx="1.1" fill="#c9482c" />
      </>
    ),
  },
  "robot-sprocket": {
    bg: "#f7c9d9",
    art: (
      <>
        <path d="M32 15c-5-1.5 5-3 0-4.5s5-3 0-4.5" {...line} strokeWidth={1.8} />
        <circle cx="32" cy="5" r="2.4" fill="#f5b81c" />
        <path d="M17.5 19h29l-3.2 27.5a4 4 0 0 1-4 3.5H24.7a4 4 0 0 1-4-3.5Z" fill="#6fc3d8" />
        <rect x="13" y="14.5" width="38" height="6.5" rx="3.2" fill="#3f93ab" />
        <circle cx="25" cy="31" r="6.6" fill="#fff" stroke={INK} strokeWidth="1.6" />
        <circle cx="40.5" cy="31.5" r="4.2" fill="#fff" stroke={INK} strokeWidth="1.6" />
        <Eye x={25.6} y={31.4} r={3} />
        <Eye x={40.2} y={31.8} r={1.9} />
        <path d="M23.5 43l2.9-2.8 2.8 2.8 2.8-2.8 2.8 2.8 2.8-2.8 2.9 2.8" {...line} strokeWidth={1.9} />
      </>
    ),
  },
  cyclops: {
    bg: "#ffd1a8",
    art: (
      <>
        <path d="M19.5 22 14 9l11 7ZM44.5 22 50 9l-11 7Z" fill="#fff3d6" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M12 44C12 26 20 15 32 15s20 11 20 29c0 8-6 13-20 13S12 52 12 44Z" fill="#8a63d2" />
        <circle cx="17.5" cy="46" r="1.6" fill="#6f4bb8" />
        <circle cx="47" cy="43" r="2" fill="#6f4bb8" />
        <circle cx="44.5" cy="50" r="1.3" fill="#6f4bb8" />
        <circle cx="32" cy="30.5" r="9.5" fill="#fff" />
        <circle cx="32.5" cy="31" r="5.4" fill="#22b8a7" />
        <circle cx="32.5" cy="31" r="2.7" fill={INK} />
        <circle cx="34.4" cy="29" r="1.5" fill="#fff" />
        <path d="M22 44.5c5.5 8 14.5 8 20 0Z" fill={INK} />
        <path d="M26.5 44.5h3.6l-1.8 3.4ZM34 44.5h3.6l-1.8 3.4Z" fill="#fff" />
      </>
    ),
  },
  alien: {
    bg: "#2b3157",
    art: (
      <>
        <circle cx="10" cy="14" r="1.1" fill="#fff" />
        <circle cx="55" cy="20" r="1.3" fill="#fff" />
        <circle cx="52" cy="50" r="1" fill="#fff" />
        <circle cx="9" cy="46" r="1.2" fill="#fff" />
        <path d="M25.5 16 21.5 7M38.5 16l4-9" stroke="#8fe36b" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="21" cy="6.5" r="2.8" fill="#8fe36b" />
        <circle cx="43" cy="6.5" r="2.8" fill="#8fe36b" />
        <path d="M32 13c13 0 21 8.5 21 19.5C53 45 41.5 55 32 55S11 45 11 32.5C11 21.5 19 13 32 13Z" fill="#8fe36b" />
        <ellipse cx="22.5" cy="32.5" rx="5.8" ry="8.2" transform="rotate(22 22.5 32.5)" fill={INK} />
        <ellipse cx="41.5" cy="32.5" rx="5.8" ry="8.2" transform="rotate(-22 41.5 32.5)" fill={INK} />
        <circle cx="24.5" cy="29.5" r="1.9" fill="#fff" />
        <circle cx="39.5" cy="29.5" r="1.9" fill="#fff" />
        <path d="M28 46.5c2.5 2 5.5 2 8 0" {...line} strokeWidth={1.8} />
      </>
    ),
  },
  ghost: {
    bg: "#b8c6f5",
    art: (
      <>
        <path d="M13.5 34c0-12 8-20.5 18.5-20.5S50.5 22 50.5 34v21l-6.2-5-6.1 5-6.2-5-6.2 5-6.1-5-6.2 5Z" fill="#fff" />
        <ellipse cx="25.5" cy="31" rx="3.2" ry="4.8" fill={INK} />
        <ellipse cx="38.5" cy="31" rx="3.2" ry="4.8" fill={INK} />
        <circle cx="26.4" cy="29" r="1.1" fill="#fff" />
        <circle cx="39.4" cy="29" r="1.1" fill="#fff" />
        <ellipse cx="32" cy="41.5" rx="3.2" ry="4" fill={INK} />
        <ellipse cx="20.5" cy="38.5" rx="3" ry="1.9" fill={PINK} opacity="0.8" />
        <ellipse cx="43.5" cy="38.5" rx="3" ry="1.9" fill={PINK} opacity="0.8" />
      </>
    ),
  },
  dragon: {
    bg: "#ffe7a0",
    art: (
      <>
        <path d="M20 24 16 9l11 9ZM44 24l4-15-11 9Z" fill="#fff3d6" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M28.5 19 32 11l3.5 8Z" fill="#e5484d" />
        <ellipse cx="32" cy="36" rx="19.5" ry="18.5" fill="#3fb58f" />
        <ellipse cx="32" cy="45" rx="13" ry="8.5" fill="#7ddbb9" />
        <circle cx="24" cy="31.5" r="5" fill="#ffe14d" />
        <circle cx="40" cy="31.5" r="5" fill="#ffe14d" />
        <ellipse cx="24" cy="31.5" rx="1.4" ry="3.8" fill={INK} />
        <ellipse cx="40" cy="31.5" rx="1.4" ry="3.8" fill={INK} />
        <circle cx="28" cy="43" r="1.3" fill={INK} />
        <circle cx="36" cy="43" r="1.3" fill={INK} />
        <path d="M24 48.5c5 3 11 3 16 0" {...line} strokeWidth={1.8} />
        <path d="M25.5 49.2l1.8 3.6 1.9-2.6ZM38.5 49.2l-1.8 3.6-1.9-2.6Z" fill="#fff" stroke={INK} strokeWidth="0.8" strokeLinejoin="round" />
      </>
    ),
  },
  dino: {
    bg: "#cfe8ff",
    art: (
      <>
        <path d="M20.5 22l3-9 4.5 6.5ZM28.5 17.5 32 8l3.5 9.5ZM36 19.5l4.5-6.5 3 9Z" fill="#ffb84d" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M12.5 40c0-14 8.5-23.5 19.5-23.5S51.5 26 51.5 40c0 9-8 15-19.5 15S12.5 49 12.5 40Z" fill="#4f8fe0" />
        <circle cx="17.5" cy="33" r="1.7" fill="#3a74c2" />
        <circle cx="46" cy="30" r="2" fill="#3a74c2" />
        <circle cx="42" cy="24.5" r="1.3" fill="#3a74c2" />
        <circle cx="24" cy="32" r="5.4" fill="#fff" />
        <circle cx="40" cy="32" r="5.4" fill="#fff" />
        <Eye x={24.7} y={32.4} r={2.7} />
        <Eye x={39.3} y={32.4} r={2.7} />
        <path d="M18.5 42c7 9.5 20 9.5 27 0Z" fill={INK} />
        <path d="M20.5 42l2.4 3.2 2.4-3.2 2.4 3.2 2.3-3.2 2.4 3.2 2.3-3.2 2.4 3.2 2.4-3.2 2.3 3.2 1.7-3.2Z" fill="#fff" />
      </>
    ),
  },
  unicorn: {
    bg: "#e3d4ff",
    art: (
      <>
        <circle cx="16.5" cy="29" r="6.5" fill="#ff7aa8" />
        <circle cx="14" cy="39.5" r="6.2" fill="#7ac7ff" />
        <circle cx="17.5" cy="49" r="5.4" fill="#9be38a" />
        <path d="M27.5 21 32 4l4.5 17Z" fill="#f5b81c" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M29.8 13.5l4 1.8M28.8 17.8l5.6 2" stroke="#c98b00" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M19.5 27 20 14l9 8ZM44.5 27 44 14l-9 8Z" fill="#fff" />
        <path d="M22 23.5l.4-5 3.6 3.3ZM42 23.5l-.4-5-3.6 3.3Z" fill={PINK} />
        <ellipse cx="32" cy="38" rx="15.5" ry="18" fill="#fff" />
        <path d="M24 22c3-3.5 9-4 12-1-3 .5-4 2-5 4.5-1.5-2-4-3.5-7-3.5Z" fill="#ff7aa8" />
        <ellipse cx="32" cy="49" rx="10" ry="7" fill="#ffd0dd" />
        <Eye x={25} y={36} />
        <Eye x={39} y={36} />
        <path d="M20.5 33.5l-2-1.5M43.5 33.5l2-1.5" {...line} strokeWidth={1.3} />
        <circle cx="28.8" cy="48" r="1" fill="#c2607c" />
        <circle cx="35.2" cy="48" r="1" fill="#c2607c" />
        <path d="M28.5 52c2.2 1.5 4.8 1.5 7 0" {...line} strokeWidth={1.6} />
      </>
    ),
  },
  yeti: {
    bg: "#9fd8ef",
    art: (
      <>
        <path d="M16.5 25 10 16l10.5 2ZM47.5 25 54 16l-10.5 2Z" fill="#6c8aa8" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
        <g fill="#fff">
          <circle cx="32" cy="37" r="18.5" />
          <circle cx="32" cy="17.5" r="5.5" />
          <circle cx="22.5" cy="20" r="5.5" />
          <circle cx="41.5" cy="20" r="5.5" />
          <circle cx="15" cy="27.5" r="5.5" />
          <circle cx="49" cy="27.5" r="5.5" />
          <circle cx="12" cy="37.5" r="5.5" />
          <circle cx="52" cy="37.5" r="5.5" />
          <circle cx="15" cy="47.5" r="5.5" />
          <circle cx="49" cy="47.5" r="5.5" />
          <circle cx="22.5" cy="54" r="5.5" />
          <circle cx="41.5" cy="54" r="5.5" />
          <circle cx="32" cy="56" r="5.5" />
        </g>
        <ellipse cx="32" cy="38" rx="13.5" ry="12.5" fill="#8fc7e8" />
        <Eye x={26} y={34.5} />
        <Eye x={38} y={34.5} />
        <path d="M24.5 43c4.5 4.5 10.5 4.5 15 0" {...line} strokeWidth={2} />
        <path d="M27.2 44.8h3.4l-.3-3.4h-2.8Z" fill="#fff" stroke={INK} strokeWidth="1" strokeLinejoin="round" />
      </>
    ),
  },
  slime: {
    bg: "#ffd6ec",
    art: (
      <>
        <path d="M11.5 48c-2-18 6.5-32.5 20.5-32.5S54.5 30 52.5 48c-.6 4.5-5.4 4.5-6 0-.8 6-6.2 6-7 0-.8 5-6.2 5-7 0-.8 6-6.2 6-7 0-.8 5-6.2 5-7 0-.6 4.5-6.4 4.5-7 0Z" fill="#37c6c0" />
        <ellipse cx="22" cy="24" rx="4.5" ry="2.6" transform="rotate(-32 22 24)" fill="#fff" opacity="0.55" />
        <circle cx="24" cy="33" r="6" fill="#fff" />
        <circle cx="40.5" cy="31.5" r="4.4" fill="#fff" />
        <Eye x={24.8} y={33.5} r={3} />
        <Eye x={40.2} y={31.9} r={2.2} />
        <path d="M24 42c5 4.5 12 4.5 17-1" {...line} strokeWidth={2} />
        <path d="M30.5 44.3h5.5v3.4a2.75 2.75 0 0 1-5.5 0Z" fill="#ff7f96" stroke={INK} strokeWidth="1.2" />
      </>
    ),
  },
};

/** One of the set, round, at `size` px. Decorative: the caller names it
 *  (a picker's button carries the picture's name; beside a learner's name
 *  it says nothing more). */
export function AvatarPicture({ id, size, className = "" }: { id: AvatarId; size: number; className?: string }) {
  const { bg, art } = DRAWINGS[id];
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className={`shrink-0 rounded-full ${className}`} style={{ background: bg }}>
      {art}
    </svg>
  );
}
