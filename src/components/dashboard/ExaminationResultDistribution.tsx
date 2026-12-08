"use client";
import { useState } from "react";
import { BAND_LABEL, BAND_ORDER, type Band, type DashboardIndicators } from "@/lib/analytics/dashboard";
import { BAND_FILL } from "./tokens";

const R = 70, STROKE = 22, C = 2 * Math.PI * R;

function range(b: Band, ind: DashboardIndicators) {
  return b === "strong" ? `${ind.strong}–100%` : b === "good" ? `${ind.good}–${ind.strong - 1}%` : b === "developing" ? `${ind.developing}–${ind.good - 1}%` : `below ${ind.developing}%`;
}

/** Completed attempts of one course by study band (there is no pass mark for practice exams). */
export function ExaminationResultDistribution({ total, counts, ind }: { total: number; counts: Record<Band, number>; ind: DashboardIndicators }) {
  const [hover, setHover] = useState<Band | null>(null);
  if (total === 0) return <p className="text-body-sm text-graphite">No completed attempts yet. Your results will be grouped here once you finish an exam.</p>;
  let offset = 0;
  const segs = BAND_ORDER.filter((b) => counts[b] > 0).map((b) => {
    const len = (counts[b] / total) * C;
    const s = { b, len, offset };
    offset += len;
    return s;
  });
  const focus = hover ?? null;
  const pct = (n: number) => Math.round((n / total) * 100);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col">
      <svg viewBox="0 0 180 180" className="h-40 w-40 shrink-0" role="img"
           aria-label={`${total} completed attempts: ${BAND_ORDER.map((b) => `${BAND_LABEL[b]} ${counts[b]}`).join(", ")}`}>
        <g transform="rotate(-90 90 90)">
          <circle cx="90" cy="90" r={R} fill="none" stroke="#f6f5f4" strokeWidth={STROKE} />
          {segs.map((s) => (
            <circle key={s.b} cx="90" cy="90" r={R} fill="none" stroke={BAND_FILL[s.b]} strokeWidth={focus === s.b ? STROKE + 4 : STROKE}
                    strokeDasharray={`${Math.max(s.len - (segs.length > 1 ? 2 : 0), 0.5)} ${C}`} strokeDashoffset={-s.offset}
                    opacity={focus && focus !== s.b ? 0.35 : 1} className="transition-all duration-200"
                    onMouseEnter={() => setHover(s.b)} onMouseLeave={() => setHover(null)} />
          ))}
        </g>
        <text x="90" y="86" textAnchor="middle" fontSize="28" fontWeight="600" fill="#000">{focus ? counts[focus] : total}</text>
        <text x="90" y="106" textAnchor="middle" fontSize="11" fill="#615d59">{focus ? BAND_LABEL[focus] : total === 1 ? "attempt" : "attempts"}</text>
      </svg>
      <ul className="w-full space-y-1.5">
        {BAND_ORDER.map((b) => (
          <li key={b}>
            <button type="button" onMouseEnter={() => setHover(b)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(b)} onBlur={() => setHover(null)}
                    disabled={counts[b] === 0} aria-label={`${BAND_LABEL[b]}, ${range(b, ind)}: ${counts[b]} attempts, ${pct(counts[b])} percent`}
                    className="flex w-full items-center gap-2.5 rounded-small px-1.5 py-1 text-left text-body-sm hover:bg-paper disabled:opacity-60 disabled:hover:bg-transparent">
              <span className="h-2.5 w-2.5 shrink-0 rounded-pill" style={{ background: BAND_FILL[b] }} aria-hidden="true" />
              <span className="min-w-0 flex-1">{BAND_LABEL[b]} <span className="text-caption font-normal text-slate">{range(b, ind)}</span></span>
              <span className="font-semibold tabular-nums">{counts[b]}</span>
              <span className="w-10 text-right text-caption font-normal tabular-nums text-slate">{pct(counts[b])}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
