"use client";
import { useId, useMemo, useState } from "react";
import type { ExamMode } from "@/lib/types";
import { bandFor, BAND_LABEL, trendDirection, type DashboardIndicators, type TrendPoint } from "@/lib/analytics/dashboard";
import { fmtDate, fmtPct, modeLabel } from "@/lib/format";
import { ACTION_BLUE, BAND_FILL } from "./tokens";

const W = 640, H = 240, P = { l: 40, r: 16, t: 16, b: 34 };
const MODES: { key: "all" | ExamMode; label: string }[] = [
  { key: "all", label: "All" }, { key: "mixed", label: "Full mixed" }, { key: "domain", label: "Domain" }, { key: "subject", label: "Subject" },
];

/** Score per finalized attempt, oldest → newest, with the study-target reference line. */
export function ExaminationScoreTrend({ points, ind, courseCode }: { points: TrendPoint[]; ind: DashboardIndicators; courseCode: string }) {
  const [mode, setMode] = useState<"all" | ExamMode>("all");
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  const available = useMemo(() => new Set(points.map((p) => p.mode)), [points]);
  const data = useMemo(() => points.filter((p) => mode === "all" || p.mode === mode), [points, mode]);
  const dir = trendDirection(data.map((p) => Number(p.score_pct)));

  const x = (i: number) => data.length === 1 ? (P.l + W - P.r) / 2 : P.l + (i * (W - P.l - P.r)) / (data.length - 1);
  const y = (v: number) => P.t + ((100 - v) * (H - P.t - P.b)) / 100;
  const path = data.map((t, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(Number(t.score_pct)).toFixed(1)}`).join(" ");
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));
  const a = active != null ? data[active] : null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter by exam type" className="inline-flex rounded-button border border-hairline bg-white p-0.5">
          {MODES.filter((m) => m.key === "all" || available.has(m.key as ExamMode)).map((m) => (
            <button key={m.key} type="button" aria-pressed={mode === m.key} onClick={() => { setMode(m.key); setActive(null); }}
              className={`rounded-small px-2.5 py-1 text-caption transition-colors ${mode === m.key ? "bg-midnight text-white" : "text-ink-54 hover:text-ink"}`}>
              {m.label}
            </button>
          ))}
        </div>
        {dir !== "insufficient" && (
          <p className="text-body-sm text-graphite">
            Direction: <span className="font-semibold text-ink">{dir === "up" ? "Improving" : dir === "down" ? "Declining" : "Consistent"}</span>
          </p>
        )}
      </div>

      {data.length === 0 ? (
        <p className="mt-6 text-body-sm text-graphite">No completed {mode === "all" ? "" : modeLabel(mode).toLowerCase() + " "}attempts yet.</p>
      ) : (
        <div className="relative mt-3">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img"
               aria-label={`${courseCode} score trend over ${data.length} attempt${data.length === 1 ? "" : "s"}; latest ${fmtPct(data[data.length - 1].score_pct, 1)}. Data table follows.`}
               aria-describedby={tableId} onMouseLeave={() => setActive(null)}>
            {[0, 20, 40, 60, 80, 100].map((g) => (
              <g key={g}>
                <line x1={P.l} x2={W - P.r} y1={y(g)} y2={y(g)} stroke="rgba(0,0,0,0.06)" />
                <text x={P.l - 8} y={y(g) + 4} textAnchor="end" fontSize="11" fill="#696969">{g}%</text>
              </g>
            ))}
            <line x1={P.l} x2={W - P.r} y1={y(ind.strong)} y2={y(ind.strong)} stroke={BAND_FILL.strong} strokeWidth="1.5" strokeDasharray="5 4" />
            <text x={P.l + 6} y={y(ind.strong) - 6} fontSize="11" fill="#1f6b3a">Study target {ind.strong}%</text>
            {data.map((t, i) => i % labelEvery === 0 || i === data.length - 1 ? (
              <text key={t.attempt_id} x={x(i)} y={H - 10} textAnchor="middle" fontSize="11" fill="#696969">
                {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(t.submitted_at))}
              </text>
            ) : null)}
            {data.length > 1 && <path d={path} fill="none" stroke={ACTION_BLUE} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
            {a && <line x1={x(active!)} x2={x(active!)} y1={P.t} y2={H - P.b} stroke="rgba(0,0,0,0.15)" />}
            {data.map((t, i) => (
              <g key={t.attempt_id}>
                <rect x={x(i) - (W / Math.max(data.length, 2)) / 2} y={P.t} width={W / Math.max(data.length, 2)} height={H - P.t - P.b}
                      fill="transparent" onMouseEnter={() => setActive(i)} />
                <circle cx={x(i)} cy={y(Number(t.score_pct))} r={active === i ? 6 : 4.5} fill="#fff" stroke={ACTION_BLUE} strokeWidth="2.5"
                        tabIndex={0} role="button"
                        aria-label={`${fmtDate(t.submitted_at)}, ${modeLabel(t.mode)}, ${fmtPct(t.score_pct, 1)}`}
                        onFocus={() => setActive(i)} onBlur={() => setActive(null)} onMouseEnter={() => setActive(i)}
                        className="cursor-pointer outline-none focus-visible:stroke-midnight" />
              </g>
            ))}
          </svg>
          {a && (
            <div role="status" className="pointer-events-none absolute z-10 w-48 -translate-x-1/2 rounded-button border border-hairline bg-white p-3 text-caption font-normal shadow-mockup"
                 style={{ left: `${(x(active!) / W) * 100}%`, top: `${(y(Number(a.score_pct)) / H) * 100}%`, transform: `translate(-50%, ${Number(a.score_pct) > 60 ? "16px" : "calc(-100% - 16px)"})` }}>
              <p className="font-semibold text-ink">{courseCode} · {modeLabel(a.mode)}</p>
              <p className="mt-0.5 text-slate">{fmtDate(a.submitted_at)}</p>
              <p className="mt-1.5 flex items-center justify-between"><span>Score</span><span className="text-body-sm font-semibold tabular-nums text-ink">{fmtPct(a.score_pct, 1)}</span></p>
              <p className="text-slate">{BAND_LABEL[bandFor(Number(a.score_pct), ind)]}</p>
            </div>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-caption font-normal text-graphite">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-pill" style={{ background: ACTION_BLUE }} /> Score per attempt</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: BAND_FILL.strong }} /> Study target, not a pass mark</span>
      </div>

      <details className="mt-3 text-body-sm">
        <summary className="cursor-pointer text-caption text-action">Show data table</summary>
        <table id={tableId} className="mt-2 w-full">
          <caption className="sr-only">{courseCode} attempt scores, oldest first</caption>
          <thead><tr><th className="table-head">Date</th><th className="table-head">Exam type</th><th className="table-head text-right">Score</th></tr></thead>
          <tbody>{data.map((t) => (
            <tr key={t.attempt_id}><td className="table-cell">{fmtDate(t.submitted_at)}</td><td className="table-cell">{modeLabel(t.mode)}</td><td className="table-cell text-right tabular-nums">{fmtPct(t.score_pct, 1)}</td></tr>
          ))}</tbody>
        </table>
      </details>
    </div>
  );
}
