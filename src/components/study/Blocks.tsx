import { isSafeSvg } from "@/lib/study/svg";
import type { Block } from "@/lib/study/schema";
import { StudyText, TexBlock } from "./StudyText";
import { ProtectedImage } from "./ProtectedImage";
import { CalloutIcon, StepReveal, TrapCards } from "./Interactive";

/**
 * Callout styles. The first five are the original ASP/CSP cards (unchanged). The last four, and the
 * icon + band treatment, follow the iParkar study documents (CIH guide): every callout carries an icon
 * and a text label, never colour alone. `band` = coloured header strip over a white body.
 */
const CALLOUT: Record<string, { card: string; label: string; icon?: string; band?: string; title?: string }> = {
  source_note: { card: "bg-sky-tint", label: "Source note" },
  editorial: { card: "bg-sky-tint", label: "Course note" },
  exam_tip: { card: "bg-marigold", label: "Exam tip" },
  common_error: { card: "bg-coral", label: "Watch out" },
  regional: { card: "bg-moss-green", label: "Regional example" },
  key_concept: { card: "on-dark bg-midnight text-white", label: "Key concept", icon: "key" },
  remember: { card: "bg-sky-tint border-l-4 border-action", label: "Remember", icon: "bookmark" },
  field: { card: "border border-hairline bg-white", band: "bg-forest-green text-white", label: "In the field", icon: "helmet" },
  regulation: { card: "bg-paper border-l-4 border-graphite", label: "Regulation", icon: "scales", title: "font-serif" },
};
/** CIH-style overrides for the two shared variants when a callout carries its own icon set (courses that opt in). */
const BANDED: Record<string, { band: string; label: string; icon: string }> = {
  exam_tip: { band: "bg-marigold text-ink", label: "Exam tip", icon: "target" },
  common_error: { band: "bg-coral text-ink", label: "Common mistake", icon: "warning" },
};

function Caption({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 text-body-sm font-medium text-ink">{children}</p>;
}

/**
 * Renders one lesson block. `renderActivity` places interactive activities
 * (client components) where the author put them.
 */
export function StudyBlock({ block, renderActivity, renderQuiz, chapterHref = (code) => `./${code}`, onCalculator }: {
  block: Block; renderActivity: (code: string) => React.ReactNode; renderQuiz?: () => React.ReactNode; chapterHref?: (code: string) => string;
  /** Opens the course calculator (desktop); offered on step-reveal worked examples. */
  onCalculator?: () => void;
}) {
  switch (block.type) {
    case "heading":
      return <h3 className="pt-4 text-heading-sm text-ink">{block.text}</h3>;
    case "text":
      return <p className="text-body text-charcoal"><StudyText md={block.md} /></p>;
    case "list": {
      const L = block.ordered ? "ol" : "ul";
      return (
        <L className={`space-y-2 pl-6 text-body text-charcoal ${block.ordered ? "list-decimal" : "list-disc"}`}>
          {block.items.map((it, i) => <li key={i}><StudyText md={it} /></li>)}
        </L>
      );
    }
    case "table":
      return (
        <figure className="my-2">
          <div className="overflow-x-auto rounded-card border border-hairline bg-white" tabIndex={0} role="region" aria-label={block.caption}>
            <table className="w-full min-w-[520px] border-collapse">
              <caption className="px-4 pt-4 text-left text-body-sm font-semibold text-ink">{block.caption}</caption>
              <thead>
                <tr>{block.columns.map((c) => <th key={c} scope="col" className="table-head">{c}</th>)}</tr>
              </thead>
              <tbody>
                {block.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((cell, j) => j === 0
                      ? <th key={j} scope="row" className="table-cell text-left font-medium text-ink"><StudyText md={cell} /></th>
                      : <td key={j} className="table-cell text-charcoal"><StudyText md={cell} /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {block.note && <figcaption className="mt-2 text-body-sm text-graphite"><StudyText md={block.note} /></figcaption>}
        </figure>
      );
    case "equation":
      return (
        <figure className="rounded-card border border-hairline bg-white p-5">
          <Caption>{block.label}</Caption>
          <TexBlock tex={block.tex} />
          <figcaption className="mt-3 space-y-1 text-body-sm text-graphite">
            {block.note && <p>{block.note}</p>}
            <details>
              <summary className="cursor-pointer text-ink-95">Equation in words</summary>
              <p className="mt-1">{block.alt}</p>
            </details>
          </figcaption>
        </figure>
      );
    case "steps":
      return (
        <figure>
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {block.items.map((s, i) => (
              <li key={i} className={`rounded-button border p-3 ${s.emphasis ? "border-transparent bg-marigold" : "border-hairline bg-white"}`}>
                <p className="text-caption text-ink">Step {i + 1}{s.emphasis ? " · key check" : ""}</p>
                <p className="mt-1 text-body-sm font-semibold text-ink">{s.label}</p>
                <p className="text-body-sm text-ink-95">{s.text}</p>
              </li>
            ))}
          </ol>
          <figcaption className="mt-2 text-body-sm text-graphite">{block.caption}</figcaption>
        </figure>
      );
    case "worked_example":
      if (block.reveal) return <StepReveal block={block} onCalculator={onCalculator} />;
      return (
        <section className="rounded-card border border-hairline bg-white" aria-label={`${block.label}: ${block.title}`}>
          <header className="border-b border-hairline px-5 py-4">
            <p className="text-caption text-slate">{block.label}{block.context ? ` · ${block.context}` : ""}</p>
            <h4 className="mt-1 text-[18px] font-semibold leading-snug text-ink">{block.title}</h4>
          </header>
          <dl className="divide-y divide-hairline">
            {[{ label: block.given_label ?? "Given", md: block.given }, ...(block.find ? [{ label: "Find", md: block.find }] : []), ...block.steps].map((st, i) => (
              <div key={i} className="grid gap-1 px-5 py-3 sm:grid-cols-[140px_1fr] sm:gap-4">
                <dt className="text-body-sm font-semibold text-ink">{st.label === "·" ? <span className="sr-only">Step</span> : <StudyText md={st.label} />}</dt>
                <dd className="min-w-0 text-body text-charcoal">
                  {"table" in st && st.table ? <MiniTable columns={st.table.columns} rows={st.table.rows} label={`${block.label} table`} />
                    : "tex" in st && st.tex ? <TexBlock tex={st.tex} /> : <StudyText md={st.md} />}
                </dd>
              </div>
            ))}
            {block.answer && (
              <div className="grid gap-1 rounded-b-card bg-sky-tint px-5 py-3 sm:grid-cols-[140px_1fr] sm:gap-4">
                <dt className="text-body-sm font-semibold text-ink">Answer</dt>
                <dd className="text-body text-ink"><StudyText md={block.answer} /></dd>
              </div>
            )}
          </dl>
        </section>
      );
    case "figure":
      return (
        <figure className="rounded-card border border-hairline bg-white p-5">
          {block.svg && isSafeSvg(block.svg) ? (
            <VectorFigure svg={block.svg} phone={block.svg_phone && isSafeSvg(block.svg_phone) ? block.svg_phone : null} />
          ) : block.image && <ProtectedImage image={block.image} alt={`${block.label}: ${block.caption}`} />}
          <figcaption className={block.image || block.svg ? "mt-3" : ""}>
            <span className="text-body-sm font-semibold text-ink">{block.label}</span>{" "}
            <span className="text-body-sm text-graphite"><StudyText md={block.caption} /></span>
            {block.credit && <span className="mt-1 block text-caption text-slate"><StudyText md={block.credit} /></span>}
          </figcaption>
          {block.image || block.svg ? (
            <details className="mt-3 rounded-button bg-paper p-4">
              <summary className="cursor-pointer text-body-sm font-medium text-ink">Figure in words</summary>
              <p className="mt-2 text-body text-charcoal"><StudyText md={block.description} /></p>
            </details>
          ) : (
            <div className="mt-3 rounded-button bg-paper p-4">
              <p className="text-caption text-slate">What the figure shows</p>
              <p className="mt-1 text-body text-charcoal"><StudyText md={block.description} /></p>
            </div>
          )}
        </figure>
      );
    case "scenario":
      return (
        <section className="on-dark rounded-card bg-midnight p-6 text-white" aria-label={block.title}>
          <p className="text-caption text-marigold">{block.title}</p>
          <p className="mt-3 text-body"><StudyText md={block.body} /></p>
          <p className="mt-4 font-serif text-lead"><StudyText md={block.decision} /></p>
        </section>
      );
    case "callout": {
      const c = CALLOUT[block.variant];
      const banded = block.variant === "field" || (block.ref !== undefined && BANDED[block.variant]);
      if (banded) {
        const b = block.variant === "field" ? { band: c.band!, label: c.label, icon: c.icon! } : BANDED[block.variant];
        const named = block.title && block.title.toLowerCase() !== b.label.toLowerCase();
        return (
          <aside className="overflow-hidden rounded-card border border-hairline bg-white" aria-label={named ? `${b.label}: ${block.title}` : b.label}>
            <p className={`flex items-center gap-2 px-5 py-2 text-body-sm font-semibold ${b.band}`}><CalloutIcon name={b.icon} />{b.label}{named && <span className="font-serif font-semibold">· {block.title}</span>}</p>
            <CalloutBody block={block} />
          </aside>
        );
      }
      if (c.icon) {
        const named = block.title && block.title.toLowerCase() !== c.label.toLowerCase();
        return (
          <aside className={`rounded-card p-5 ${c.card.includes("text-white") ? "" : "text-ink"} ${c.card}`} aria-label={named ? `${c.label}: ${block.title}` : c.label}>
            <p className="flex items-center gap-2 text-caption font-semibold uppercase tracking-wide"><CalloutIcon name={c.icon} />{c.label}</p>
            {named && <p className={`mt-1 text-[18px] font-semibold leading-snug ${c.title ?? "font-serif"}`}>{block.title}</p>}
            <CalloutBody block={block} pad={false} />
          </aside>
        );
      }
      return (
        <aside className={`rounded-card p-5 text-ink ${c.card}`} aria-label={block.title}>
          <p className="text-body-sm font-semibold">{block.title}</p>
          {block.md && <p className="mt-2 text-body"><StudyText md={block.md} /></p>}
          {block.items && <ul className="mt-2 list-disc space-y-1 pl-6 text-body">{block.items.map((it, i) => <li key={i}><StudyText md={it} /></li>)}</ul>}
          {block.md_after && <p className="mt-2 text-body"><StudyText md={block.md_after} /></p>}
        </aside>
      );
    }
    case "formula": {
      const pill = block.sheet === "on"
        ? <span className="pill bg-marigold font-medium text-ink">On BGC equation sheet (1 Aug 2024)</span>
        : block.sheet === "off"
          ? <span className="pill border border-coral bg-white font-medium text-ink">Not on the sheet — learn it</span>
          : <span className="pill border border-ink-90 bg-white font-medium text-ink">Partly on the BGC sheet</span>;
      return (
        <figure className="rounded-card border border-hairline bg-white p-5" aria-label={`${block.label}: ${block.title}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="flex items-center gap-2 text-body-sm font-semibold text-ink"><CalloutIcon name="formula" /><span>{block.label} · <span className="font-serif">{block.title}</span></span></p>
            {pill}
          </div>
          <div className="mt-3 space-y-1">{block.tex.map((t, i) => <TexBlock key={i} tex={t} />)}</div>
          {block.variables.length > 0 && (
            <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={`${block.label} variables`}>
              <table className="w-full min-w-[420px] border-collapse">
                <caption className="sr-only">Variables and units for {block.label}</caption>
                <thead><tr><th scope="col" className="table-head">Symbol</th><th scope="col" className="table-head">Meaning</th><th scope="col" className="table-head">Unit</th></tr></thead>
                <tbody>{block.variables.map((v, i) => (
                  <tr key={i}>
                    <th scope="row" className="table-cell text-left font-medium text-ink"><StudyText md={v.symbol} /></th>
                    <td className="table-cell text-charcoal"><StudyText md={v.meaning} /></td>
                    <td className="table-cell text-charcoal"><StudyText md={v.unit} /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <figcaption className="mt-3 space-y-1 text-body-sm text-graphite">
            <p>{block.status.includes("\\(") ? <StudyText md={block.status} /> : block.status}{block.source ? <> · <StudyText md={block.source} /></> : null}</p>
            {block.note && <p><StudyText md={block.note} /></p>}
            <details>
              <summary className="cursor-pointer text-ink-95">Formula in words</summary>
              <p className="mt-1">{block.alt}</p>
            </details>
          </figcaption>
        </figure>
      );
    }
    case "traps":
      return <TrapCards block={block} />;
    case "summary":
      return (
        <section className="rounded-card border border-hairline bg-white p-5" aria-label="Summary">
          <h4 className="text-heading-sm text-ink">Summary</h4>
          <ul className="mt-3 list-disc space-y-2 pl-6 text-body text-charcoal">{block.items.map((it, i) => <li key={i}><StudyText md={it} /></li>)}</ul>
        </section>
      );
    case "glossary":
      return (
        <section aria-label="Key terms">
          <h4 className="text-heading-sm text-ink">Key terms</h4>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            {block.terms.map((t) => (
              <div key={t.term} className="rounded-button border border-hairline bg-white p-3">
                <dt className="text-body-sm font-semibold text-ink">{t.term}</dt>
                <dd className="mt-1 text-body-sm text-charcoal"><StudyText md={t.definition} /></dd>
              </div>
            ))}
          </dl>
        </section>
      );
    case "related":
      return (
        <section aria-label="Related chapters">
          <h4 className="text-heading-sm text-ink">Related chapters</h4>
          <ul className="mt-3 flex flex-wrap gap-2">
            {block.chapters.map((c) => (
              <li key={c.code}><a className="inline-flex rounded-button border border-hairline bg-white px-3 py-2 text-body-sm text-ink hover:bg-sky-tint" href={chapterHref(c.code)}>
                <span className="font-semibold">{c.code}</span>&nbsp;{c.title}</a></li>
            ))}
          </ul>
        </section>
      );
    case "references":
      return (
        <section aria-label="Chapter sources">
          <h4 className="text-heading-sm text-ink">Chapter sources</h4>
          <ul className="mt-3 space-y-2 text-body-sm text-graphite [overflow-wrap:anywhere]">{block.items.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </section>
      );
    case "activity":
      return <>{renderActivity(block.code)}</>;
    case "quiz":
      return <>{renderQuiz?.() ?? null}</>;
  }
}

function CalloutBody({ block, pad = true }: { block: Extract<Block, { type: "callout" }>; pad?: boolean }) {
  return (
    <div className={pad ? "px-5 py-4 text-ink" : ""}>
      {block.md && <p className={`${pad ? "" : "mt-2 "}text-body`}><StudyText md={block.md} /></p>}
      {block.items && <ul className="mt-2 list-disc space-y-1 pl-6 text-body">{block.items.map((it, i) => <li key={i}><StudyText md={it} /></li>)}</ul>}
      {block.md_after && <p className="mt-2 text-body"><StudyText md={block.md_after} /></p>}
    </div>
  );
}

function MiniTable({ columns, rows, label }: { columns: string[]; rows: string[][]; label: string }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full min-w-[420px] border-collapse">
        <thead><tr>{columns.map((c, i) => <th key={i} scope="col" className="table-head">{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((cell, j) => <td key={j} className="table-cell text-charcoal"><StudyText md={cell} /></td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** Plain-language provenance line for a section. */
export function provenance(blocks: Block[]) {
  const pages = blocks.flatMap((b) => ("origin" in b && b.origin === "source" && b.pages ? b.pages : []));
  if (!pages.length) {
    const ref = blocks.map((b) => ("origin" in b && b.origin === "source" ? b.ref : undefined)).find(Boolean);
    return ref ? (/^\d+\.\d+$/.test(ref) ? `section ${ref}` : `chapter ${ref}`) : null;
  }
  const lo = Math.min(...pages), hi = Math.max(...pages);
  return lo === hi ? `p. ${lo}` : `pp. ${lo}–${hi}`;
}

/**
 * Redrawn figure. The markup has passed the allow-list (schema at import, isSafeSvg here) and arrives
 * through the access-checked chapter payload, like the lesson text. A phone layout replaces the wide one
 * below 640 px; wide-only figures keep a readable size and scroll sideways on small screens.
 * The SVG is role="img" with its own aria-label; "Figure in words" carries the full description.
 */
function VectorFigure({ svg, phone }: { svg: string; phone: string | null }) {
  return (
    <div onContextMenu={(e) => e.preventDefault()} className="select-none">
      {phone && <div className="sm:hidden" dangerouslySetInnerHTML={{ __html: phone }} />}
      <div className={phone ? "hidden sm:block" : "overflow-x-auto rounded-small focus-visible:outline-2 focus-visible:outline-midnight"}
           {...(phone ? {} : { tabIndex: 0, role: "region", "aria-label": "Figure (scrolls sideways on small screens)" })}>
        <div className={phone ? "" : "min-w-[600px]"} dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
      {!phone && <p className="mt-2 text-caption text-slate sm:hidden">Scroll sideways to see the whole figure.</p>}
    </div>
  );
}
