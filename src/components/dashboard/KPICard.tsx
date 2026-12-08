import type { LucideIcon } from "lucide-react";

/** One headline metric. `value` null means "no data", shown as a dash with the reason in `description`. */
export function KPICard({ icon: Icon, label, value, description, accent = "midnight" }: {
  icon: LucideIcon; label: string; value: string | null; description: React.ReactNode;
  accent?: "midnight" | "green" | "blue" | "amber";
}) {
  const tint = { midnight: "bg-[#e8e9f0] text-midnight", green: "bg-[#dff3e4] text-[#1f6b3a]", blue: "bg-sky-tint text-action", amber: "bg-[#fff1cc] text-[#8a5a00]" }[accent];
  return (
    <div className="card flex flex-col p-5">
      <div className="flex items-center justify-between gap-3">
        <dt className="text-body-sm font-medium text-graphite">{label}</dt>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-button ${tint}`} aria-hidden="true"><Icon className="h-4 w-4" /></span>
      </div>
      <dd className="mt-3 text-[30px] font-semibold leading-none tracking-[-0.8px] tabular-nums">{value ?? "—"}</dd>
      <dd className="mt-2 text-caption font-normal text-slate">{description}</dd>
    </div>
  );
}

export function KPIRow({ children }: { children: React.ReactNode }) {
  return <dl className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5 [&>*:last-child:nth-child(odd)]:col-span-2 md:[&>*:last-child:nth-child(odd)]:col-span-1">{children}</dl>;
}
