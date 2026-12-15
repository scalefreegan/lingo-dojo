import { Fragment, lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ApiError, getUsage } from "../api";
import type { UsageReply, UsageReportRow } from "../types";
import { USAGE_FIRST_DAY } from "../../shared/wire.ts";
import {
  axisFmtFor, big, breakdown, chartData, daysIn, defaultEvery, everyChoices, EVERY_LABEL, fmtFor, hoursKept, pickable, localDay, localHour, MEASURES, mins, NONE, nameOf, PRESETS, presetWindow, seriesColor, SPLITS, sumOf, usd,
  type Every, type Measure, type Point, type Preset, type Series, type Split, type Sum,
} from "../usageData";
import { Card } from "./ui";

// Recharts comes with the chart, so only the owner's Usage page loads it.
const UsageChart = lazy(() => import("./UsageChart"));

/* The owner's Usage page (ld-yep, docs/DATA.md §Usage): what each family's
 * use of the app cost in paid calls, from the server's count. Claude's
 * dollars are estimates at API prices (the app runs on a subscription, whose
 * own meter can't be split per account); ElevenLabs and Azure are counted in
 * what they bill by.
 *
 * One row of filters scopes everything under it: the calendar days (presets,
 * or any two dates) and, if wanted, one family. Then the totals, a chart of
 * one measure over time (lines, stacked bars or a table; by hour, day, week
 * or month; together or split by family, grown-up or learner), the table
 * by family, and Claude by what each run was for. */

type View = "line" | "bars" | "table";
const VIEWS: { id: View; label: string }[] = [
  { id: "line", label: "Line" },
  { id: "bars", label: "Bars" },
  { id: "table", label: "Table" },
];

export default function UsageView() {
  // Today and this hour, as the page's clock had them when the report last
  // arrived: the presets end on it and the hours stop at it.
  const [clock, setClock] = useState(() => new Date());
  const today = localDay(clock);
  const [preset, setPreset] = useState<Preset | "custom">("month");
  const [custom, setCustom] = useState<{ from: string; to: string }>({ from: today, to: today });
  const [family, setFamily] = useState("all");
  const [measure, setMeasure] = useState<Measure>("claudeUsd");
  const [split, setSplit] = useState<Split>("total");
  const [everyPick, setEveryPick] = useState<Every | null>(null);
  const [view, setView] = useState<View>("line");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [data, setData] = useState<UsageReply | null>(null);
  const [loading, setLoading] = useState(true);
  // Bumped by every ask: a press that changes neither the days nor the
  // step (This month again, Hour while on Hour) still reads again, so
  // what marked the page as loading always has a reply to clear it.
  const [asked, setAsked] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const win = preset === "custom" ? custom : presetWindow(preset, today);
  // All time has no first day until the report names one: its earliest row.
  const first = useMemo(() => (data?.rows.length ? data.rows.reduce((a, r) => (r.t < a ? r.t : a), data.rows[0].t).slice(0, 10) : null), [data]);
  const from = win.from ?? (data && data.from === null ? first : null);
  const span = from ? daysIn(from, win.to) : null;
  const choices = everyChoices(win.from ? span : null, !!win.from && hoursKept(win.from, today));
  const every = everyPick && choices.includes(everyPick) ? everyPick : choices.includes(defaultEvery(span)) ? defaultEvery(span) : "day";
  const by = every === "hour" ? "hour" : "day";

  useEffect(() => {
    let live = true;
    getUsage({ from: win.from, to: win.to, by }).then(
      (r) => {
        if (!live) return;
        setData(r);
        // The page's clock, as of this reply: past midnight the presets move
        // to the new day (and that asks once more).
        setClock(new Date());
        setError(null);
        setLoading(false);
      },
      (e: unknown) => {
        if (!live) return;
        setError(e instanceof ApiError ? e.message : String(e));
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
  }, [win.from, win.to, by, asked]);

  /** Another read is on its way: the frame stays while it loads. */
  const ask = (fn: () => void) => {
    setLoading(true);
    setAsked((n) => n + 1);
    fn();
  };
  /** Other days: the step goes back to the one that fits them (a month
   *  picked for a year is no way to look at five days). */
  const otherDays = (fn: () => void) =>
    ask(() => {
      setEveryPick(null);
      fn();
    });
  const pickDay = (k: "from" | "to", v: string) => {
    if (!pickable(v, today)) return;
    const base = { from: win.from ?? first ?? today, to: win.to };
    const next = { ...base, [k]: v };
    // The two ends never cross: the other one follows.
    if (next.from > next.to) next[k === "from" ? "to" : "from"] = v;
    otherDays(() => {
      setCustom(next);
      setPreset("custom");
    });
  };

  // What the report holds is for the days and step it was asked with.
  // While another is on its way, or after one failed, the old one stays
  // up as what it is: dimmed, and drawn over its own days, never as the
  // numbers of the days now picked.
  const current = !!data && data.by === by && data.from === win.from && data.to === win.to;
  const stale = loading || !current;
  const families = useMemo(() => {
    const m = new Map<string, UsageReportRow[]>();
    for (const r of data?.rows ?? []) m.set(r.familyId ?? NONE, [...(m.get(r.familyId ?? NONE) ?? []), r]);
    return [...m.entries()].map(([id, rows]) => ({ id, rows, sum: sumOf(rows) })).sort((a, b) => b.sum.claudeUsd - a.sum.claudeUsd || b.sum.elevenChars - a.sum.elevenChars || b.sum.calls - a.sum.calls);
  }, [data]);
  // A family picked in one window may have nothing in the next: then it is
  // no longer a choice, and the page shows everyone again instead of an
  // empty chart under a picker that says otherwise.
  const fam = family !== "all" && families.some((f) => f.id === family) ? family : "all";
  const rows = useMemo(() => (data?.rows ?? []).filter((r) => fam === "all" || (r.familyId ?? NONE) === fam), [data, fam]);
  const total = useMemo(() => sumOf(rows), [rows]);
  const byKind = useMemo(() => {
    const m = new Map<string, UsageReportRow[]>();
    for (const r of rows) if (r.provider === "claude") m.set(r.kind, [...(m.get(r.kind) ?? []), r]);
    return [...m.entries()].map(([k, rs]) => [k, sumOf(rs)] as const).sort((a, b) => b[1].claudeUsd - a[1].claudeUsd);
  }, [rows]);
  const nowHour = localHour(clock);
  const names = data?.names;
  // The chart's days and step: the report's own while it isn't the one asked for.
  const drawn = current || !data ? { from, to: win.to, every } : { from: data.from ?? first, to: data.to, every: (data.by === "hour" ? "hour" : every === "hour" ? "day" : every) as Every };
  // A few thousand rows at most: summed again on each render, no memo to keep in step.
  const chart = names && drawn.from ? chartData(rows, { measure, split, every: drawn.every, from: drawn.from, to: drawn.to, names, nowHour }) : null;
  const m = MEASURES.find((x) => x.id === measure)!;
  const fmt = fmtFor(m.unit);

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" data-testid="usage-view">
      <h1 className="font-[family-name:var(--font-display)] text-xl font-semibold text-fg">Usage</h1>

      {/* The filters: one row, above everything they scope. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="usage-filters">
        <div role="radiogroup" aria-label="Time range" className="flex flex-wrap gap-1">
          {PRESETS.map((p) => (
            <Pill key={p.id} on={preset === p.id} onClick={() => otherDays(() => setPreset(p.id))}>
              {p.label}
            </Pill>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-sm text-fg-2">
          <DayField label="From" value={from ?? ""} today={today} onPick={(v) => pickDay("from", v)} testid="usage-from" />
          <span className="text-fg-3">to</span>
          <DayField label="To" value={win.to} today={today} onPick={(v) => pickDay("to", v)} testid="usage-to" />
        </div>
        {families.length > 1 && (
          <select aria-label="Family" value={fam} onChange={(e) => setFamily(e.target.value)} className={FIELD} data-testid="usage-family">
            <option value="all">Every family</option>
            {families.map((f) => (
              <option key={f.id} value={f.id}>
                {nameOf(f.id, "family", data!.names)}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="text-sm text-fg-3">
        Counted by the app since this page was added. Claude's dollars are <strong className="font-medium text-fg-2">estimates</strong> at API prices: the app runs on your Claude subscription, whose own meter can't be split per account. Lines
        replayed from the audio cache cost nothing and aren't counted. Days and hours are this computer's own.
      </p>
      {error && (
        <p className="text-sm text-err" role="alert">
          {error}
          {data && !current ? " What is below is the last report read, not the days picked." : ""}
        </p>
      )}
      {!data && !error && <p className="text-sm text-fg-3">Loading…</p>}
      {data && (
        <div className={`flex flex-col gap-4 transition-opacity ${stale ? "opacity-60" : ""}`} aria-busy={loading}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile label="Claude (estimate)" value={usd(total.claudeUsd)} sub={`${big(total.claudeTokens)} tokens`} />
            <Tile label="ElevenLabs" value={`${big(total.elevenChars)} chars`} sub={`${mins(total.elevenSec)} transcribed`} />
            <Tile label="Azure speech" value={`${mins(total.azureSec)}`} sub={`${big(total.azureChars)} chars spoken`} />
            <Tile label="Pictures" value={big(total.images)} sub={total.imageUsd ? `${usd(total.imageUsd)} est.` : "drawn"} />
          </div>
          <ElevenAccount value={data.elevenlabs} />

          <Card className="flex flex-col gap-3" data-testid="usage-chart">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto text-base font-semibold text-fg">Over time</h2>
              <select aria-label="Measure" value={measure} onChange={(e) => setMeasure(e.target.value as Measure)} className={FIELD} data-testid="usage-measure">
                {MEASURES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
              <select aria-label="Split" value={split} onChange={(e) => setSplit(e.target.value as Split)} className={FIELD} data-testid="usage-split">
                {SPLITS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
              <Segments label="Every" value={every} options={choices.map((id) => ({ id, label: EVERY_LABEL[id] }))} onPick={(id) => (id === "hour" || every === "hour" ? ask(() => setEveryPick(id)) : setEveryPick(id))} />
              <Segments label="Shown as" value={view} options={VIEWS} onPick={setView} />
            </div>
            {!chart || chart.points.every((p) => p.total === 0) ? (
              <p className="py-10 text-center text-sm text-fg-3">{current ? "Nothing counted for this in the days picked." : loading ? "Loading…" : "These days couldn't be read."}</p>
            ) : (
              <>
                <p className="text-sm text-fg-2">
                  <span className="font-semibold tabular-nums text-fg">{fmt(chart.points.reduce((s, p) => s + p.total, 0))}</span> <span className="text-fg-3">in these days, per {drawn.every}</span>
                </p>
                {view === "table" ? (
                  <ChartTable points={chart.points} series={chart.series} fmt={fmt} every={drawn.every} />
                ) : (
                  <Suspense fallback={<div className="h-72" />}>
                    <UsageChart points={chart.points} series={chart.series} view={view} fmt={fmt} axis={axisFmtFor(m.unit)} label={m.label} />
                  </Suspense>
                )}
                {chart.series.length > 1 && view !== "table" && <Legend series={chart.series} fmt={fmt} line={view === "line"} />}
              </>
            )}
          </Card>

          <Card className="flex flex-col gap-2 overflow-x-auto">
            <h2 className="text-base font-semibold text-fg">By family</h2>
            {families.length === 0 ? (
              <p className="text-sm text-fg-3">Nothing counted in these days yet.</p>
            ) : (
              <table className="w-full min-w-[40rem] text-sm" data-testid="usage-table">
                <thead className="text-left text-xs text-fg-3">
                  <tr>
                    <th className="py-1 font-medium">Family</th>
                    <th className="py-1 text-right font-medium">Claude est.</th>
                    <th className="py-1 text-right font-medium">Tokens</th>
                    <th className="py-1 text-right font-medium">ElevenLabs chars</th>
                    <th className="py-1 text-right font-medium">Transcribed</th>
                    <th className="py-1 text-right font-medium">Azure</th>
                    <th className="py-1 text-right font-medium">Pictures</th>
                  </tr>
                </thead>
                <tbody>
                  {families
                    .filter((f) => fam === "all" || f.id === fam)
                    .map((f) => {
                      const isOpen = open.has(f.id);
                      return (
                        <Fragment key={f.id}>
                          <Row
                            label={
                              <button type="button" className="text-left font-medium text-fg hover:underline" aria-expanded={isOpen} onClick={() => toggle(f.id)}>
                                <span aria-hidden="true" className="mr-1 inline-block w-3 text-fg-3">
                                  {isOpen ? "▾" : "▸"}
                                </span>
                                {nameOf(f.id, "family", data.names)}
                              </button>
                            }
                            s={f.sum}
                            strong
                          />
                          {isOpen && f.id !== NONE && (
                            <>
                              <SubHead text="Grown-ups" />
                              {breakdown(f.rows, "user", data.names).map((p) => (
                                <Row key={`u${p.id}`} label={<span className="pl-4 text-fg-2">{p.name}</span>} s={p.sum} />
                              ))}
                              <SubHead text="Learners" />
                              {breakdown(f.rows, "learner", data.names).map((p) => (
                                <Row key={`l${p.id}`} label={<span className="pl-4 text-fg-2">{p.name}</span>} s={p.sum} />
                              ))}
                            </>
                          )}
                        </Fragment>
                      );
                    })}
                </tbody>
              </table>
            )}
          </Card>

          {byKind.length > 0 && (
            <Card className="flex flex-col gap-2">
              <h2 className="text-base font-semibold text-fg">Claude, by what it was for</h2>
              <table className="w-full text-sm">
                <tbody>
                  {byKind.map(([k, s]) => (
                    <tr key={k} className="border-t border-line">
                      <td className="py-1 text-fg-2">{KIND_NAMES[k] ?? k}</td>
                      <td className="py-1 text-right tabular-nums text-fg-3">{big(s.calls)} runs</td>
                      <td className="py-1 text-right tabular-nums text-fg-3">{big(s.claudeTokens)} tokens</td>
                      <td className="py-1 text-right tabular-nums text-fg">{usd(s.claudeUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

const FIELD = "rounded-md border border-line bg-panel px-2 py-1 text-sm text-fg";

const KIND_NAMES: Record<string, string> = {
  "voice-turn": "Scene turns (the dojo master)",
  recap: "Recaps after a scene",
  "content-agent": "Content agent",
  "answer-grader": "Practice answer checks",
  digest: "Weekly digests",
  "fill-the-gap": "Fill-the-gap sentences",
  "picture-check": "Picture checks",
  "pool-words": "Shared picture words",
  "pool-kids-check": "Shared pictures: kids check",
  "reading-check": "Mandarin reading checks",
};

/** A date field that asks for nothing until it holds a whole day the page
 *  can have. While a year is being typed the field reports each digit as a
 *  date of its own (0002-12-14, 0020-…): those stay in the field, as typed,
 *  and never become the window (nor drag the other end with them). Leaving
 *  the field half-typed puts the window's day back. */
function DayField({ label, value, today, onPick, testid }: { label: string; value: string; today: string; onPick: (day: string) => void; testid: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="date"
      aria-label={label}
      value={draft ?? value}
      min={USAGE_FIRST_DAY}
      max={today}
      onChange={(e) => {
        const v = e.target.value;
        if (pickable(v, today)) {
          setDraft(null);
          onPick(v);
        } else setDraft(v);
      }}
      onBlur={() => setDraft(null)}
      className={FIELD}
      data-testid={testid}
    />
  );
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={`rounded-full border px-3 py-1 text-sm ${on ? "border-accent bg-accent-soft text-accent" : "border-line text-fg-2 hover:bg-raised"}`}>
      {children}
    </button>
  );
}

/** A few choices of which one is on, side by side. */
function Segments<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: readonly { id: T; label: string }[]; onPick: (id: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex overflow-hidden rounded-md border border-line">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onPick(o.id)}
          className={`px-2.5 py-1 text-sm ${value === o.id ? "bg-accent-soft font-medium text-accent" : "bg-panel text-fg-2 hover:bg-raised"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Who each colour is, with its total for the window: named in text, the
 *  mark beside it carrying the colour. */
function Legend({ series, fmt, line }: { series: Series[]; fmt: (v: number) => string; line: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-2" data-testid="usage-legend">
      {series.map((s) => (
        <li key={s.id} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={line ? "h-0.5 w-3.5 rounded-full" : "size-2.5 rounded-[3px]"} style={{ background: seriesColor(s.slot) }} />
          <span>{s.name}</span>
          <span className="tabular-nums text-fg-3">{fmt(s.total)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The chart's numbers as a table: every bucket, newest first. */
function ChartTable({ points, series, fmt, every }: { points: Point[]; series: Series[]; fmt: (v: number) => string; every: Every }) {
  const many = series.length > 1;
  return (
    <div className="max-h-96 overflow-auto">
      <table className="w-full text-sm" data-testid="usage-chart-table">
        <thead className="sticky top-0 bg-panel text-left text-xs text-fg-3">
          <tr>
            <th className="py-1 font-medium">{EVERY_LABEL[every]}</th>
            {many &&
              series.map((s) => (
                <th key={s.id} className="py-1 pl-3 text-right font-medium">
                  <span aria-hidden="true" className="mr-1 inline-block size-2 rounded-[2px] align-middle" style={{ background: seriesColor(s.slot) }} />
                  {s.name}
                </th>
              ))}
            <th className="py-1 pl-3 text-right font-medium">{many ? "In all" : "Amount"}</th>
          </tr>
        </thead>
        <tbody>
          {[...points].reverse().map((p) => (
            <tr key={p.key} className="border-t border-line">
              <td className="py-1 text-fg-2">{p.long}</td>
              {many &&
                series.map((s) => (
                  <td key={s.id} className="py-1 pl-3 text-right tabular-nums text-fg-2">
                    {fmt(Number(p[s.id] ?? 0))}
                  </td>
                ))}
              <td className="py-1 pl-3 text-right tabular-nums text-fg">{fmt(p.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ label, s, strong = false }: { label: React.ReactNode; s: Sum; strong?: boolean }) {
  const c = `py-1.5 text-right tabular-nums ${strong ? "text-fg" : "text-fg-2"}`;
  return (
    <tr className="border-t border-line">
      <td className="py-1.5">{label}</td>
      <td className={c}>{usd(s.claudeUsd)}</td>
      <td className={c}>{big(s.claudeTokens)}</td>
      <td className={c}>{big(s.elevenChars)}</td>
      <td className={c}>{mins(s.elevenSec + s.azureSec)}</td>
      <td className={c}>{big(s.azureChars)} ch</td>
      <td className={c}>{big(s.images)}</td>
    </tr>
  );
}

function SubHead({ text }: { text: string }) {
  return (
    <tr>
      <td colSpan={7} className="pt-2 pl-4 text-xs font-medium text-fg-3">
        {text}
      </td>
    </tr>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card className="flex flex-col gap-0.5">
      <span className="text-xs text-fg-3">{label}</span>
      <span className="font-[family-name:var(--font-display)] text-2xl font-semibold text-fg">{value}</span>
      <span className="text-xs text-fg-3">{sub}</span>
    </Card>
  );
}

function ElevenAccount({ value }: { value: UsageReply["elevenlabs"] }) {
  if (!value) return null;
  if ("error" in value) return <p className="text-sm text-fg-3">ElevenLabs account: {value.error}</p>;
  const pct = value.limit ? Math.min(100, (value.used / value.limit) * 100) : 0;
  return (
    <div className="flex flex-col gap-1" data-testid="usage-eleven">
      <p className="text-sm text-fg-2">
        ElevenLabs account ({value.tier || "plan"}), every use including outside this app: <span className="tabular-nums">{big(value.used)}</span> of <span className="tabular-nums">{big(value.limit)}</span> characters this period
        {value.resetsAt ? `, resets ${new Date(value.resetsAt).toLocaleDateString()}` : ""}.
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-raised" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="ElevenLabs characters used this period">
        <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
