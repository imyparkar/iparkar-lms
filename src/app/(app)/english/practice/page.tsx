import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import type { PracticeSet } from "@/lib/english/practice";
import { SECTIONS, SECTION_LABEL } from "@/lib/english/types";
import { MODULE_SUMMARY, SECTION_INFO } from "@/components/english/info";

export const metadata = { title: "English practice by skill" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  daily_limit: "You have reached today’s limit: six speaking or writing modules, or 30 listening or reading modules, in 24 hours. Review your results, then come back.",
  start: "The module couldn’t be started. Please try again.",
};

export default async function PracticeHome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc("english_my_practice");
  const sets = (Array.isArray(data) ? data : []) as PracticeSet[];

  return (
    <div className="space-y-8">
      <header className="max-w-[720px]">
        <nav aria-label="Breadcrumb" className="text-body-sm text-graphite"><Link href="/english" className="link">English practice tests</Link> <span aria-hidden="true">/</span> By skill</nav>
        <h1 className="mt-2 text-[40px] font-semibold leading-tight tracking-[-1px]">Practise one skill at a time</h1>
        <p className="mt-3 text-body text-graphite">Every module stands alone. Choose a skill, turn the timer on or off, and get your result and feedback as soon as you finish.</p>
      </header>
      {sp.error && <p role="alert" className="max-w-[720px] rounded-card bg-coral-tint p-4 text-body">{ERRORS[sp.error] ?? ERRORS.start}</p>}
      {sets.length === 0 && <p className="card max-w-[720px] text-body text-graphite">There are no practice modules open at the moment.</p>}

      {sets.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-2">
          {SECTIONS.map((s) => (
            <section key={s} aria-labelledby={`m-${s}`} className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 id={`m-${s}`} className="text-heading-sm">{SECTION_LABEL[s]}</h2>
                <p className="text-body-sm text-graphite">{SECTION_INFO[s].time}</p>
              </div>
              <p className="mt-1 text-body-sm text-graphite">{MODULE_SUMMARY[s]}</p>
              <ul className="mt-4 divide-y divide-hairline border-t border-hairline">
                {sets.map((t, i) => {
                  const tries = t.attempts.filter((a) => a.section === s), open = tries.find((a) => a.status !== "complete");
                  const best = tries.reduce<number | null>((b, a) => (a.total !== null && (b === null || a.total > b) ? a.total : b), null);
                  const name = `${SECTION_LABEL[s]} ${i + 1}`;
                  return (
                    <li key={t.code} className="flex min-h-[56px] items-center justify-between gap-3 py-2">
                      <div>
                        <p className="text-body font-medium">{name}{t.status !== "published" && <span className="ml-2 text-caption font-normal text-graphite">{t.status}</span>}</p>
                        {(open || best !== null) && <p className="text-caption tabular-nums text-graphite">{open ? (open.status === "marking" ? "Waiting to be marked" : "In progress") : `Best result ${best} / 30`}</p>}
                      </div>
                      {open ? <Link href={`/english/${open.id}`} className="btn-primary py-1.5" aria-label={`Continue ${name}`}>{open.status === "marking" ? "Get my result" : "Continue"}</Link>
                        : <Link href={`/english/practice/${t.code}/${s}`} className="btn-outline py-1.5" aria-label={`Open ${name}`}>{best === null ? "Open" : "Open again"}</Link>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      <p className="max-w-[720px] text-body-sm text-graphite">Speaking and writing are marked by AI using the B2 marking criteria, so treat those marks as a guide. This is independent practice material. It is not produced or endorsed by PSI.</p>
    </div>
  );
}
