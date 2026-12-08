import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { BAND_LABEL, type Classification } from "@/lib/analytics/dashboard";
import { CLASS_PILL } from "./tokens";

export function BandPill({ c, className = "" }: { c: Classification; className?: string }) {
  return <span className={`pill whitespace-nowrap ${CLASS_PILL[c]} ${className}`}>{BAND_LABEL[c]}</span>;
}

/** Section card with a consistent heading block. */
export function Panel({ id, title, description, actions, children, className = "" }: {
  id: string; title: string; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section aria-labelledby={id} className={`card ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={id} className="text-[18px] font-semibold leading-snug tracking-[-0.2px]">{title}</h3>
          {description && <p className="mt-1 text-body-sm text-graphite">{description}</p>}
        </div>
        {actions}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function SectionHeading({ id, title, description, actions }: { id: string; title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id={id} className="text-heading-sm">{title}</h2>
        {description && <p className="mt-1 text-body-sm text-graphite">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: { href: string; label: string; external?: boolean } }) {
  return (
    <div className="rounded-card border border-dashed border-ink-20 bg-paper/60 p-6">
      <p className="text-body font-medium">{title}</p>
      {children && <p className="mt-1 text-body-sm text-graphite">{children}</p>}
      {action && (action.external
        ? <a href={action.href} className="btn-outline mt-4 inline-flex">{action.label}</a>
        : <Link href={action.href} className="btn-outline mt-4 inline-flex">{action.label}</Link>)}
    </div>
  );
}

/** A retrieval failure. Never rendered as zero values. */
export function SectionError({ what }: { what: string }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-card border border-[#f6c3bb] bg-[#fff5f3] p-5">
      <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-vermillion" />
      <div>
        <p className="text-body-sm font-semibold">We couldn’t load {what}.</p>
        <p className="mt-0.5 text-body-sm text-graphite">Your records are safe. Refresh the page to try again; if it keeps happening, contact support.</p>
      </div>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-button bg-ink-20/40 motion-reduce:animate-none ${className}`} />;
}
