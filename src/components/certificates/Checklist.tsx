import Link from "next/link";

/** Conditions from study_certificate_status (migration 20261202000200), checked on the server. */
export type CertConditions = {
  access: { eligible_access: boolean; active: boolean; source: string; pilot: boolean; certificate_eligible_flag: boolean; require_active: boolean };
  sections: { done: number; total: number };
  quizzes: { passed: number; total: number };
  written: { done: number; total: number; min_words: number } | null;
  completed: boolean;
};

type Row = { key: string; ok: boolean; label: string; detail: string };

function rows(c: CertConditions): Row[] {
  const a = c.access;
  const accessOk = a.eligible_access && (!a.require_active || a.active);
  const accessDetail = accessOk ? (a.source === "admin" ? "Access granted by iParkar Learning, certificate-eligible" : "Purchased access")
    : !a.eligible_access
      ? a.pilot ? "Pilot access doesn't include a certificate"
        : a.source === "admin" ? "Your access was granted by iParkar Learning and isn't marked as certificate-eligible"
        : "You're on free access (trial)"
      : "Your access has ended";
  const out: Row[] = [
    { key: "access", ok: accessOk, label: a.require_active ? "Purchased access that is still active" : "Purchased access", detail: accessDetail },
    { key: "sections", ok: c.sections.total > 0 && c.sections.done >= c.sections.total, label: `Every section marked as studied`,
      detail: `${c.sections.done} of ${c.sections.total}` },
  ];
  if (c.quizzes.total > 0) out.push({ key: "quizzes", ok: c.quizzes.passed >= c.quizzes.total, label: "Every chapter quiz passed (70% or more)",
    detail: `${c.quizzes.passed} of ${c.quizzes.total}` });
  if (c.written) out.push({ key: "written", ok: c.written.done >= c.written.total, label: `Every applied-case answer longer than ${c.written.min_words} words`,
    detail: `${c.written.done} of ${c.written.total}` });
  const contentDone = out.slice(1).every((r) => r.ok);
  if (contentDone && !c.completed) out.push({ key: "finish", ok: false, label: "Every chapter finished", detail: "Open the Finish chapter page of each chapter and select Finish chapter" });
  return out;
}

/** True when everything except access is done (the "buy to get your certificate" case). */
export function contentComplete(c: CertConditions) {
  return rows(c).filter((r) => r.key !== "access").every((r) => r.ok);
}

/**
 * The certificate conditions with live status (brief §9.1). Status is shown with an icon and words, never colour alone.
 */
export function CertificateChecklist({ conditions, course, issued }: { conditions: CertConditions; course: string; issued: boolean }) {
  const list = rows(conditions);
  const a = conditions.access;
  const done = contentComplete(conditions);
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-hairline rounded-card border border-hairline" aria-label="Certificate conditions">
        {list.map((r) => (
          <li key={r.key} className="flex items-start gap-3 px-4 py-3">
            <span aria-hidden="true" className={`mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-pill text-[13px] font-bold ${r.ok ? "bg-forest-green text-white" : "border border-hairline bg-paper text-graphite"}`}>{r.ok ? "✓" : "·"}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-body font-medium text-ink">{r.label} <span className="sr-only">{r.ok ? "(done)" : "(not yet)"}</span></span>
              <span className="block text-body-sm text-graphite">{r.detail}</span>
            </span>
            <span className={`shrink-0 text-body-sm font-semibold ${r.ok ? "text-forest-green" : "text-graphite"}`} aria-hidden="true">{r.ok ? "Done" : "Not yet"}</span>
          </li>
        ))}
      </ul>
      {!issued && done && !a.eligible_access && !a.pilot && (a.source === "trial" || a.source === "self") && (
        <div className="rounded-card bg-sky-tint p-4">
          <p className="text-body font-medium text-ink">You&apos;ve completed the course. Buy access to generate your certificate.</p>
          <p className="mt-1 text-body-sm text-graphite">Your progress, quiz results and case answers are kept and carry over when you buy.</p>
          <Link className="btn-primary mt-3" href={`/learn/${course}/buy`}>Buy access</Link>
        </div>
      )}
      {!issued && !a.eligible_access && a.source === "admin" && !a.pilot && (
        <p className="text-body-sm text-graphite">Certificates are issued for purchased access, or for access granted by iParkar Learning that is marked as certificate-eligible. Contact support@iparkar.com if you think yours should be.</p>
      )}
      {!issued && a.eligible_access && a.require_active && !a.active && (
        <div className="rounded-card bg-paper p-4">
          <p className="text-body text-ink">Your access has ended, so a new certificate can&apos;t be generated. Renew access to generate it; your progress is kept.</p>
          <Link className="btn-primary mt-3" href={`/learn/${course}/buy`}>Renew access</Link>
        </div>
      )}
    </div>
  );
}
