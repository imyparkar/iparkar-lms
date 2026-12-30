import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { importEnglishTest, setEnglishStatus } from "@/lib/english/actions";
import { SECTION_LABEL, type Grade, type Section } from "@/lib/english/types";
import { GradePill } from "@/components/english/GradePill";
import { Flash } from "@/components/ui/Flash";
import { Pill } from "@/components/ui/Pill";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "English tests" };
export const dynamic = "force-dynamic";

type Overview = {
  tests: { code: string; title: string; kind?: "exam" | "practice"; status: string; updated_at: string }[];
  attempts: { id: string; status: string; section?: Section | null; started_at: string; grade: Grade | null; total: number | null; test: string; learner: string }[];
};

export default async function AdminEnglish({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const { data } = await supabase.rpc("admin_english_overview");
  const { tests, attempts } = (data ?? { tests: [], attempts: [] }) as Overview;
  return (
    <div className="space-y-6">
      <Flash sp={sp} />
      <h1 className="text-[32px] font-semibold tracking-[-0.6px]">English tests</h1>
      <section className="card overflow-x-auto">
        <h2 className="text-heading-sm">Tests</h2>
        <p className="mt-1 text-body-sm text-graphite">Only administrators can start a draft. Once a test is published, every signed-in learner can take it. In 24 hours a learner can start three full tests, six speaking or writing modules, and 30 listening or reading modules.</p>
        <table className="mt-4 w-full min-w-[560px]">
          <thead><tr><th className="table-head">Test</th><th className="table-head">Type</th><th className="table-head">Status</th><th className="table-head">Updated</th><th className="table-head" /></tr></thead>
          <tbody>
            {tests.map((t) => (
              <tr key={t.code}>
                <td className="table-cell">{t.title}</td>
                <td className="table-cell">{t.kind === "practice" ? "Four separate modules" : "Full test"}</td>
                <td className="table-cell"><Pill tone={t.status === "published" ? "strong" : "neutral"}>{t.status}</Pill></td>
                <td className="table-cell">{fmtDateTime(t.updated_at)}</td>
                <td className="table-cell text-right">
                  <form action={setEnglishStatus}><input type="hidden" name="test" value={t.code} /><input type="hidden" name="status" value={t.status === "published" ? "draft" : "published"} /><button type="submit" className="btn-outline py-1.5">{t.status === "published" ? "Unpublish" : "Publish"}</button></form>
                </td>
              </tr>
            ))}
            {!tests.length && <tr><td colSpan={5} className="table-cell text-graphite">No tests loaded yet.</td></tr>}
          </tbody>
        </table>
        <form action={importEnglishTest} className="mt-6 flex flex-wrap items-end gap-3">
          <div><label htmlFor="f" className="field-label">Load or update a test file (.json)</label><input id="f" name="file" type="file" accept="application/json,.json" required className="text-body-sm" /></div>
          <button type="submit" className="btn-primary">Load test</button>
        </form>
      </section>
      <section className="card overflow-x-auto">
        <h2 className="text-heading-sm">Attempts</h2>
        <table className="mt-4 w-full min-w-[560px]">
          <thead><tr><th className="table-head">Learner</th><th className="table-head">Test</th><th className="table-head">Started</th><th className="table-head">Result</th><th className="table-head text-right">Marks</th><th className="table-head" /></tr></thead>
          <tbody>
            {attempts.map((a) => (
              <tr key={a.id}>
                <td className="table-cell">{a.learner}</td><td className="table-cell">{a.test}{a.section && `, ${SECTION_LABEL[a.section]}`}</td><td className="table-cell">{fmtDateTime(a.started_at)}</td>
                <td className="table-cell">{a.grade ? <GradePill grade={a.grade} /> : a.status === "marking" ? "Waiting to be marked" : "In progress"}</td>
                <td className="table-cell text-right tabular-nums">{a.total === null ? "—" : `${a.total} / ${a.section ? 30 : 120}`}</td>
                <td className="table-cell text-right">{a.status === "complete" && <Link className="link" href={`/english/result/${a.id}`}>Open</Link>}</td>
              </tr>
            ))}
            {!attempts.length && <tr><td colSpan={6} className="table-cell text-graphite">Nobody has taken a test yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
