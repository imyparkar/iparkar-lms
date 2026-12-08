import { bandFor, BAND_LABEL, type DashboardIndicators } from "@/lib/analytics/dashboard";
import { fmtPct } from "@/lib/format";
import { BAND_FILL } from "./tokens";

/** Average vs the study target on a 0–100 scale. A study indicator, never a prediction. */
export function AverageScoreIndicator({ average, best, completed, ind, courseCode }: {
  average: number | null; best: number | null; completed: number; ind: DashboardIndicators; courseCode: string;
}) {
  if (average == null || completed === 0) return <p className="text-body-sm text-graphite">Your average appears after your first completed {courseCode} exam.</p>;
  const band = bandFor(average, ind);
  const gap = Math.round((average - ind.strong) * 10) / 10;
  return (
    <div>
      <div className="flex items-baseline gap-3">
        <span className="text-[36px] font-semibold leading-none tracking-[-1px] tabular-nums">{fmtPct(average, 1)}</span>
        <span className="text-body-sm font-medium" style={{ color: band === "needs" ? "#b3220f" : band === "developing" ? "#8a5a00" : "#1f6b3a" }}>{BAND_LABEL[band]}</span>
      </div>
      <div className="relative mt-4 h-2 rounded-pill bg-paper" aria-hidden="true">
        <div className="absolute inset-y-0 left-0 rounded-pill" style={{ width: `${Math.min(average, 100)}%`, background: BAND_FILL[band] }} />
        <div className="absolute -top-1.5 h-5 w-0.5 bg-midnight" style={{ left: `${ind.strong}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-caption font-normal text-slate"><span>0%</span><span>Marker: {ind.strong}% target</span><span>100%</span></div>
      <p className="mt-3 text-body-sm text-graphite">
        {gap >= 0 ? `${gap} points above` : `${Math.abs(gap)} points below`} the {ind.strong}% study target across {completed} exam{completed === 1 ? "" : "s"}
        {best != null && <> · best {fmtPct(best, 1)}</>}.
      </p>
      <p className="mt-1 text-caption font-normal text-slate">A study indicator only. Practice averages do not predict certification results.</p>
    </div>
  );
}
