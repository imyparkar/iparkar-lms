import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { fmtDateTime } from "@/lib/format";
import { MERIT_MARK, PASS_MARK } from "@/lib/english/score";
import { SECTIONS, SECTION_LABEL, TFNG, allQuestions, audioUrl, RECORDING_DAYS, recordingsDeleted, type AnswerKey, type Correction, type KeyItem, type Marks, type ModuleResult, type Question, type Result, type Section, type TestContent, type Transcript } from "@/lib/english/types";
import { GradePill } from "@/components/english/GradePill";
import { Passage } from "@/components/english/Reading";

export const metadata = { title: "English test result" };
export const dynamic = "force-dynamic";

type Row = { value: string | null; audio: boolean; transcript: Transcript | null };
type Payload = {
  id: string; status: string; own: boolean; title: string; test: string; learner: string; completed_at: string; module?: Section | null; timed?: boolean;
  result: Result | ModuleResult; marks: Marks; content: Partial<TestContent>; answer_key: Partial<AnswerKey>; responses: Record<string, Row>;
};
const NEXT_STEP: Record<Section, string> = {
  speaking: "Read the comments below, then listen to your recordings again.",
  listening: "Check your answers below, then listen again while you read the scripts.",
  reading: "Check your answers below. Each one shows where the answer is in the text.",
  writing: "Read the comments below, then compare your answers with the model answers.",
};
const CRITERIA: Record<string, string> = {
  response: "Relevance, coherence and structure", relevance: "Relevance and appropriacy", grammar: "Grammar", vocabulary: "Vocabulary",
  pronunciation: "Clarity and pronunciation (estimate)", coherence: "Coherence and structure",
};

function Bar({ value, max }: { value: number; max: number }) {
  return <div className="h-2 overflow-hidden rounded-pill bg-ink-20" aria-hidden="true"><div className="h-full rounded-pill bg-midnight" style={{ width: `${(value / max) * 100}%` }} /></div>;
}

function Criteria({ criteria, comments, max }: { criteria: Record<string, number>; comments: Record<string, string>; max: number }) {
  return (
    <dl className="grid gap-5">
      {Object.keys(CRITERIA).filter((k) => k in criteria).map((k) => [k, criteria[k]] as const).map(([k, v]) => (
        <div key={k}>
          <dt className="flex items-baseline justify-between gap-3 text-body font-semibold"><span>{CRITERIA[k]}</span><span className="tabular-nums">{v} / {max}</span></dt>
          <dd className="mt-1.5"><Bar value={v} max={max} /><p className="mt-2 max-w-[720px] text-body-sm text-graphite">{comments[k]}</p></dd>
        </div>
      ))}
    </dl>
  );
}

function Advice({ strengths, improvements, corrections }: { strengths: string[]; improvements: string[]; corrections: Correction[] }) {
  return (
    <div className="mt-6 grid gap-6 sm:grid-cols-2">
      {strengths.length > 0 && <div><h4 className="text-body font-semibold">What went well</h4><ul className="mt-2 list-disc space-y-1.5 pl-5 text-body-sm">{strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>}
      {improvements.length > 0 && <div><h4 className="text-body font-semibold">What to work on</h4><ul className="mt-2 list-disc space-y-1.5 pl-5 text-body-sm">{improvements.map((s) => <li key={s}>{s}</li>)}</ul></div>}
      {corrections.length > 0 && (
        <div className="overflow-x-auto sm:col-span-2">
          <h4 className="text-body font-semibold">Corrections</h4>
          <table className="mt-2 w-full min-w-[560px]">
            <thead><tr><th className="table-head">You said or wrote</th><th className="table-head">Better</th><th className="table-head">Why</th></tr></thead>
            <tbody>{corrections.map((c, i) => <tr key={i}><td className="table-cell">{c.original}</td><td className="table-cell font-medium">{c.better}</td><td className="table-cell text-graphite">{c.why}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const show = (q: Question, v: string | number) =>
  q.type === "mcq" ? `${"abc"[Number(v)]}. ${q.options[Number(v)]}` : q.type === "tfng" ? TFNG[Number(v)] : q.type === "match" ? `Paragraph ${String.fromCharCode(65 + Number(v))}` : String(v);

function Review({ prefix, questions, answers, correct, responses }: { prefix: "L" | "R"; questions: Question[]; answers: KeyItem[]; correct: boolean[]; responses: Record<string, Row> }) {
  return (
    <ol className="divide-y divide-hairline">
      {questions.map((q, i) => {
        const given = responses[`${prefix}${q.n}`]?.value?.trim(), key = answers[i].answer;
        return (
          <li key={q.n} className="flex gap-3 py-4">
            <span className="w-7 shrink-0 text-body font-semibold tabular-nums">{q.n}</span>
            <div className="min-w-0 flex-1 text-body-sm">
              <p className="text-body">{q.q}</p>
              <p className="mt-1.5"><strong>{correct[i] ? "Correct" : given ? "Not correct" : "No answer"}</strong>{given && <>. You answered: {show(q, given)}</>}</p>
              {!correct[i] && <p className="mt-0.5">Answer: <strong>{Array.isArray(key) ? key[0] : show(q, key)}</strong></p>}
              <p className="mt-0.5 text-graphite">{answers[i].why}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const Fold = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <details className="mt-4 border-t border-hairline pt-4"><summary className="cursor-pointer text-body font-medium text-action">{label}</summary><div className="mt-4">{children}</div></details>
);

export default async function ResultPage({ params }: { params: Promise<{ attempt: string }> }) {
  const { attempt } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(attempt)) notFound();
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc("english_result", { p_attempt: attempt });
  if (!data) notFound();
  const d = data as Payload;
  if (d.status !== "complete") redirect(d.own ? `/english/${attempt}` : "/admin/english");
  const { result: r, marks: m, content: c, answer_key: k, responses, module } = d;
  const q = allQuestions(c);
  const parts = "components" in r ? r.components : null; // null for a practice module
  const failed = parts ? SECTIONS.filter((s) => parts[s].grade === "Fail") : [];
  const weakest = parts ? [...SECTIONS].sort((a, b) => parts[a].score - parts[b].score)[0] : SECTIONS[0];
  const gone = recordingsDeleted(d.completed_at);
  const answer = (item: string) => {
    const x = responses[item];
    return (
      <>
        {x?.audio && !gone && <audio controls preload="none" src={`/api/english/recording?attempt=${d.id}&item=${item}`} className="mt-2 h-10 w-full max-w-[420px]" aria-label="Your recorded answer" />}
        <p className="mt-2 text-body-sm">{x?.transcript?.text || <span className="text-graphite">No speech was recorded.</span>}</p>
      </>
    );
  };

  return (
    <div className="space-y-8">
      <nav aria-label="Breadcrumb" className="text-body-sm text-graphite no-print"><Link href={!d.own ? "/admin/english" : module ? "/english/practice" : "/english"} className="link">{!d.own ? "English tests" : module ? "Practice by skill" : "English practice test"}</Link> <span aria-hidden="true">/</span> Result</nav>

      <section className="on-dark rounded-card bg-midnight p-6 text-white sm:p-8">
        <p className="text-body-sm">{module ? `${d.title}: ${SECTION_LABEL[module]}, timer ${d.timed ? "on" : "off"}` : d.title}, {d.learner}, {fmtDateTime(d.completed_at)}</p>
        <h1 className="mt-2 text-[40px] font-semibold leading-tight tracking-[-1px]">{r.grade}</h1>
        <p className="mt-1 text-body">{r.total} out of {module ? 30 : 120} marks</p>
        <p className="mt-3 max-w-[680px] text-body">
          {module ? NEXT_STEP[module]
            : failed.length ? `You need a pass in all four sections. ${failed.map((s) => SECTION_LABEL[s]).join(" and ")} ${failed.length === 1 ? "was" : "were"} below the pass mark, so start there.`
            : `You passed all four sections. Your lowest was ${SECTION_LABEL[weakest].toLowerCase()}, so that is the best place to gain marks.`}
        </p>
        {module && d.own && (
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href={`/english/practice/${d.test}/${module}`} className="rounded-button bg-white px-4 py-2 text-body-sm font-medium text-midnight hover:bg-paper">Practise this module again</Link>
            <Link href="/english/practice" className="rounded-button border border-white px-4 py-2 text-body-sm font-medium hover:bg-white hover:text-midnight">Choose another module</Link>
          </div>
        )}
      </section>

      {parts && <section aria-label="Section results" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {SECTIONS.map((s) => (
          <a key={s} href={`#${s}`} className="card block transition-colors hover:border-ink-40">
            <p className="text-body font-semibold">{SECTION_LABEL[s]}</p>
            <p className="mt-1 text-[32px] font-semibold tabular-nums">{parts[s].score}<span className="text-body font-normal text-graphite"> / 30</span></p>
            <div className="mb-3 mt-2"><Bar value={parts[s].score} max={30} /></div>
            <GradePill grade={parts[s].grade} />
          </a>
        ))}
      </section>}
      <p className="max-w-[760px] text-body-sm text-graphite">In this practice {module ? "module" : "test"}, {PASS_MARK} marks out of 30 is a pass and {MERIT_MARK} is a pass with merit. PSI doesn’t publish its own pass marks, so these are our estimate. {(!module || module === "speaking" || module === "writing") && "Speaking and writing are marked by AI. "}The result can’t be used for a visa.</p>

      {m.speaking && c.speaking && <section id="speaking" className="card scroll-mt-24">
        <h2 className="text-heading-sm">Speaking: {m.speaking.score} / 30</h2>
        <div className="mt-5"><Criteria criteria={m.speaking.criteria} comments={m.speaking.comments} max={6} /></div>
        <Advice {...m.speaking} />
        <Fold label="Your recordings and transcripts">
          <p className="text-body-sm text-graphite">The transcripts are automatic and may contain mistakes that you didn’t make. {gone ? `The recordings were deleted after ${RECORDING_DAYS} days.` : `Recordings are deleted ${RECORDING_DAYS} days after you make them. Your marks and transcripts stay.`}</p>
          {c.speaking.part2.map((t, ti) => <div key={t.topic} className="mt-4"><h3 className="text-body font-semibold">Part 2: {t.topic}</h3>
            <ol className="divide-y divide-hairline">{t.questions.map((x, i) => <li key={x.audio} className="py-4"><p className="text-body">{ti * 5 + i + 1}. {x.q}</p>{answer(`S2.${ti * 5 + i + 1}`)}</li>)}</ol></div>)}
          <h3 className="mt-4 text-body font-semibold">Part 3: {c.speaking.part3.title}</h3>
          {[1, 2, 3, 4, 5].filter((i) => responses[`S3.${i}`] || i === 1).map((i) => <div key={i} className="py-2">{answer(`S3.${i}`)}</div>)}
        </Fold>
      </section>}

      {m.listening && k.listening && <section id="listening" className="card scroll-mt-24">
        <h2 className="text-heading-sm">Listening: {m.listening.score} / 30</h2>
        <Fold label="Check every answer"><Review prefix="L" questions={q.listening} answers={k.listening} correct={m.listening.correct} responses={responses} /></Fold>
        <Fold label="Listen again and read the scripts">
          {(k.scripts ?? []).map((s) => <div key={s.title} className="border-b border-hairline py-4"><h3 className="text-body font-semibold">{s.title}</h3>
            {s.audio.map((a) => <audio key={a} controls preload="none" src={audioUrl(d.test, a)} className="mt-2 h-10 w-full max-w-[420px]" aria-label={s.title} />)}
            <div className="mt-3 max-w-[760px] space-y-2 text-body-sm">{s.turns.map((t, i) => <p key={i} className="whitespace-pre-line">{s.turns.length > 1 && <strong>{t.who}: </strong>}{t.text}</p>)}</div></div>)}
        </Fold>
      </section>}

      {m.reading && k.reading && c.reading && <section id="reading" className="card scroll-mt-24">
        <h2 className="text-heading-sm">Reading: {m.reading.score} / 30</h2>
        <Fold label="Check every answer"><Review prefix="R" questions={q.reading} answers={k.reading} correct={m.reading.correct} responses={responses} /></Fold>
        <Fold label="Read the texts again">
          <div className="max-w-[760px] space-y-10">
            {[...c.reading.part1, c.reading.part2].map((t) => <article key={t.title}><h3 className="mb-3 text-body font-semibold">{t.title}</h3><Passage text={t.text} /></article>)}
            <article><h3 className="mb-3 text-body font-semibold">Part 3 article</h3><div className="space-y-4 text-body leading-relaxed">{c.reading.part3.paras.map((p, i) => <p key={i}><strong>{String.fromCharCode(65 + i)}</strong> {p}</p>)}</div></article>
          </div>
        </Fold>
      </section>}

      {m.writing && c.writing && <section id="writing" className="card scroll-mt-24">
        <h2 className="text-heading-sm">Writing: {m.writing.score} / 30</h2>
        {c.writing.tasks.map((t, i) => {
          const p = m.writing!.parts[t.id];
          return (
            <div key={t.id} className={i ? "mt-10 border-t border-hairline pt-8" : "mt-5"}>
              <h3 className="text-body font-semibold">Part {i + 1}: {t.prompt}</h3>
              <p className="mb-5 mt-1 text-body-sm text-graphite">You wrote {p.words} words. The task asks for {t.min} to {t.max}.</p>
              <Criteria criteria={p.criteria} comments={p.comments} max={5} />
              <Advice {...p} />
              <Fold label="Your answer"><p className="max-w-[720px] whitespace-pre-wrap text-body-sm">{responses[t.id]?.value || "Nothing was written."}</p></Fold>
              <Fold label="A model answer"><p className="max-w-[720px] whitespace-pre-wrap text-body-sm">{k.models?.[t.id]}</p></Fold>
            </div>
          );
        })}
      </section>}
    </div>
  );
}
