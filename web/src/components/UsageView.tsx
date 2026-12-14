import { Fragment, useEffect, useMemo, useState } from "react";
import { ApiError, getUsage } from "../api";
import type { UsageRange, UsageReply, UsageReportRow } from "../types";
import { Card } from "./ui";

/* The owner's Usage page (ld-yep, docs/DATA.md §Usage): what each family's
 * use of the app cost in paid calls, from the server's count. Claude's
 * dollars are estimates at API prices (the app runs on a subscription, whose
 * own meter can't be split per account); ElevenLabs and Azure are counted in
 * what they bill by. Totals per family, opened to its grown-ups and
 * learners; a daily chart of one measure for everyone or one family. */

const RANGES: { id: UsageRange; label: string }[] = [
  { id: "month", label: "This month" },
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "all", label: "All time" },
];

type Sum = { calls: number; claudeUsd: number; claudeTokens: number; elevenChars: number; elevenSec: number; azureChars: number; azureSec: number; images: number; imageUsd: number };
const ZERO: Sum = { calls: 0, claudeUsd: 0, claudeTokens: 0, elevenChars: 0, elevenSec: 0, azureChars: 0, azureSec: 0, images: 0, imageUsd: 0 };
function add(s: Sum, r: UsageReportRow): Sum {
  const o = { ...s, calls: s.calls + r.calls };
  if (r.provider === "claude") {
    o.claudeUsd += r.costUsd;
    o.claudeTokens += r.inputTokens + r.outputTokens + r.cacheTokens;
  } else if (r.provider === "elevenlabs") {
    o.elevenChars += r.characters;
    o.elevenSec += r.seconds;
  } else if (r.provider === "azure") {
    o.azureChars += r.characters;
    o.azureSec += r.seconds;
  } else {
    o.images += r.images;
    o.imageUsd += r.costUsd;
  }
  return o;
}
const sumOf = (rows: UsageReportRow[]) => rows.reduce(add, ZERO);

/** A measure the chart can show, one series at a time. */
const MEASURES = [
  { id: "claudeUsd", label: "Claude, est. $", fmt: (v: number) => usd(v) },
  { id: "claudeTokens", label: "Claude tokens", fmt: (v: number) => big(v) },
  { id: "elevenChars", label: "ElevenLabs characters", fmt: (v: number) => big(v) },
  { id: "azureSec", label: "Azure seconds", fmt: (v: number) => big(v) },
  { id: "images", label: "Pictures drawn", fmt: (v: number) => big(v) },
] as const;
type Measure = (typeof MEASURES)[number]["id"];

const usd = (v: number) => (v === 0 ? "$0" : v < 0.01 ? "<$0.01" : `$${v.toFixed(2)}`);
const big = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${(v / 1e3).toFixed(0)}k` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : String(Math.round(v)));
const mins = (sec: number) => (sec < 60 ? `${Math.round(sec)}s` : `${(sec / 60).toFixed(sec < 600 ? 1 : 0)} min`);

export default function UsageView() {
  const [range, setRange] = useState<UsageRange>("month");
  const [data, setData] = useState<UsageReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [measure, setMeasure] = useState<Measure>("claudeUsd");
  const [family, setFamily] = useState<string>("all");
  // The chart's last day: when the report came (UTC).
  const [today, setToday] = useState("");

  useEffect(() => {
    let live = true;
    getUsage(range).then(
      (r) => {
        if (!live) return;
        setData(r);
        setToday(new Date().toISOString().slice(0, 10));
      },
      (e: unknown) => live && setError(e instanceof ApiError ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [range]);

  const famName = (id: string | null) => (id === null ? "Shared (install-wide)" : data?.names.families[id] || "A family since removed");
  const byFamily = useMemo(() => {
    const m = new Map<string | null, UsageReportRow[]>();
    for (const r of data?.rows ?? []) m.set(r.familyId, [...(m.get(r.familyId) ?? []), r]);
    return [...m.entries()].map(([id, rows]) => ({ id, rows, sum: sumOf(rows) })).sort((a, b) => b.sum.claudeUsd - a.sum.claudeUsd || b.sum.elevenChars - a.sum.elevenChars);
  }, [data]);
  const total = useMemo(() => sumOf(data?.rows ?? []), [data]);
  const byKind = useMemo(() => {
    const m = new Map<string, Sum>();
    for (const r of data?.rows ?? []) if (r.provider === "claude") m.set(r.kind, add(m.get(r.kind) ?? ZERO, r));
    return [...m.entries()].sort((a, b) => b[1].claudeUsd - a[1].claudeUsd);
  }, [data]);

  const toggle = (id: string) => setOpen((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4" data-testid="usage-view">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-xl font-semibold text-fg">Usage</h1>
        <div role="radiogroup" aria-label="Time range" className="flex flex-wrap gap-1">
          {RANGES.map((r) => (
            <button key={r.id} type="button" role="radio" aria-checked={range === r.id} onClick={() => {
              setError(null);
              setRange(r.id);
            }}
              className={`rounded-full border px-3 py-1 text-sm ${range === r.id ? "border-accent bg-accent-soft text-accent" : "border-line text-fg-2 hover:bg-raised"}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-fg-3">
        Counted by the app from when this page was added{data?.since ? `, from ${data.since} (UTC)` : ""}. Claude's dollars are <strong className="font-medium text-fg-2">estimates</strong> at API prices: the app runs on your Claude subscription, whose own meter can't be split per account. Lines replayed from the audio cache cost nothing and aren't counted.
      </p>
      {error && <p className="text-sm text-err">{error}</p>}
      {!data && !error && <p className="text-sm text-fg-3">Loading…</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile label="Claude (estimate)" value={usd(total.claudeUsd)} sub={`${big(total.claudeTokens)} tokens`} />
            <Tile label="ElevenLabs" value={`${big(total.elevenChars)} chars`} sub={`${mins(total.elevenSec)} transcribed`} />
            <Tile label="Azure speech" value={`${mins(total.azureSec)}`} sub={`${big(total.azureChars)} chars spoken`} />
            <Tile label="Pictures" value={big(total.images)} sub={total.imageUsd ? `${usd(total.imageUsd)} est.` : "drawn"} />
          </div>
          <ElevenAccount value={data.elevenlabs} />

          <Card className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto text-base font-semibold text-fg">Per day</h2>
              <select aria-label="Measure" value={measure} onChange={(e) => setMeasure(e.target.value as Measure)} className="rounded-md border border-line bg-panel px-2 py-1 text-sm text-fg">
                {MEASURES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <select aria-label="Family" value={family} onChange={(e) => setFamily(e.target.value)} className="rounded-md border border-line bg-panel px-2 py-1 text-sm text-fg">
                <option value="all">Everyone</option>
                {byFamily.map((f) => <option key={f.id ?? "shared"} value={f.id ?? "shared"}>{famName(f.id)}</option>)}
              </select>
            </div>
            <DailyBars rows={(data.rows ?? []).filter((r) => family === "all" || (r.familyId ?? "shared") === family)} since={data.since} today={today} measure={measure} />
          </Card>

          <Card className="flex flex-col gap-2 overflow-x-auto">
            <h2 className="text-base font-semibold text-fg">By family</h2>
            {byFamily.length === 0 ? (
              <p className="text-sm text-fg-3">Nothing counted in this range yet.</p>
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
                  {byFamily.map((f) => {
                    const key = f.id ?? "shared";
                    const isOpen = open.has(key);
                    const people = breakdown(f.rows, (r) => r.userId, (id) => (id ? data.names.users[id] ?? "A removed account" : "Not a person (background)"));
                    const learners = breakdown(f.rows, (r) => r.learnerId, (id) => (id ? data.names.learners[id] ?? "A removed learner" : "No learner picked"));
                    return (
                      <Fragment key={key}>
                        <Row label={
                          <button type="button" className="text-left font-medium text-fg hover:underline" aria-expanded={isOpen} onClick={() => toggle(key)}>
                            <span aria-hidden="true" className="mr-1 inline-block w-3 text-fg-3">{isOpen ? "▾" : "▸"}</span>{famName(f.id)}
                          </button>
                        } s={f.sum} strong />
                        {isOpen && f.id !== null && (
                          <>
                            <SubHead text="Grown-ups" />
                            {people.map((p) => <Row key={`u${p.id}`} label={<span className="pl-4 text-fg-2">{p.name}</span>} s={p.sum} />)}
                            <SubHead text="Learners" />
                            {learners.map((p) => <Row key={`l${p.id}`} label={<span className="pl-4 text-fg-2">{p.name}</span>} s={p.sum} />)}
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
        </>
      )}
    </div>
  );
}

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

function breakdown(rows: UsageReportRow[], key: (r: UsageReportRow) => string | null, name: (id: string | null) => string) {
  const m = new Map<string | null, UsageReportRow[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m.entries()].map(([id, rs]) => ({ id: id ?? "none", name: name(id), sum: sumOf(rs) })).sort((a, b) => b.sum.claudeUsd - a.sum.claudeUsd);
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
      <td colSpan={7} className="pt-2 pl-4 text-xs font-medium text-fg-3">{text}</td>
    </tr>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card className="flex flex-col gap-0.5">
      <span className="text-xs text-fg-3">{label}</span>
      <span className="font-[family-name:var(--font-display)] text-2xl font-semibold text-fg tabular-nums">{value}</span>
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

/** One measure per UTC day as bars: one series, the accent, a hover tip per
 *  bar; days with nothing are empty slots, so gaps read as gaps. */
function DailyBars({ rows, since, today, measure }: { rows: UsageReportRow[]; since: string | null; today: string; measure: Measure }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = useMemo(() => {
    const m = new Map<string, Sum>();
    for (const r of rows) m.set(r.day, add(m.get(r.day) ?? ZERO, r));
    const first = since ?? [...m.keys()].sort()[0];
    if (!first) return [];
    const out: { day: string; v: number }[] = [];
    const end = today || [...m.keys()].sort().pop() || first;
    for (let d = new Date(`${first}T00:00:00Z`); d.toISOString().slice(0, 10) <= end && out.length < 400; d = new Date(d.getTime() + 86_400_000)) {
      const k = d.toISOString().slice(0, 10);
      out.push({ day: k, v: m.get(k)?.[measure] ?? 0 });
    }
    return out;
  }, [rows, since, today, measure]);
  const fmt = MEASURES.find((m) => m.id === measure)!.fmt;
  if (!days.length || days.every((d) => d.v === 0)) return <p className="text-sm text-fg-3">Nothing to chart in this range yet.</p>;
  const max = Math.max(...days.map((d) => d.v));
  const W = 720;
  const H = 160;
  const slot = W / days.length;
  const bar = Math.max(2, Math.min(24, slot - 2));
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full" role="img" aria-label={`${MEASURES.find((m) => m.id === measure)!.label} per day`} onMouseLeave={() => setHover(null)}>
        <line x1={0} x2={W} y1={H} y2={H} className="stroke-line" strokeWidth={1} />
        {days.map((d, i) => {
          const h = max ? (d.v / max) * (H - 8) : 0;
          const x = i * slot + (slot - bar) / 2;
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)}>
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
              {h > 0 && <path d={roundedTop(x, H - h, bar, h, Math.min(4, bar / 2, h))} className={hover === i ? "fill-accent-hover" : "fill-accent"} />}
            </g>
          );
        })}
        <text x={0} y={H + 14} className="fill-fg-3 text-[11px]">{days[0].day}</text>
        <text x={W} y={H + 14} textAnchor="end" className="fill-fg-3 text-[11px]">{days[days.length - 1].day}</text>
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-0 rounded-md border border-line bg-panel px-2 py-1 text-xs text-fg shadow-md"
          style={{ left: `${Math.min(85, ((hover + 0.5) / days.length) * 100)}%` }}>
          <div className="text-fg-3">{days[hover].day}</div>
          <div className="tabular-nums">{fmt(days[hover].v)}</div>
        </div>
      )}
      <p className="text-xs text-fg-3">Tallest day: {fmt(max)}. Days are UTC.</p>
    </div>
  );
}

/** A bar anchored to the baseline with its top corners rounded. */
function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
