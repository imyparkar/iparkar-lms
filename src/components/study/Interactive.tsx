"use client";
/**
 * Interactive lesson blocks shared by every study course (first used by CIH-SPS):
 *  - StepReveal: worked example with "Try it first" and one-step-at-a-time reveal.
 *  - TrapCards:  common exam traps as flip cards (trap on the front, correction on the back).
 * Both are plain buttons with aria-expanded / aria-pressed, so they work from the keyboard and with
 * screen readers; nothing moves when reduced motion is on.
 */
import { useId, useState } from "react";
import type { Block } from "@/lib/study/schema";
import { StudyText, TexBlock } from "./StudyText";

type WE = Extract<Block, { type: "worked_example" }>;
type Traps = Extract<Block, { type: "traps" }>;

function StepBody({ st, label }: { st: WE["steps"][number]; label: string }) {
  if (st.table) {
    return (
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${label} table`}>
        <table className="w-full min-w-[420px] border-collapse">
          <thead><tr>{st.table.columns.map((c, i) => <th key={i} scope="col" className="table-head">{c}</th>)}</tr></thead>
          <tbody>{st.table.rows.map((r, i) => <tr key={i}>{r.map((cell, j) => <td key={j} className="table-cell text-charcoal"><StudyText md={cell} /></td>)}</tr>)}</tbody>
        </table>
      </div>
    );
  }
  if (st.tex) return <TexBlock tex={st.tex} />;
  return <StudyText md={st.md} />;
}

export function StepReveal({ block, onCalculator }: { block: WE; onCalculator?: () => void }) {
  const total = block.steps.length + (block.answer ? 1 : 0);
  const [shown, setShown] = useState(0);
  const id = useId();
  const all = shown >= total;
  const stepsShown = Math.min(shown, block.steps.length);
  return (
    <section className="rounded-card border border-hairline bg-white" aria-labelledby={`${id}-t`}>
      <header className="border-b border-hairline px-5 py-4">
        <p className="text-caption text-slate">{block.label}{block.context ? ` · ${block.context}` : ""}</p>
        <h4 id={`${id}-t`} className="mt-1 font-serif text-[19px] font-semibold leading-snug text-ink">{block.title}</h4>
      </header>
      <dl className="divide-y divide-hairline">
        <div className="grid gap-1 px-5 py-3 sm:grid-cols-[150px_1fr] sm:gap-4">
          <dt className="text-body-sm font-semibold text-ink">{block.given_label ?? "Given"}</dt>
          <dd className="min-w-0 text-body text-charcoal"><StudyText md={block.given} /></dd>
        </div>
        {block.find && (
          <div className="grid gap-1 px-5 py-3 sm:grid-cols-[150px_1fr] sm:gap-4">
            <dt className="text-body-sm font-semibold text-ink">Find</dt>
            <dd className="min-w-0 text-body text-charcoal"><StudyText md={block.find} /></dd>
          </div>
        )}
        {block.steps.slice(0, stepsShown).map((st, i) => (
          <div key={i} className="grid gap-1 px-5 py-3 sm:grid-cols-[150px_1fr] sm:gap-4">
            <dt className="text-body-sm font-semibold text-ink">{st.label === "·" ? <span className="sr-only">Step {i + 1}</span> : <><span className="text-slate">{i + 1}.</span> <StudyText md={st.label} /></>}</dt>
            <dd className="min-w-0 text-body text-charcoal"><StepBody st={st} label={block.label} /></dd>
          </div>
        ))}
        {block.answer && all && (
          <div className="grid gap-1 rounded-b-card bg-forest-green px-5 py-3 text-white sm:grid-cols-[150px_1fr] sm:gap-4">
            <dt className="text-body-sm font-semibold">Answer</dt>
            <dd className="text-body"><StudyText md={block.answer} /></dd>
          </div>
        )}
      </dl>
      {/* Outside the <dl>: a definition list may hold only dt/dd groups (axe definition-list). */}
      {shown === 0 && (
        <div className="border-t border-hairline px-5 py-4">
          <p className="text-body-sm text-graphite"><strong className="font-semibold text-ink">Try it first.</strong> Work it out on paper{onCalculator ? " or with the calculator" : ""}, then reveal the working one step at a time.</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-hairline px-5 py-3" aria-live="polite">
        {!all && <button type="button" className="btn-primary min-h-[44px]" onClick={() => setShown((n) => n + 1)}>
          {shown === 0 ? "Show the first step" : stepsShown < block.steps.length ? "Show next step" : "Show the answer"}
        </button>}
        {!all && <button type="button" className="btn-text min-h-[44px]" onClick={() => setShown(total)}>Show all</button>}
        {all && <button type="button" className="btn-text min-h-[44px]" onClick={() => setShown(0)}>Hide the working</button>}
        {onCalculator && <button type="button" className="btn-outline min-h-[44px]" onClick={onCalculator}>Calculator</button>}
        <span className="ml-auto text-caption text-slate">{all ? "All steps shown" : `${stepsShown} of ${block.steps.length} steps shown`}</span>
      </div>
    </section>
  );
}

export function TrapCards({ block }: { block: Traps }) {
  const [flipped, setFlipped] = useState<Set<number>>(new Set());
  const toggle = (i: number) => setFlipped((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  return (
    <section aria-label={block.title}>
      <div className="flex items-center gap-2">
        <span className="inline-flex size-7 items-center justify-center rounded-pill bg-coral text-ink" aria-hidden="true"><CalloutIcon name="warning" /></span>
        <h4 className="font-serif text-heading-sm text-ink">{block.title}</h4>
      </div>
      <p className="mt-1 text-body-sm text-graphite">Select a card to see the correction.</p>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {block.items.map((it, i) => {
          const on = flipped.has(i);
          return (
            <li key={i}>
              <button type="button" aria-pressed={on} onClick={() => toggle(i)}
                className={`flex min-h-[112px] w-full flex-col items-start rounded-card border p-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight ${on ? "border-transparent bg-forest-green text-white" : "border-hairline bg-coral-tint text-ink"}`}>
                <span className="text-caption font-semibold uppercase tracking-wide">{on ? "Correction" : "Trap"}</span>
                <span className="mt-1 text-body"><StudyText md={on ? (it.correction || it.trap) : it.trap} /></span>
                <span className="mt-auto pt-2 text-caption opacity-80">{on ? "Select to see the trap" : "Select to see the correction"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Outline icons (Tabler set, as in the iParkar study documents). Decorative: every callout also has a text label. */
const ICONS: Record<string, string> = {
  key: '<path d="M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0z" /><path d="M15 9h.01" />',
  target: '<path d="M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" /><path d="M12 7a5 5 0 1 0 5 5" /><path d="M13 3.055a9 9 0 1 0 7.941 7.945" /><path d="M15 6v3h3l3 -3h-3v-3z" /><path d="M15 9l-3 3" />',
  warning: '<path d="M12 9v4" /><path d="M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z" /><path d="M12 16h.01" />',
  bookmark: '<path d="M18 7v14l-6 -4l-6 4v-14a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4z" />',
  helmet: '<path d="M12 4a9 9 0 0 1 5.656 16h-11.312a9 9 0 0 1 5.656 -16z" /><path d="M20 9h-8.8a1 1 0 0 0 -.968 1.246c.507 2 1.596 3.418 3.268 4.254c2 1 4.333 1.5 7 1.5" />',
  scales: '<path d="M7 20l10 0" /><path d="M6 6l6 -1l6 1" /><path d="M12 3l0 17" /><path d="M9 12l-3 -6l-3 6a3 3 0 0 0 6 0" /><path d="M21 12l-3 -6l-3 6a3 3 0 0 0 6 0" />',
  info: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /><path d="M12 9h.01" /><path d="M11 12h1v4h1" />',
  formula: '<path d="M3 19a2 2 0 0 0 2 2c2 0 2 -4 3 -9s1 -9 3 -9a2 2 0 0 1 2 2" /><path d="M5 12h6" /><path d="M15 12l6 6" /><path d="M15 18l6 -6" />',
};
export function CalloutIcon({ name }: { name: keyof typeof ICONS | string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"
         strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ICONS[name] ?? ICONS.info }} />
  );
}
