"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getBrowserClient } from "@/lib/supabase/client";
import { classify, type DashboardIndicators, type DomainRow } from "@/lib/analytics/dashboard";
import type { CourseAnalytics, DomainHistory } from "@/lib/types";
import { fmtDate, fmtPct } from "@/lib/format";
import { BandPill } from "./Primitives";
import { BAND_FILL, NEUTRAL_FILL } from "./tokens";

type HistoryState = { status: "idle" | "loading" | "error" } | { status: "ok"; points: DomainHistory["points"] };

function fill(c: ReturnType<typeof classify>) {
  return c === "insufficient" || c === "no-data" ? NEUTRAL_FILL : BAND_FILL[c];
}

/** Interactive horizontal bars: one per blueprint domain of ONE course; select a bar for details. */
export function DomainPerformanceChart({ courseId, courseCode, domains, tasks, missed, ind }: {
  courseId: string; courseCode: string; domains: DomainRow[]; tasks: CourseAnalytics["tasks"];
  missed: CourseAnalytics["missed_topics"]; ind: DashboardIndicators;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [hist, setHist] = useState<Record<string, HistoryState>>({});
  const sel = domains.find((d) => d.domain_id === selected) ?? null;

  useEffect(() => {
    if (!selected || hist[selected]) return;
    setHist((h) => ({ ...h, [selected]: { status: "loading" } }));
    getBrowserClient().rpc("get_domain_history", { p_course: courseId, p_domain: selected })
      .then(({ data, error }: { data: DomainHistory | { ok: false } | null; error: unknown }) => {
        setHist((h) => ({ ...h, [selected]: !error && data?.ok ? { status: "ok", points: (data as DomainHistory).points } : { status: "error" } }));
      });
  }, [selected, courseId, hist]);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <ul className="space-y-1" aria-label={`${courseCode} domains`}>
        {domains.map((d) => {
          const c = classify(d.pct, d.total, ind);
          const on = d.domain_id === selected;
          return (
            <li key={d.domain_id}>
              <button type="button" aria-expanded={on} aria-controls="domain-detail" onClick={() => setSelected(on ? null : d.domain_id)}
                      className={`w-full rounded-button px-3 py-2.5 text-left transition-colors ${on ? "bg-sky-tint/70 ring-1 ring-action/30" : "hover:bg-paper"}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="min-w-0 text-body-sm font-medium">
                    <span className="text-slate">{d.code}</span> · {d.name}
                    <span className="ml-2 whitespace-nowrap text-caption font-normal text-slate">{Number(d.weight)}% of exam</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-body-sm font-semibold tabular-nums">{d.pct == null ? "—" : fmtPct(d.pct, 1)}</span>
                    <BandPill c={c} />
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-pill bg-paper" aria-hidden="true">
                  <div className="h-full rounded-pill transition-[width] duration-500" style={{ width: `${d.pct ?? 0}%`, background: fill(c) }} />
                </div>
                <p className="mt-1 text-caption font-normal text-slate">
                  {d.total ? `${d.correct} of ${d.total} correct` : "Not attempted yet"}
                </p>
              </button>
            </li>
          );
        })}
      </ul>

      <div id="domain-detail" aria-live="polite" className="lg:sticky lg:top-24 lg:self-start">
        {!sel ? (
          <div className="rounded-card border border-dashed border-ink-20 p-5 text-body-sm text-graphite">
            Select a domain to see correct and incorrect answers, your history in that domain and the topics you miss most.
          </div>
        ) : (
          <DomainDetail d={sel} courseCode={courseCode} ind={ind} state={hist[sel.domain_id] ?? { status: "loading" }}
                        tasks={tasks.filter((t) => t.domain_code === sel.code)} missed={missed.filter((m) => m.domain_code === sel.code)}
                        onClose={() => setSelected(null)} />
        )}
      </div>
    </div>
  );
}

function DomainDetail({ d, courseCode, ind, state, tasks, missed, onClose }: {
  d: DomainRow; courseCode: string; ind: DashboardIndicators; state: HistoryState;
  tasks: CourseAnalytics["tasks"]; missed: CourseAnalytics["missed_topics"]; onClose: () => void;
}) {
  const c = classify(d.pct, d.total, ind);
  const incorrect = d.total - d.correct;
  return (
    <div className="rounded-card border border-hairline bg-white p-5 shadow-nav">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-caption text-slate">{courseCode} · {d.code} · {Number(d.weight)}% of exam</p>
          <h4 className="mt-0.5 text-body font-semibold">{d.name}</h4>
        </div>
        <button type="button" onClick={onClose} className="btn-text px-2 py-1 text-caption">Close</button>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-button bg-paper p-2.5"><dt className="text-caption font-normal text-slate">Accuracy</dt><dd className="mt-0.5 text-body font-semibold tabular-nums">{fmtPct(d.pct, 1)}</dd></div>
        <div className="rounded-button bg-paper p-2.5"><dt className="text-caption font-normal text-slate">Correct</dt><dd className="mt-0.5 text-body font-semibold tabular-nums">{d.correct}</dd></div>
        <div className="rounded-button bg-paper p-2.5"><dt className="text-caption font-normal text-slate">Incorrect</dt><dd className="mt-0.5 text-body font-semibold tabular-nums">{incorrect}</dd></div>
      </dl>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-body-sm text-graphite">
        <BandPill c={c} />
        {c === "insufficient" ? `Answer at least ${ind.min_questions} questions for a reliable reading.` : `${d.total} questions answered across ${d.attempts} exam${d.attempts === 1 ? "" : "s"}.`}
      </p>
      {d.recent_pct != null && d.attempts > 1 && <p className="mt-1 text-body-sm text-graphite">Last three exams: <span className="font-semibold text-ink tabular-nums">{fmtPct(d.recent_pct, 1)}</span></p>}
      <p className="mt-1 text-caption font-normal text-slate">Unanswered questions count as incorrect.</p>

      <h5 className="mt-5 text-caption text-slate">History in this domain</h5>
      {state.status === "loading" && <div className="mt-2 h-16 animate-pulse rounded-button bg-paper motion-reduce:animate-none" aria-label="Loading history" />}
      {state.status === "error" && <p role="alert" className="mt-2 text-body-sm text-vermillion">History couldn’t be loaded. Try again shortly.</p>}
      {state.status === "ok" && (state.points.length === 0
        ? <p className="mt-2 text-body-sm text-graphite">No attempts in this domain on the current blueprint.</p>
        : <ol className="mt-2 flex h-24 items-end gap-1 border-b border-hairline" aria-label="Accuracy per exam, oldest first (percent)">
            {state.points.slice(-12).map((p) => {
              const b = classify(Number(p.pct), ind.min_questions, ind);
              return (
                <li key={p.attempt_id} className="group relative flex h-full flex-1 items-end" title={`${fmtDate(p.submitted_at)}: ${p.correct}/${p.total} (${fmtPct(p.pct, 1)})`}>
                  <span className="sr-only">{fmtDate(p.submitted_at)}: {p.correct} of {p.total} correct, {fmtPct(p.pct, 1)}</span>
                  <span aria-hidden="true" className="flex w-full flex-col items-center justify-end" style={{ height: "100%" }}>
                    <span className="mb-0.5 text-[10px] leading-none tabular-nums text-slate">{Math.round(Number(p.pct))}</span>
                    <span className="w-full rounded-t-[3px]" style={{ height: `${Math.max(Number(p.pct), 3) * 0.8}%`, background: fill(b) }} />
                  </span>
                </li>
              );
            })}
          </ol>)}

      {missed.length > 0 && (
        <>
          <h5 className="mt-5 text-caption text-slate">Topics you miss most</h5>
          <ul className="mt-1.5 space-y-1 text-body-sm">
            {missed.slice(0, 4).map((m) => <li key={m.label} className="flex justify-between gap-3"><span>{m.label}</span><span className="shrink-0 text-slate tabular-nums">{m.misses} missed</span></li>)}
          </ul>
        </>
      )}
      {tasks.length > 0 && (
        <details className="mt-4 text-body-sm">
          <summary className="cursor-pointer text-caption text-action">Task-level accuracy ({tasks.length})</summary>
          <ul className="mt-2 space-y-1">
            {tasks.map((t) => <li key={t.task_id} className="flex justify-between gap-3"><span>{t.code}</span><span className="tabular-nums text-slate">{t.correct}/{t.total} · {fmtPct(t.pct, 1)}</span></li>)}
          </ul>
        </details>
      )}
      <Link href={`/courses/${courseCode}`} className="btn-ghost mt-5 w-full">Practise {d.code}</Link>
    </div>
  );
}
