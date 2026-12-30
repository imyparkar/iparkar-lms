"use client";
import { countWords, type WritingContent, type WritingTask } from "@/lib/english/types";
import { Bar } from "./Bar";
import type { SectionProps } from "./Reading";
import { useAnswers, useCountdown, useStaySignedIn } from "./useAttempt";

/** Cuts text after its nth word, keeping the learner's own line breaks. */
export function limitWords(text: string, max: number) {
  if (countWords(text) <= max) return text;
  let n = 0;
  for (const m of text.matchAll(/\S+/g)) if (++n === max) return text.slice(0, m.index + m[0].length);
  return text;
}

function Task({ t, i, value, set }: { t: WritingTask; i: number; value: string; set: (item: string, value: string) => void }) {
  const words = countWords(value);
  const note = words < t.min ? `${t.min - words} more needed` : words >= t.max ? "word limit reached" : "within the limit";
  return (
    <section aria-labelledby={`${t.id}-h`} className="grid items-start gap-6 lg:grid-cols-[5fr_7fr]">
      <div className="card">
        <p className="text-caption text-graphite">Part {i + 1} · about {t.minutes} minutes</p>
        <h2 id={`${t.id}-h`} className="mt-1 text-body font-semibold">{t.prompt}</h2>
        <p className="mt-3 text-body">{t.instruction}</p>
        <p className="mt-3 text-body">{t.lead}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-body">{t.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
        <p className="mt-4 text-body-sm font-medium">Write between {t.min} and {t.max} words.</p>
      </div>
      <div>
        <textarea aria-labelledby={`${t.id}-h`} aria-describedby={`${t.id}-n`} value={value} rows={16} maxLength={5900}
          onChange={(e) => set(t.id, limitWords(e.target.value, t.max))}
          spellCheck={false} autoCorrect="off" autoCapitalize="off" autoComplete="off" data-gramm="false" data-gramm_editor="false" data-enable-grammarly="false"
          className="field-input min-h-[360px] leading-relaxed" />
        <p id={`${t.id}-n`} className="mt-2 text-body-sm tabular-nums text-graphite"><strong className="text-ink">{words}</strong> of {t.max} words, {note}</p>
      </div>
    </section>
  );
}

export function Writing({ state, content, finish, busy, timer }: SectionProps<WritingContent>) {
  const { answers, set, flush, save } = useAnswers(state);
  const end = async () => { await flush(); await finish(); };
  const left = useCountdown(state.sections.writing!.deadline_at, state.now, () => void end());
  useStaySignedIn(left !== null);
  const counts = content.tasks.map((t) => countWords(answers[t.id] ?? ""));
  return (
    <>
      <Bar title="Writing" part="Two parts" left={left} save={save} onFinish={() => void end()} busy={busy} timer={timer} finishNote={`You have written ${counts[0]} words for Part 1 and ${counts[1]} words for Part 2.`} />
      <main className="mx-auto max-w-page space-y-10 px-4 py-6 sm:px-8">
        {content.tasks.map((t, i) => <Task key={t.id} t={t} i={i} value={answers[t.id] ?? ""} set={set} />)}
      </main>
    </>
  );
}
