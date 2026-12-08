import Link from "next/link";

export type PrimaryAction = { href: string; label: string } | null;

/** Compact welcome: greeting, what the learner is enrolled in, one primary action. */
export function DashboardHeader({ greeting, name, programmes, action }: {
  greeting: string; name: string; programmes: string[]; action: PrimaryAction;
}) {
  return (
    <section aria-labelledby="welcome-h" className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <p className="text-body-sm font-medium text-graphite">{greeting}</p>
        <h1 id="welcome-h" className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.8px] sm:text-[34px]">{name}</h1>
        <p className="mt-2 text-body text-graphite">
          {programmes.length
            ? <>Your learning at a glance{programmes.length ? <> · <span className="text-ink-90">{programmes.join(" · ")}</span></> : null}</>
            : "Welcome to iParkar Learning. Start a study course or a practice-exam package to see your progress here."}
        </p>
      </div>
      {action && <Link href={action.href} className="btn-primary shrink-0 self-start text-body md:self-auto">{action.label}</Link>}
    </section>
  );
}
