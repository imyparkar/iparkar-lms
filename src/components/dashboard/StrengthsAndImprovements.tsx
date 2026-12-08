import Link from "next/link";
import { CircleCheck, CircleAlert } from "lucide-react";
import type { DashboardIndicators, DomainInsight } from "@/lib/analytics/dashboard";
import { fmtPct } from "@/lib/format";
import { BandPill } from "./Primitives";

function Row({ d, courseCode }: { d: DomainInsight; courseCode: string }) {
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-body-sm font-medium"><span className="text-slate">{d.code}</span> · {d.name}</p>
        <span className="shrink-0 text-body-sm font-semibold tabular-nums">{fmtPct(d.pct, 1)}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption font-normal text-slate">
        <BandPill c={d.classification} />
        <span>{d.total} questions</span>
        <span aria-hidden="true">·</span>
        <Link href={`/courses/${courseCode}`} className="link">{d.note}</Link>
      </div>
    </li>
  );
}

export function StrengthsAndImprovements({ strengths, gaps, insufficient, ind, courseCode }: {
  strengths: DomainInsight[]; gaps: DomainInsight[]; insufficient: DomainInsight[]; ind: DashboardIndicators; courseCode: string;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section aria-labelledby="strengths-h" className="card">
        <h3 id="strengths-h" className="flex items-center gap-2 text-[18px] font-semibold"><CircleCheck aria-hidden="true" className="h-5 w-5 text-[#2f8f4e]" /> Strengths</h3>
        <p className="mt-1 text-body-sm text-graphite">Domains at {ind.strong}% or above that have stayed strong in recent exams.</p>
        {strengths.length
          ? <ul className="mt-4 divide-y divide-hairline">{strengths.slice(0, 4).map((d) => <Row key={d.code} d={d} courseCode={courseCode} />)}</ul>
          : <p className="mt-4 text-body-sm text-graphite">No domain is consistently strong yet. Keep practising; strengths appear here once a domain reaches {ind.strong}% over at least {ind.min_questions} questions.</p>}
      </section>
      <section aria-labelledby="gaps-h" className="card">
        <h3 id="gaps-h" className="flex items-center gap-2 text-[18px] font-semibold"><CircleAlert aria-hidden="true" className="h-5 w-5 text-saffron" /> Areas for improvement</h3>
        <p className="mt-1 text-body-sm text-graphite">Domains below {ind.good}%, or whose recent results have dropped. Weakest first.</p>
        {gaps.length
          ? <ul className="mt-4 divide-y divide-hairline">{gaps.slice(0, 4).map((d) => <Row key={d.code} d={d} courseCode={courseCode} />)}</ul>
          : <p className="mt-4 text-body-sm text-graphite">No domain with enough answers is below {ind.good}%.</p>}
      </section>
      {insufficient.length > 0 && (
        <p className="text-caption font-normal text-slate md:col-span-2">
          Not enough data yet for {insufficient.map((d) => `${d.code} (${d.total})`).join(", ")}. A domain is classified only after {ind.min_questions} answered questions.
        </p>
      )}
    </div>
  );
}
