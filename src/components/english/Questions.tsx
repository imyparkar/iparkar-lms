"use client";
import { TFNG, type Question } from "@/lib/english/types";

type Props = { prefix: "L" | "R"; answers: Record<string, string>; set: (item: string, value: string) => void };

export function QuestionField({ q, prefix, answers, set, letters = 0 }: Props & { q: Question; letters?: number }) {
  const item = `${prefix}${q.n}`, value = answers[item] ?? "";
  if (q.type === "gap") {
    const [before, after] = q.q.split("______");
    return (
      <p className="flex gap-3 py-2 text-body leading-[2.4]">
        <span className="w-7 shrink-0 font-semibold tabular-nums">{q.n}</span>
        <span>
          {before}
          <input value={value} onChange={(e) => set(item, e.target.value)} maxLength={60} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
            aria-label={`Question ${q.n}: ${before.trim()} blank ${after.trim()}`}
            className="mx-1 w-44 rounded-small border border-stone bg-white px-2 py-1 text-body leading-normal focus:border-midnight" />
          {after}
        </span>
      </p>
    );
  }
  if (q.type === "match") {
    return (
      <div className="flex items-start gap-3 py-2.5">
        <span className="w-7 shrink-0 font-semibold tabular-nums">{q.n}</span>
        <label htmlFor={item} className="flex-1 text-body">{q.q}</label>
        <select id={item} value={value} onChange={(e) => set(item, e.target.value)} className="rounded-small border border-stone bg-white px-2 py-1.5 text-body">
          <option value="">Choose</option>
          {Array.from({ length: letters }, (_, i) => <option key={i} value={i}>{String.fromCharCode(65 + i)}</option>)}
        </select>
      </div>
    );
  }
  const options = q.type === "tfng" ? TFNG : q.options;
  return (
    <fieldset className="py-3">
      <legend className="flex gap-3 text-body font-medium"><span className="w-7 shrink-0 font-semibold tabular-nums">{q.n}</span><span>{q.q}</span></legend>
      <div className={`mt-2 pl-10 ${q.type === "tfng" ? "flex flex-wrap gap-2" : "grid gap-2"}`}>
        {options.map((o, i) => {
          const on = value === String(i);
          return (
            <label key={i} className={`flex cursor-pointer items-start gap-3 rounded-button border px-3 py-2.5 text-body transition-colors ${on ? "border-midnight bg-sky-tint" : "border-ink-20 bg-white hover:bg-paper"}`}>
              <input type="radio" name={item} checked={on} onChange={() => set(item, String(i))} className="mt-1 h-4 w-4 accent-midnight" />
              <span>{q.type === "mcq" && <span className="mr-2 font-semibold">{"abc"[i]}</span>}{o}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export const unanswered = (qs: Question[], prefix: "L" | "R", answers: Record<string, string>) => qs.filter((q) => !answers[`${prefix}${q.n}`]?.trim()).length;
export const unansweredNote = (n: number) => (n === 0 ? "You have answered every question." : `${n} question${n === 1 ? " has" : "s have"} no answer.`);
