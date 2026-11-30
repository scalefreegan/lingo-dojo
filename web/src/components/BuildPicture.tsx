import { buildLayout, drawnCount, filledPieces, type BuildPiece } from "../../shared/build";
import type { BuildKind } from "../../shared/rewards";

/* The big build's picture (docs/DATA.md §The big build and the prize
 * shelf): the goal drawn piece by piece from web/shared/build.ts's layout,
 * the pieces its stickers have filled in their toy colours and the rest as
 * faint dashed outlines in the text colour (so it reads in either theme).
 * No image, no asset, no brand: studded bricks on a base plate, toy cars
 * on a road, or round pieces in a jar. The pieces filled since `from` pop
 * in (index.css ld-piece-pop, switched off under prefers-reduced-motion).
 * The picture is decoration for the child; its label says the count. */

const PAD = 6;

function Piece({ p, on, fresh, delay }: { p: BuildPiece; on: boolean; fresh: boolean; delay: number }) {
  const ghost = { fill: "none", stroke: "currentColor", strokeOpacity: 0.28, strokeDasharray: "2 2", strokeWidth: 1 };
  const cls = fresh ? "ld-piece-pop" : undefined;
  const style = fresh ? { animationDelay: `${delay}ms` } : undefined;
  if (p.shape === "brick") {
    const studs = [p.x + p.w * 0.25 - 3, p.x + p.w * 0.75 - 3];
    return (
      <g className={cls} style={style} data-filled={on || undefined}>
        {studs.map((x) => (
          <rect key={x} x={x} y={p.y - 3} width={6} height={3.5} rx={1} {...(on ? { fill: p.color, stroke: "rgba(0,0,0,0.25)", strokeWidth: 0.6 } : ghost)} />
        ))}
        <rect x={p.x + 0.5} y={p.y + 0.5} width={p.w - 1} height={p.h - 1} rx={2} {...(on ? { fill: p.color, stroke: "rgba(0,0,0,0.25)", strokeWidth: 0.8 } : ghost)} />
        {on && <rect x={p.x + 2} y={p.y + p.h - 3.5} width={p.w - 4} height={2} rx={1} fill="rgba(0,0,0,0.15)" />}
      </g>
    );
  }
  if (p.shape === "wheel") {
    const r = p.w / 2;
    return (
      <g className={cls} style={style} data-filled={on || undefined}>
        <circle cx={p.x + r} cy={p.y + r} r={r} {...(on ? { fill: p.color } : ghost)} />
        {on && <circle cx={p.x + r} cy={p.y + r} r={r * 0.4} fill="#c9c9c9" />}
      </g>
    );
  }
  if (p.shape === "bead") {
    const r = p.w / 2 - 0.7;
    return (
      <g className={cls} style={style} data-filled={on || undefined}>
        <circle cx={p.x + p.w / 2} cy={p.y + p.h / 2} r={r} {...(on ? { fill: p.color, stroke: "rgba(0,0,0,0.2)", strokeWidth: 0.6 } : ghost)} />
        {on && <circle cx={p.x + p.w / 2 - r * 0.35} cy={p.y + p.h / 2 - r * 0.35} r={r * 0.3} fill="rgba(255,255,255,0.55)" />}
      </g>
    );
  }
  // A car's body or cabin.
  const rx = p.shape === "body" ? 4 : 3;
  return (
    <g className={cls} style={style} data-filled={on || undefined}>
      <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={rx} {...(on ? { fill: p.color, stroke: "rgba(0,0,0,0.25)", strokeWidth: 0.8 } : ghost)} />
      {on && p.shape === "cabin" && <rect x={p.x + 3} y={p.y + 2} width={p.w - 6} height={p.h - 4} rx={2} fill="rgba(255,255,255,0.7)" />}
      {on && p.shape === "body" && <circle cx={p.x + p.w - 3} cy={p.y + 4} r={1.6} fill="#fff6c2" />}
    </g>
  );
}

export function BuildPicture({
  kind, pieces, have, from, label, className = "",
}: { kind: BuildKind; pieces: number; have: number; from?: number; label?: string; className?: string }) {
  const layout = buildLayout(kind, pieces);
  const drawn = drawnCount(kind, pieces);
  const filled = filledPieces(pieces, drawn, have);
  const before = from === undefined ? filled : filledPieces(pieces, drawn, from);
  const w = layout.width + PAD * 2;
  const h = layout.height + PAD * 2 + (kind === "bricks" ? 4 : 0);
  return (
    <svg
      viewBox={`${-PAD} ${-PAD} ${w} ${h}`}
      className={`text-fg ${className}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-testid="build-picture"
      data-filled={filled}
      data-drawn={drawn}
    >
      {kind === "bricks" && <rect x={-3} y={layout.height} width={layout.width + 6} height={5} rx={2} fill="#46a758" opacity={0.85} />}
      {kind === "cars" &&
        Array.from({ length: Math.round(layout.height / 30) }, (_, r) => (
          <line key={r} x1={0} x2={layout.width} y1={r * 30 + 27.5} y2={r * 30 + 27.5} stroke="currentColor" strokeOpacity={0.3} strokeWidth={1.5} strokeDasharray="6 4" />
        ))}
      {kind === "other" && (
        <path
          d={`M 3 4 H ${layout.width - 3} M 1 8 Q 0 8 0 12 V ${layout.height - 6} Q 0 ${layout.height} 6 ${layout.height} H ${layout.width - 6} Q ${layout.width} ${layout.height} ${layout.width} ${layout.height - 6} V 12 Q ${layout.width} 8 ${layout.width - 1} 8`}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.45}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      )}
      {layout.pieces.map((p) => (
        <Piece key={p.i} p={p} on={p.i < filled} fresh={p.i >= before && p.i < filled} delay={(p.i - before) * 90} />
      ))}
    </svg>
  );
}
