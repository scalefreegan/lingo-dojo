/* The sticker book's glyphs (Stickers.tsx, Rewards.tsx, StickerBookView.tsx):
 * a star, the big build's bricks and the treat jar, drawn inline (no asset). */

export const StarGlyph = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" fill="#f5b81c" stroke="#d48a00" strokeWidth="1.2" strokeLinejoin="round" />
  </svg>
);

/** The big build: a stack of toy bricks. */
export const BuildGlyph = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="8" y="40" width="22" height="16" rx="2" fill="#e5484d" />
    <rect x="34" y="40" width="22" height="16" rx="2" fill="#3e8ed0" />
    <rect x="20" y="22" width="24" height="16" rx="2" fill="#f5b81c" />
    {[12, 22, 38, 48].map((x) => (
      <rect key={x} x={x} y="36" width="6" height="4" rx="1" fill={x < 30 ? "#c8363b" : "#2f74ad"} />
    ))}
    {[24, 34].map((x) => (
      <rect key={x} x={x} y="18" width="6" height="4" rx="1" fill="#d49a10" />
    ))}
  </svg>
);

/** The treat jar. */
export const JarGlyph = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect x="18" y="8" width="28" height="8" rx="3" fill="#8b5e3c" />
    <path d="M16 18h32c3 0 5 2 5 5v28c0 4-3 7-7 7H18c-4 0-7-3-7-7V23c0-3 2-5 5-5z" fill="#cfe8f5" stroke="#7fb3cf" strokeWidth="2" />
    <circle cx="24" cy="44" r="5" fill="#e5484d" />
    <circle cx="36" cy="47" r="5" fill="#f5b81c" />
    <circle cx="31" cy="37" r="5" fill="#5cb85c" />
    <circle cx="42" cy="38" r="4" fill="#3e8ed0" />
  </svg>
);
