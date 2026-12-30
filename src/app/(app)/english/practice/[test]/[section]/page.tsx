import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { startEnglishModule } from "@/lib/english/actions";
import { fmtDateTime } from "@/lib/format";
import type { PracticeSet } from "@/lib/english/practice";
import { RECORDING_DAYS, SECTIONS, SECTION_LABEL, type Section } from "@/lib/english/types";
import { GradePill } from "@/components/english/GradePill";
import { MODULE_LINES, MODULE_SUMMARY, TIMER_INFO } from "@/components/english/info";

export const metadata = { title: "English practice module" };
export const dynamic = "force-dynamic";

export default async function ModulePage({ params }: { params: Promise<{ test: string; section: string }> }) {
  const { test, section } = await params;
  if (!(SECTIONS as readonly string[]).includes(section)) notFound();
  const s = section as Section;
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc("english_my_practice");
  const sets = (Array.isArray(data) ? data : []) as PracticeSet[];
  const i = sets.findIndex((t) => t.code === test);
  if (i < 0) notFound();
  const tries = sets[i].attempts.filter((a) => a.section === s), open = tries.find((a) => a.status !== "complete");
  const name = `${SECTION_LABEL[s]} ${i + 1}`;

  return (
    <div className="max-w-[820px] space-y-8">
      <header>
        <nav aria-label="Breadcrumb" className="text-body-sm text-graphite"><Link href="/english/practice" className="link">Practice by skill</Link> <span aria-hidden="true">/</span> {name}</nav>
        <h1 className="mt-2 text-[40px] font-semibold leading-tight tracking-[-1px]">{name}</h1>
        <p className="mt-3 text-body text-graphite">{MODULE_SUMMARY[s]}</p>
      </header>

      <section className="card">
        {open ? (
          <>
            <h2 className="text-heading-sm">{open.status === "marking" ? "Your answers are ready to be marked" : "You have already started this module"}</h2>
            <p className="mt-1 text-body-sm text-graphite">Started {fmtDateTime(open.started_at)}. {open.status === "in_progress" && "Your answers are saved."}</p>
            <Link href={`/english/${open.id}`} className="btn-primary mt-5">{open.status === "marking" ? "Get my result" : "Continue"}</Link>
          </>
        ) : (
          <form action={startEnglishModule}>
            <input type="hidden" name="test" value={test} /><input type="hidden" name="section" value={s} />
            <ul className="list-disc space-y-1.5 pl-5 text-body">{MODULE_LINES[s].map((l) => <li key={l}>{l}</li>)}</ul>
            <fieldset className="mt-6">
              <legend className="text-body font-semibold">Timer</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {(["on", "off"] as const).map((v) => (
                  <label key={v} className="flex cursor-pointer items-start gap-3 rounded-button border border-ink-20 p-4 transition-colors hover:bg-paper has-[:checked]:border-midnight has-[:checked]:bg-sky-tint">
                    <input type="radio" name="timer" value={v} defaultChecked={v === "on"} className="mt-1 h-4 w-4 accent-midnight" />
                    <span><span className="block text-body font-medium">Timer {v}</span><span className="mt-0.5 block text-body-sm text-graphite">{TIMER_INFO[s][v]}</span></span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-body-sm text-graphite">You can change this at any time during the module.</p>
            </fieldset>
            {s === "speaking" && <p className="mt-4 text-body-sm text-graphite">Your answers are recorded and stored privately. Recordings are deleted after {RECORDING_DAYS} days.</p>}
            <button type="submit" className="btn-primary mt-6">Start {SECTION_LABEL[s].toLowerCase()}</button>
          </form>
        )}
      </section>

      {tries.some((a) => a.status === "complete") && (
        <section aria-labelledby="res-h" className="overflow-x-auto">
          <h2 id="res-h" className="text-heading-sm">Your results</h2>
          <table className="mt-2 w-full min-w-[480px]">
            <thead><tr><th className="table-head">Finished</th><th className="table-head">Timer</th><th className="table-head">Result</th><th className="table-head text-right">Marks</th><th className="table-head" /></tr></thead>
            <tbody>{tries.filter((a) => a.status === "complete").map((a) => (
              <tr key={a.id}>
                <td className="table-cell">{fmtDateTime(a.completed_at ?? a.started_at)}</td><td className="table-cell">{a.timed ? "On" : "Off"}</td>
                <td className="table-cell">{a.grade && <GradePill grade={a.grade} />}</td><td className="table-cell text-right tabular-nums">{a.total} / 30</td>
                <td className="table-cell text-right"><Link className="link" href={`/english/result/${a.id}`}>See result</Link></td>
              </tr>))}</tbody>
          </table>
        </section>
      )}
    </div>
  );
}
