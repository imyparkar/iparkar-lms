import Link from "next/link";
import type { DashboardOverview } from "@/lib/types";
import { bandFor, fmtMinutes, type DashboardIndicators } from "@/lib/analytics/dashboard";
import { fmtDate, fmtPct, modeLabel } from "@/lib/format";
import { BandPill } from "./Primitives";

type Attempt = DashboardOverview["recent"][number];

function result(a: Attempt) {
  if (a.status === "in_progress") return a.awaiting_finalization ? { label: "Being scored", tone: "bg-paper text-graphite border border-hairline" } : { label: "In progress", tone: "bg-sky-tint text-[#004f96]" };
  if (a.status === "expired") return { label: "Completed · time ran out", tone: "bg-paper text-ink-90 border border-hairline" };
  return { label: "Completed", tone: "bg-paper text-ink-90 border border-hairline" };
}

function action(a: Attempt) {
  return a.status === "in_progress" ? { href: `/exam/${a.attempt_id}`, label: "Resume" } : { href: `/results/${a.attempt_id}`, label: "View results" };
}

function detail(a: Attempt) {
  return a.domain_name ?? a.subject_area ?? null;
}

export function RecentExaminationActivity({ attempts, ind }: { attempts: Attempt[]; ind: DashboardIndicators }) {
  return (
    <>
      {/* md and up: table */}
      <div className="hidden md:block">
        <table className="w-full">
          <caption className="sr-only">Recent examination attempts, most recent first</caption>
          <thead>
            <tr>
              <th scope="col" className="table-head">Examination</th>
              <th scope="col" className="table-head">Attempt date</th>
              <th scope="col" className="table-head text-right">Questions</th>
              <th scope="col" className="table-head text-right">Score</th>
              <th scope="col" className="table-head text-right">Duration</th>
              <th scope="col" className="table-head">Result</th>
              <th scope="col" className="table-head"><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {attempts.map((a) => {
              const r = result(a), act = action(a);
              return (
                <tr key={a.attempt_id} className="hover:bg-paper/60">
                  <td className="table-cell">
                    <span className="font-semibold">{a.course_code}</span> <span className="text-graphite">· {modeLabel(a.mode)}</span>
                    {detail(a) && <span className="block text-caption font-normal text-slate">{detail(a)}</span>}
                  </td>
                  <td className="table-cell whitespace-nowrap">{fmtDate(a.submitted_at ?? a.started_at)}</td>
                  <td className="table-cell text-right tabular-nums">{a.question_count}</td>
                  <td className="table-cell text-right">
                    {a.score_pct == null ? <span className="text-slate">—</span> : (
                      <span className="inline-flex items-center gap-2"><span className="font-semibold tabular-nums">{fmtPct(a.score_pct, 1)}</span><BandPill c={bandFor(Number(a.score_pct), ind)} className="hidden xl:inline-flex" /></span>
                    )}
                  </td>
                  <td className="table-cell whitespace-nowrap text-right tabular-nums">{fmtMinutes(a.time_used_seconds)}</td>
                  <td className="table-cell"><span className={`pill whitespace-nowrap ${r.tone}`}>{r.label}</span></td>
                  <td className="table-cell text-right"><Link href={act.href} className="link whitespace-nowrap">{act.label}<span className="sr-only">, {a.course_code} {fmtDate(a.submitted_at ?? a.started_at)}</span></Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* small screens: stacked cards, no horizontal scrolling */}
      <ul className="space-y-3 md:hidden [&>li:nth-child(n+6)]:hidden">
        {attempts.map((a) => {
          const r = result(a), act = action(a);
          return (
            <li key={a.attempt_id} className="rounded-button border border-hairline p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-body-sm"><span className="font-semibold">{a.course_code}</span> · {modeLabel(a.mode)}</p>
                  <p className="text-caption font-normal text-slate">{fmtDate(a.submitted_at ?? a.started_at)}{detail(a) ? ` · ${detail(a)}` : ""}</p>
                </div>
                <span className="text-[20px] font-semibold tabular-nums">{fmtPct(a.score_pct, 1)}</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-caption font-normal text-slate">
                <div><dt className="inline">Questions </dt><dd className="inline font-semibold text-ink">{a.question_count}</dd></div>
                <div><dt className="inline">Duration </dt><dd className="inline font-semibold text-ink">{fmtMinutes(a.time_used_seconds)}</dd></div>
              </dl>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className={`pill ${r.tone}`}>{r.label}</span>
                <Link href={act.href} className="btn-ghost py-2">{act.label}</Link>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
