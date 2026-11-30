import { useEffect, useState } from "react";
import { ApiError } from "../api";
import { getProgress } from "../progressApi";
import type { BeltId, HouseholdRow, ProgressDay, ProgressLanguage, ProgressReply } from "../types";
import { Flag } from "./Flag";
import { Badge, Card } from "./ui";

/* The adult Progress page (ld-j09.1; docs/DATA.md §Progress and belts):
 * the streak and totals, a belt per language from its words known, the
 * last 12 weeks, and the household. Every number is a count the server read
 * from the database: no points, nothing estimated. */

const fine = "text-sm sm:text-xs";
const heading = "font-[family-name:var(--font-display)] text-base font-semibold text-fg";
const errText = (e: unknown) => (e instanceof ApiError ? e.message : String((e as Error)?.message || e));
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** A belt's band colour. The same in both themes (a belt is the colour it
 *  is); the band sits on a strong outline so the white belt shows on the
 *  light page and the black one on the dark, and the belt's name is always
 *  written beside it, so the colour is never the only sign. */
const BELT_COLOUR: Record<BeltId, string> = {
  white: "#f7f6f0",
  yellow: "#f2c230",
  orange: "#ec8a2d",
  green: "#3a9b50",
  blue: "#2f6fd0",
  purple: "#7a4bc2",
  brown: "#7b4a2a",
  red: "#c8343a",
  black: "#18181c",
};

function BeltBand({ id, className = "" }: { id: BeltId; className?: string }) {
  return <span aria-hidden="true" className={`block h-2.5 rounded-full ring-1 ring-line-strong ${className}`} style={{ background: BELT_COLOUR[id] }} />;
}

/** "28 Nov": a learner day's date, read at noon so no time zone moves it. */
const shortDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

const languageName = (l: { target_language: string; target_variant: string }) => l.target_variant || l.target_language || "No language set";

export default function ProgressView() {
  const [data, setData] = useState<ProgressReply | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    getProgress(ctrl.signal).then(setData, (e) => {
      if (!ctrl.signal.aborted) setError(errText(e));
    });
    return () => ctrl.abort();
  }, []);

  return (
    <div className="flex flex-col gap-4" data-testid="progress">
      <div className="flex flex-col gap-1">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-fg">Progress</h2>
        <p className={`${fine} text-fg-3`}>Counted from your sessions, your practice and your phrase bank. A belt is the words you know in that language.</p>
      </div>
      {error && <p className="rounded-md bg-err-soft p-3 text-sm text-err">Progress couldn't be loaded: {error}</p>}
      {!data && !error && <p className="text-sm text-fg-3">Loading…</p>}
      {data && (
        <>
          <StreakCard data={data} />
          {data.languages.map((l) => (
            <LanguageCard key={l.id} l={l} />
          ))}
          <Strip days={data.days} activeAnswers={data.activeAnswers} />
          <Household rows={data.household} />
        </>
      )}
    </div>
  );
}

function Stat({ value, label, testId }: { value: string; label: string; testId?: string }) {
  return (
    <div className="flex flex-col" data-testid={testId}>
      <span className="font-[family-name:var(--font-display)] text-2xl font-semibold text-fg tabular-nums">{value}</span>
      <span className={`${fine} text-fg-3`}>{label}</span>
    </div>
  );
}

function StreakCard({ data }: { data: ProgressReply }) {
  const { streak, totals } = data;
  return (
    <Card className="flex flex-col gap-3" data-testid="progress-streak">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <Stat value={plural(streak.current, "day")} label="Current streak" testId="streak-current" />
        <Stat value={plural(streak.longest, "day")} label="Longest streak" testId="streak-longest" />
      </div>
      {streak.current === 0 && (
        <p className={`${fine} text-fg-2`} data-testid="streak-empty">
          {streak.longest === 0 ? "Finish a session to start your streak" : "Finish a session today to start a new streak"}, or answer {data.activeAnswers} practice cards.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 border-t border-line pt-3 sm:grid-cols-4" data-testid="progress-totals">
        <Stat value={totals.known.toLocaleString()} label="words known" />
        <Stat value={totals.sessions.toLocaleString()} label={totals.sessions === 1 ? "session" : "sessions"} />
        <Stat value={totals.minutes.toLocaleString()} label="minutes talking" />
        <Stat value={totals.answers.toLocaleString()} label="practice answers" />
      </div>
    </Card>
  );
}

function LanguageCard({ l }: { l: ProgressLanguage }) {
  const { belt, next } = l;
  // How far from this belt's start to the next's; full at black.
  const share = next ? (l.words.known - belt.min) / (next.min - belt.min) : 1;
  return (
    <Card className="flex flex-col gap-3" data-testid={`progress-language-${l.target_language}`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className={`flex items-center gap-1.5 ${heading}`}>
          <Flag locale={l.locale} />
          {languageName(l)}
        </h3>
        {l.level && <Badge>{l.level}</Badge>}
        <span className={`${fine} ml-auto text-fg-3`}>{l.lastActive ? `Last practised ${shortDate(l.lastActive)}` : "Not practised yet"}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-3">
          <BeltBand id={belt.id} className="w-24 shrink-0" />
          <span className="text-sm font-medium text-fg" data-testid="belt-name">
            {belt.name} belt
          </span>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-sm text-fg-2 tabular-nums" data-testid="words-known">
            {plural(l.words.known, "word")} known
          </span>
          <span className={`${fine} text-fg-3`} data-testid="belt-next">
            {next ? `${plural(l.toNext, "more word")} to ${next.name.toLowerCase()}` : "The highest belt"}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={next ? `Words known toward the ${next.name.toLowerCase()} belt` : "Black belt reached"}
          aria-valuemin={belt.min}
          aria-valuemax={next?.min ?? belt.min}
          aria-valuenow={next ? l.words.known : belt.min}
          className="h-2 overflow-hidden rounded-full bg-raised"
        >
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} />
        </div>
      </div>
      {l.words.all === 0 ? (
        <p className={`${fine} text-fg-2`}>Words from your sessions land in your phrase bank; once you know one well (Familiar in the bank), it counts here.</p>
      ) : (
        <p className={`${fine} text-fg-3 tabular-nums`}>
          {plural(l.words.learning, "word")} learning · {plural(l.words.all, "phrase")} in the bank
        </p>
      )}
      <div className="grid grid-cols-3 gap-3 border-t border-line pt-3">
        <Stat value={l.sessions.toLocaleString()} label={l.sessions === 1 ? "session" : "sessions"} />
        <Stat value={l.minutes.toLocaleString()} label="minutes" />
        <Stat value={l.answers.toLocaleString()} label="practice answers" />
      </div>
    </Card>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function dayLabel(d: ProgressDay, weekday: string) {
  const what = d.sessions + d.answers === 0 ? "nothing" : [d.sessions ? plural(d.sessions, "session") : "", d.answers ? plural(d.answers, "practice answer") : ""].filter(Boolean).join(", ");
  return `${weekday} ${d.date}: ${what}${d.level === 2 ? " (active)" : ""}`;
}

/** The last 12 weeks, a column a week, Monday at the top. An active day is
 *  filled, a day with something short of it only outlined, so the two read
 *  apart without their colour; each square names its day and counts. */
function Strip({ days, activeAnswers }: { days: ProgressDay[]; activeAnswers: number }) {
  const active = days.filter((d) => d.level === 2).length;
  return (
    <Card className="flex flex-col gap-3" data-testid="progress-strip">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className={heading}>The last 12 weeks</h3>
        <span className={`${fine} text-fg-3`}>{plural(active, "active day")}</span>
      </div>
      <div className="flex gap-2 overflow-x-auto">
        <div className={`grid grid-rows-7 gap-1 ${fine} text-fg-3`} aria-hidden="true">
          {WEEKDAYS.map((w, i) => (
            <span key={w} className="flex h-3.5 items-center leading-none sm:h-3">
              {i % 2 === 0 ? w : ""}
            </span>
          ))}
        </div>
        <ul className="grid grid-flow-col grid-rows-7 gap-1" aria-label="Days of the last 12 weeks">
          {days.map((d, i) => (
            <li
              key={d.date}
              title={dayLabel(d, WEEKDAYS[i % 7])}
              aria-label={dayLabel(d, WEEKDAYS[i % 7])}
              className={`size-3.5 rounded-[3px] sm:size-3 ${d.level === 2 ? "bg-accent" : d.level === 1 ? "bg-accent-soft ring-1 ring-accent ring-inset" : "bg-raised"}`}
            />
          ))}
        </ul>
      </div>
      <p className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${fine} text-fg-3`}>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-[3px] bg-accent" /> Active: a finished session or {activeAnswers}+ practice answers
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-[3px] bg-accent-soft ring-1 ring-accent ring-inset" /> Some practice
        </span>
      </p>
    </Card>
  );
}

function Household({ rows }: { rows: HouseholdRow[] }) {
  return (
    <Card className="flex flex-col gap-3" data-testid="progress-household">
      <h3 className={heading}>Household</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className={`${fine} text-fg-3`}>
            <tr className="border-b border-line">
              <th scope="col" className="py-1.5 pr-3 font-medium">Learner</th>
              <th scope="col" className="py-1.5 pr-3 font-medium">Languages</th>
              <th scope="col" className="py-1.5 font-medium text-right">Streak</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line align-top last:border-b-0" data-testid={`household-${r.name}`}>
                <td className="py-2 pr-3 whitespace-nowrap">
                  <span className="flex items-center gap-1.5 text-fg">
                    {r.name}
                    {r.mode === "kids" && <Badge tone="accent">Kids</Badge>}
                    {r.current && <Badge>You</Badge>}
                  </span>
                </td>
                <td className="py-2 pr-3">
                  {r.languages.length === 0 && <span className="text-fg-3">No languages yet</span>}
                  <ul className="flex flex-col gap-1">
                    {r.languages.map((l) => (
                      <li key={l.id} className="flex flex-wrap items-center gap-x-1.5">
                        <Flag locale={l.locale} />
                        <span className="text-fg-2">{languageName(l)}</span>
                        <span className={`${fine} text-fg-3 tabular-nums`}>
                          {l.known.toLocaleString()} known · {plural(l.sessions, "session")} · {plural(l.answers, "answer")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="py-2 text-right text-fg-2 tabular-nums whitespace-nowrap">{plural(r.streak, "day")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
