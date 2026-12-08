import Link from "next/link";
import type { CourseProgress } from "@/lib/analytics/dashboard";
import { STATUS_LABEL } from "@/lib/study/types";
import { fmtDate } from "@/lib/format";
import { EmptyState, Panel } from "./Primitives";
import { ACTION_BLUE, BAND_FILL, NEUTRAL_FILL } from "./tokens";

const STATUS_STYLE = {
  completed: { pill: "bg-[#dff3e4] text-[#14532d]", bar: BAND_FILL.strong },
  in_progress: { pill: "bg-sky-tint text-[#004f96]", bar: ACTION_BLUE },
  not_started: { pill: "bg-paper text-graphite border border-hairline", bar: NEUTRAL_FILL },
} as const;

export function CourseProgressCard({ c }: { c: CourseProgress }) {
  const s = STATUS_STYLE[c.status];
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto] md:items-center md:gap-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-small bg-midnight px-2 py-0.5 text-caption font-semibold text-white">{c.code}</span>
          <span className={`pill ${s.pill}`}>{STATUS_LABEL[c.status]}</span>
          {!c.hasAccess && c.status !== "completed" && <span className="pill bg-[#fde3df] text-[#8a1a0b]">Access ended</span>}
        </div>
        <p className="mt-1.5 truncate text-body-sm font-medium" title={c.title}>{c.title}</p>
      </div>
      <div>
        <div className="flex items-baseline justify-between text-caption font-normal text-slate">
          <span>{c.done} of {c.total} chapters</span>
          <span className="font-semibold text-ink tabular-nums">{c.pct}%</span>
        </div>
        <div role="progressbar" aria-label={`${c.code} course completion`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={c.pct}
             aria-valuetext={`${c.done} of ${c.total} chapters, ${c.pct} percent, ${STATUS_LABEL[c.status]}`}
             className="mt-1.5 h-2 overflow-hidden rounded-pill bg-paper">
          <div className="h-full rounded-pill transition-[width] duration-500" style={{ width: `${c.pct}%`, background: s.bar }} />
        </div>
        {c.lastActivity && <p className="mt-1 text-caption font-normal text-slate">Last studied {fmtDate(c.lastActivity)}</p>}
      </div>
      <div className="flex gap-1 md:justify-end">
        {c.hasAccess && c.status !== "completed"
          ? <Link href={c.continueHref} className="btn-ghost">{c.status === "not_started" ? "Start" : "Continue"}<span className="sr-only"> {c.code}</span></Link>
          : !c.hasAccess && c.status !== "completed" ? <Link href="/learn" className="btn-outline">Renew<span className="sr-only"> {c.code}</span></Link> : null}
        <Link href={c.overviewHref} className="btn-text">Overview<span className="sr-only"> of {c.code}</span></Link>
      </div>
    </li>
  );
}

export function LearningProgressSection({ courses }: { courses: CourseProgress[] }) {
  return (
    <Panel id="progress-h" title="Learning progress" description="Required chapters completed in each self-paced study course. Course completion is tracked separately from exam scores.">
      {courses.length === 0
        ? <EmptyState title="You haven’t started a study course yet." action={{ href: "/learn", label: "Browse study courses" }}>
            Study courses take you chapter by chapter through each examination blueprint.
          </EmptyState>
        : <ul className="divide-y divide-hairline">{courses.map((c) => <CourseProgressCard key={c.code} c={c} />)}</ul>}
    </Panel>
  );
}
