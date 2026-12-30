import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { startEnglishTest } from "@/lib/english/actions";
import { fmtDateTime } from "@/lib/format";
import { RECORDING_DAYS, SECTIONS, SECTION_LABEL, type Grade } from "@/lib/english/types";
import { SECTION_INFO } from "@/components/english/info";
import { GradePill } from "@/components/english/GradePill";

export const metadata = { title: "English practice test" };
export const dynamic = "force-dynamic";

type Attempt = { id: string; status: "in_progress" | "marking" | "complete"; started_at: string; completed_at: string | null; grade: Grade | null; total: number | null };
type Test = { code: string; title: string; level: string; status: string; attempts: Attempt[] };
const ERRORS: Record<string, string> = {
  daily_limit: "You can start three tests in 24 hours. Use the time to review your last result, then come back.",
  start: "The test couldn’t be started. Please try again.",
};

export default async function EnglishHome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const [{ data }, { data: practice }] = await Promise.all([supabase.rpc("english_my_tests"), supabase.rpc("english_my_practice")]);
  const tests = (Array.isArray(data) ? data : []) as Test[];

  return (
    <div className="space-y-8">
      <header className="max-w-[720px]">
        <h1 className="text-[40px] font-semibold leading-tight tracking-[-1px]">B2 English practice tests</h1>
        <p className="mt-3 text-body text-graphite">Each test has four timed sections in the format of the Skills for English B2 test. Your answers are marked at the end, with feedback on what to work on.</p>
      </header>
      {sp.error && <p role="alert" className="max-w-[720px] rounded-card bg-coral-tint p-4 text-body">{ERRORS[sp.error] ?? ERRORS.start}</p>}

      {Array.isArray(practice) && practice.length > 0 && (
        <section aria-labelledby="skill-h" className="card flex flex-wrap items-center justify-between gap-4 bg-sky-tint">
          <div className="max-w-[640px]">
            <h2 id="skill-h" className="text-heading-sm">Practise one skill at a time</h2>
            <p className="mt-1 text-body-sm text-graphite">Speaking, listening, reading and writing as separate modules, with the timer on or off and a result after each one.</p>
          </div>
          <Link href="/english/practice" className="btn-primary">Choose a module</Link>
        </section>
      )}

      {tests.length === 0 && <p className="card max-w-[720px] text-body text-graphite">There is no English test open at the moment.</p>}
      {tests.map((t) => {
        const open = t.attempts.find((a) => a.status !== "complete");
        return (
          <section key={t.code} aria-labelledby={`t-${t.code}`} className="card">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 id={`t-${t.code}`} className="text-heading-sm">{t.title}</h2>
                <p className="mt-1 text-body-sm text-graphite">About 3 hours 10 minutes. You can take a break between sections.{t.status !== "published" && ` (${t.status}: only administrators can start it)`}</p>
              </div>
              {open ? <Link href={`/english/${open.id}`} className="btn-primary">{open.status === "marking" ? "Get my result" : "Continue the test"}</Link>
                : t.status !== "retired" && <form action={startEnglishTest}><input type="hidden" name="test" value={t.code} /><button className="btn-primary" type="submit">{t.attempts.length ? "Take the test again" : "Start the test"}</button></form>}
            </div>
            {t.attempts.length > 0 && (
              <div className="mt-8 overflow-x-auto">
                <h3 className="text-body font-semibold">Your attempts</h3>
                <table className="mt-2 w-full min-w-[480px]">
                  <thead><tr><th className="table-head">Started</th><th className="table-head">Result</th><th className="table-head text-right">Marks</th><th className="table-head" /></tr></thead>
                  <tbody>{t.attempts.map((a) => (
                    <tr key={a.id}>
                      <td className="table-cell">{fmtDateTime(a.started_at)}</td>
                      <td className="table-cell">{a.grade ? <GradePill grade={a.grade} /> : a.status === "marking" ? "Waiting to be marked" : "In progress"}</td>
                      <td className="table-cell text-right tabular-nums">{a.total === null ? "—" : `${a.total} / 120`}</td>
                      <td className="table-cell text-right">{a.status === "complete" && <Link className="link" href={`/english/result/${a.id}`}>See result</Link>}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}

      {tests.length > 0 && (
        <section aria-labelledby="format-h">
          <h2 id="format-h" className="text-heading-sm">What’s in each test</h2>
          <dl className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {SECTIONS.map((s) => (
              <div key={s} className="border-t border-hairline pt-3">
                <dt className="flex justify-between gap-3 text-body font-semibold"><span>{SECTION_LABEL[s]}</span><span className="text-body-sm font-normal text-graphite">{SECTION_INFO[s].time}</span></dt>
                <dd className="mt-1 text-body-sm text-graphite">{SECTION_INFO[s].summary}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section className="max-w-[720px] space-y-3 text-body-sm text-graphite">
        <h2 className="text-body font-semibold text-ink">Good to know</h2>
        <p>Speaking and writing are marked by AI using the B2 marking criteria, so treat those marks as a guide. A trained examiner may decide differently, and the pronunciation mark is only an estimate.</p>
        <p>Your speaking answers are recorded and stored privately, so you and the site administrator can listen to them again. Recordings are deleted after {RECORDING_DAYS} days. Your marks and transcripts stay.</p>
        <p>This is independent practice material. It is not produced or endorsed by PSI, and the result can’t be used for a visa.</p>
      </section>
    </div>
  );
}
