"use client";
import { useState } from "react";
import type { AttemptState, Question, ReadingContent } from "@/lib/english/types";
import { Bar, type TimerSwitch } from "./Bar";
import { QuestionField, unanswered, unansweredNote } from "./Questions";
import { useAnswers, useCountdown, useStaySignedIn } from "./useAttempt";

export type SectionProps<C> = { state: AttemptState; content: C; finish: () => Promise<void>; busy: boolean; timer?: TimerSwitch };

/** Minimal formatting used by the leaflet: "## " headings and "- " lists. */
export function Passage({ text }: { text: string }) {
  return (
    <div className="space-y-4 text-body leading-relaxed">
      {text.split("\n\n").map((p, i) =>
        p.startsWith("## ") ? <h3 key={i} className="pt-2 text-[18px] font-semibold">{p.slice(3)}</h3>
          : p.startsWith("- ") ? <ul key={i} className="list-disc space-y-2 pl-5">{p.split("\n").map((l, j) => <li key={j}>{l.slice(2)}</li>)}</ul>
            : <p key={i}>{p}</p>)}
    </div>
  );
}

export function Reading({ state, content, finish, busy, timer }: SectionProps<ReadingContent>) {
  const { answers, set, flush, save } = useAnswers(state);
  const [part, setPart] = useState(() => Math.min(3, Math.max(1, Number(state.answers.R0) || 1)));
  const [text, setText] = useState(0);
  const end = async () => { await flush(); await finish(); };
  const left = useCountdown(state.sections.reading!.deadline_at, state.now, () => void end());
  useStaySignedIn(left !== null);

  const qs: Question[] = part === 1 ? content.part1.flatMap((t) => t.questions) : part === 2 ? content.part2.questions : content.part3.questions;
  const missing = unanswered(qs, "R", answers);
  const all = [...content.part1.flatMap((t) => t.questions), ...content.part2.questions, ...content.part3.questions];
  const go = (to: number) => { set("R0", String(to)); setPart(to); setText(0); window.scrollTo(0, 0); };
  const shared = { prefix: "R" as const, answers, set };
  const t = content.part1[text];
  const gapNote = <p className="mt-4 text-body-sm font-medium">Complete the sentences with ONE OR TWO WORDS from the text.</p>;

  return (
    <>
      <Bar title="Reading" part={`Part ${part} of 3 ${left === null ? "" : " · about 25 minutes for each part"}`} left={left} save={save} onFinish={() => void end()} busy={busy} timer={timer} finishNote={unansweredNote(unanswered(all, "R", answers))} />
      <main className="mx-auto max-w-page px-4 py-6 sm:px-8">
        <p className="mb-4 text-body-sm text-graphite">
          {part === 1 ? "Read the five short texts. There are two questions for each text." : part === 2 ? "Read the text and answer the ten questions." : "Read the article and answer the ten questions."}
        </p>
        {part === 1 && (
          <nav aria-label="Texts" className="mb-4 flex flex-wrap gap-2">
            {content.part1.map((x, i) => {
              const m = unanswered(x.questions, "R", answers);
              return <button key={i} type="button" aria-current={i === text ? "true" : undefined} onClick={() => { setText(i); window.scrollTo(0, 0); }}
                className={i === text ? "btn-dark" : "btn-outline"}>Text {i + 1}{m === 0 && <span aria-label="answered"> ✓</span>}</button>;
            })}
          </nav>
        )}
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <article key={`${part}-${text}`} tabIndex={0} aria-label="Text" className="card lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto">
            {part < 3 ? (
              <>
                <p className="text-caption text-graphite">{part === 1 ? t.kind : content.part2.kind}</p>
                <h2 className="mb-4 mt-1 text-heading-sm">{part === 1 ? t.title : content.part2.title}</h2>
                <Passage text={part === 1 ? t.text : content.part2.text} />
              </>
            ) : (
              <>
                <p className="text-caption text-graphite">{content.part3.kind}</p>
                <div className="mt-3 space-y-5 text-body leading-relaxed">
                  {content.part3.paras.map((p, i) => <div key={i}><h3 className="text-body-sm font-semibold">Paragraph {String.fromCharCode(65 + i)}</h3><p className="mt-1">{p}</p></div>)}
                </div>
              </>
            )}
          </article>
          <section aria-label="Questions" className="card">
            {part === 1 && <>
              {t.questions.map((q) => <QuestionField key={q.n} q={q} {...shared} />)}
              {text < 4 && <button type="button" className="btn-ghost mt-3" onClick={() => { setText(text + 1); window.scrollTo(0, 0); }}>Next text</button>}
            </>}
            {part === 2 && <>
              <p className="text-body-sm font-medium">Choose True, False or Not given.</p>
              {content.part2.questions.filter((q) => q.type === "tfng").map((q) => <QuestionField key={q.n} q={q} {...shared} />)}
              {gapNote}
              {content.part2.questions.filter((q) => q.type === "gap").map((q) => <QuestionField key={q.n} q={q} {...shared} />)}
            </>}
            {part === 3 && <>
              <p className="text-body-sm font-medium">Which paragraph mentions the following?</p>
              {content.part3.questions.filter((q) => q.type === "match").map((q) => <QuestionField key={q.n} q={q} letters={content.part3.paras.length} {...shared} />)}
              <p className="mt-4 text-body-sm font-medium">Choose the best answer.</p>
              {content.part3.questions.filter((q) => q.type === "mcq").map((q) => <QuestionField key={q.n} q={q} {...shared} />)}
            </>}
            <div className="mt-6 border-t border-hairline pt-4">
              <p className="text-body-sm text-graphite">{missing === 0 ? "You have answered every question in this part." : `${missing} question${missing === 1 ? "" : "s"} in this part still to answer.`}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {timer && part > 1 && <button type="button" className="btn-outline" onClick={() => go(part - 1)}>Back to Part {part - 1}</button>}
                {part < 3 && <button type="button" className="btn-primary" onClick={() => go(part + 1)}>Go to Part {part + 1}</button>}
              </div>
              {!timer && part < 3 && <p className="mt-2 text-caption text-graphite">You can’t return to Part {part} after you move on.</p>}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
