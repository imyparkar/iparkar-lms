"use client";
import { useState } from "react";
import type { DashboardOverview } from "@/lib/types";
import { ACTION_BLUE, BAND_FILL } from "./tokens";

type Metric = "exams" | "questions" | "chapters";
const METRICS: { key: Metric; label: string; unit: string; color: string }[] = [
  { key: "questions", label: "Questions answered", unit: "questions", color: ACTION_BLUE },
  { key: "exams", label: "Exams completed", unit: "exams", color: "#02093a" },
  { key: "chapters", label: "Chapters completed", unit: "chapters", color: BAND_FILL.strong },
];
const wk = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** Weekly activity from recorded exam submissions and chapter completions (study time is not tracked per week). */
export function LearningActivityChart({ weekly }: { weekly: DashboardOverview["weekly"] }) {
  const [metric, setMetric] = useState<Metric>("questions");
  const [weeks, setWeeks] = useState<4 | 12>(12);
  const [active, setActive] = useState<number | null>(null);
  const m = METRICS.find((x) => x.key === metric)!;
  const data = weekly.slice(-weeks);
  const max = Math.max(1, ...data.map((w) => w[metric]));
  const total = data.reduce((s, w) => s + w[metric], 0);
  const a = active != null ? data[active] : null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Activity measure" className="inline-flex flex-wrap rounded-button border border-hairline bg-white p-0.5">
          {METRICS.map((x) => (
            <button key={x.key} type="button" aria-pressed={metric === x.key} onClick={() => setMetric(x.key)}
              className={`rounded-small px-2.5 py-1 text-caption transition-colors ${metric === x.key ? "bg-midnight text-white" : "text-ink-54 hover:text-ink"}`}>{x.label}</button>
          ))}
        </div>
        <div role="group" aria-label="Date range" className="inline-flex rounded-button border border-hairline bg-white p-0.5">
          {([4, 12] as const).map((n) => (
            <button key={n} type="button" aria-pressed={weeks === n} onClick={() => { setWeeks(n); setActive(null); }}
              className={`rounded-small px-2.5 py-1 text-caption transition-colors ${weeks === n ? "bg-midnight text-white" : "text-ink-54 hover:text-ink"}`}>{n} weeks</button>
          ))}
        </div>
      </div>
      <p className="mt-4 text-body-sm text-graphite" aria-live="polite">
        {a ? <>Week of {wk.format(new Date(a.week_start))}: <span className="font-semibold text-ink">{a[metric]} {m.unit}</span></>
           : <><span className="font-semibold text-ink">{total.toLocaleString("en-GB")} {m.unit}</span> in the last {weeks} weeks</>}
      </p>
      {total === 0 ? (
        <p className="mt-6 rounded-button bg-paper p-4 text-body-sm text-graphite">No {m.label.toLowerCase()} recorded in this period.</p>
      ) : (
        <ol className="mt-3 flex h-36 items-end gap-1.5 border-b border-hairline" aria-label={`${m.label} per week, oldest first`} onMouseLeave={() => setActive(null)}>
          {data.map((w, i) => (
            <li key={w.week_start} className="flex h-full flex-1 flex-col justify-end">
              <button type="button" onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                      aria-label={`Week of ${wk.format(new Date(w.week_start))}: ${w[metric]} ${m.unit}`}
                      className="group flex h-full w-full items-end rounded-t-[3px] focus-visible:outline-offset-0">
                <span className="w-full rounded-t-[3px] transition-[height,opacity] duration-300"
                      style={{ height: w[metric] ? `${Math.max((w[metric] / max) * 100, 4)}%` : "2px", background: w[metric] ? m.color : "#e7e5e4", opacity: active == null || active === i ? 1 : 0.45 }} />
              </button>
            </li>
          ))}
        </ol>
      )}
      {total > 0 && (
        <div className="mt-1.5 flex justify-between text-caption font-normal text-slate" aria-hidden="true">
          <span>{wk.format(new Date(data[0].week_start))}</span><span>This week</span>
        </div>
      )}
    </div>
  );
}
