import { Bar, BarChart, BarStack, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { seriesColor, type Point, type Series } from "../usageData";

/* The Usage page's plot (ld-yep), in its own file so Recharts is loaded only
 * when the owner opens that page (UsageView imports this lazily). One
 * measure over time, as lines or as stacked bars, one series per family,
 * grown-up or learner when split. The colours are the --series-N slots of
 * index.css (validated for both themes); the marks carry them, the text
 * never does. */

const TICK = { fill: "var(--fg-3)", fontSize: 11 };

export default function UsageChart({
  points,
  series,
  view,
  fmt,
  axis,
  label,
}: {
  points: Point[];
  series: Series[];
  view: "line" | "bars";
  fmt: (v: number) => string;
  /** The axis's own format (a tick may need more digits than a readout). */
  axis: (v: number) => string;
  /** What is plotted, for the chart's accessible name. */
  label: string;
}) {
  const names = new Map(points.map((p) => [p.key, p.label]));
  const tip = (p: TooltipContentProps) => <Tip active={p.active} point={p.payload?.[0]?.payload as Point | undefined} series={series} fmt={fmt} line={view === "line"} />;
  const x = (
    <XAxis dataKey="key" tickFormatter={(k: string) => names.get(k) ?? k} tick={TICK} tickLine={false} axisLine={{ stroke: "var(--line-strong)" }} interval="preserveStartEnd" minTickGap={28} />
  );
  const y = <YAxis width={56} tickFormatter={axis} tick={TICK} tickLine={false} axisLine={false} />;
  const grid = <CartesianGrid vertical={false} stroke="var(--line)" />;
  const margin = { top: 8, right: 12, bottom: 0, left: 0 };
  return (
    <div className="h-72 w-full" role="img" aria-label={`${label} over time`}>
      <ResponsiveContainer width="100%" height="100%">
        {view === "line" ? (
          <LineChart data={points} margin={margin}>
            {grid}
            {x}
            {y}
            <Tooltip content={tip} cursor={{ stroke: "var(--line-strong)", strokeWidth: 1 }} isAnimationActive={false} />
            {series.map((s) => (
              <Line
                key={s.id}
                type="linear"
                dataKey={s.id}
                name={s.name}
                stroke={seriesColor(s.slot)}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                // Markers only where there is room for them; a single point has no line to show it.
                dot={points.length <= 14 ? { r: 4, fill: seriesColor(s.slot), stroke: "var(--panel)", strokeWidth: 2 } : false}
                activeDot={{ r: 5, fill: seriesColor(s.slot), stroke: "var(--panel)", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        ) : (
          <BarChart data={points} margin={margin} barCategoryGap="18%">
            {grid}
            {x}
            {y}
            <Tooltip content={tip} cursor={{ fill: "var(--raised)", stroke: "none", opacity: 0.6 }} isAnimationActive={false} />
            <BarStack radius={[4, 4, 0, 0]}>
              {series.map((s) => (
                // The 1px surface stroke on each segment leaves a 2px gap between neighbours.
                <Bar key={s.id} dataKey={s.id} name={s.name} fill={seriesColor(s.slot)} stroke="var(--panel)" strokeWidth={series.length > 1 ? 1 : 0} maxBarSize={24} isAnimationActive={false} />
              ))}
            </BarStack>
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** One readout for the bucket under the pointer: every series there, the
 *  value leading, the name after its colour key. */
function Tip({ active, point, series, fmt, line }: { active?: boolean; point?: Point; series: Series[]; fmt: (v: number) => string; line: boolean }) {
  if (!active || !point) return null;
  const rows = series.map((s) => ({ s, v: Number(point[s.id] ?? 0) })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v);
  return (
    <div className="rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 text-fg-3">{point.long}</div>
      {series.length > 1 &&
        rows.map(({ s, v }) => (
          <div key={s.id} className="flex items-center gap-2 py-0.5">
            <span aria-hidden="true" className={line ? "h-0.5 w-3 shrink-0 rounded-full" : "size-2 shrink-0 rounded-[2px]"} style={{ background: seriesColor(s.slot) }} />
            <span className="font-semibold tabular-nums text-fg">{fmt(v)}</span>
            <span className="text-fg-2">{s.name}</span>
          </div>
        ))}
      <div className={`flex items-center gap-2 ${series.length > 1 ? "mt-1 border-t border-line pt-1" : ""}`}>
        <span className="font-semibold tabular-nums text-fg">{fmt(point.total)}</span>
        {series.length > 1 && <span className="text-fg-3">in all</span>}
      </div>
    </div>
  );
}
