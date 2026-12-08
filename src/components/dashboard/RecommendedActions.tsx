import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Action } from "@/lib/analytics/dashboard";

export function RecommendedActions({ actions }: { actions: Action[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {actions.map((a, i) => (
        <li key={a.id} className="flex flex-col rounded-card border border-hairline bg-white p-5">
          <span className="text-caption text-slate">Step {i + 1}</span>
          <p className="mt-1 text-body font-semibold leading-snug">{a.title}</p>
          <p className="mt-1 flex-1 text-body-sm text-graphite">{a.detail}</p>
          <Link href={a.href} className="btn-ghost mt-4 self-start">
            {a.cta} <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
