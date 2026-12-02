"use client";
/**
 * Chapter quiz (shared; first used by CIH-SPS). Everything that matters is decided on the server
 * (migration 20261202000100_study_quizzes.sql): the draw, the score, the pass mark and the best score.
 * The browser only shows the drawn items (no keys) and, after submission, the review the server returns.
 *
 * Flow: status → Start (or Resume the open attempt) → answer → Submit → result + review with links back
 * to the section for each item → Retake (new items and order).
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Missing } from "@/lib/study/types";
import { StudyText } from "./StudyText";

type Option = { id: string; text: string };
type Item = { id: string; prompt: string; options: Option[] };
type ReviewItem = Item & {
  choice: string | null; correct: string; is_correct: boolean; review_chapter: string | null;
  feedback: { explanation?: string; options?: Record<string, string> };
};
type Best = { attempts: number; best_percent: number | null; best_score: number | null; passed: boolean };
type Status = Best & {
  ok: true; items_per_attempt: number; pass_percent: number; open_attempt: string | null;
  last: null | { attempt: string; score: number; total: number; percent: number; passed: boolean; submitted_at: string };
};
type Result = Best & { ok: true; attempt: string; score: number; total: number; percent: number; passed: boolean; pass_percent: number; review: ReviewItem[]; missing?: Missing };
type Call = <T = unknown>(fn: string, args: Record<string, unknown>) => Promise<T>;

const LETTERS = "ABCDEFGHIJ";
const DRAFT = (attempt: string) => `iparkar-quiz-draft-${attempt}`; // unsent answers, this browser only

export function ChapterQuiz({ chapterId, call, onMissing, chapterHref, onCalculator, readOnly = false }: {
  chapterId: string; call: Call; onMissing: (m: Missing) => void; chapterHref: (code: string) => string;
  onCalculator?: () => void; readOnly?: boolean;
}) {
  const uid = useId();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<{ id: string; items: Item[] } | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const s = await call<Status | { ok: false; error: string }>("study_quiz_status", { p_chapter: chapterId });
      if (!s.ok) { setError(s.error); return; }
      setStatus(s);
    } catch { setError("network"); }
  }, [call, chapterId]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!attempt) return;
    try { sessionStorage.setItem(DRAFT(attempt.id), JSON.stringify(answers)); } catch { /* ignore */ }
  }, [answers, attempt]);

  const focusTop = () => requestAnimationFrame(() => topRef.current?.focus({ preventScroll: false }));

  async function start() {
    setBusy(true); setResult(null); setConfirm(false);
    try {
      const r = await call<{ ok: boolean; error?: string; attempt: string; items: Item[] }>("study_quiz_start", { p_chapter: chapterId });
      if (!r.ok) { setError(r.error ?? "error"); return; }
      let saved: Record<string, string> = {};
      try { saved = JSON.parse(sessionStorage.getItem(DRAFT(r.attempt)) ?? "{}"); } catch { /* ignore */ }
      setAttempt({ id: r.attempt, items: r.items });
      setAnswers(saved);
      focusTop();
    } finally { setBusy(false); }
  }

  async function submit() {
    if (!attempt) return;
    setBusy(true); setConfirm(false);
    try {
      const r = await call<Result | { ok: false; error: string }>("study_quiz_submit", { p_attempt: attempt.id, p_answers: answers });
      if (!r.ok) { setError(r.error); return; }
      try { sessionStorage.removeItem(DRAFT(attempt.id)); } catch { /* ignore */ }
      setResult(r);
      setAttempt(null);
      if (r.missing) onMissing(r.missing);
      setStatus((s) => s && ({ ...s, open_attempt: null, attempts: r.attempts, best_percent: r.best_percent, best_score: r.best_score, passed: r.passed || s.passed,
        last: { attempt: r.attempt, score: r.score, total: r.total, percent: r.percent, passed: r.passed, submitted_at: new Date().toISOString() } }));
      focusTop();
    } finally { setBusy(false); }
  }

  async function reviewLast() {
    if (!status?.last) return;
    setBusy(true);
    try {
      const r = await call<Result | { ok: false; error: string }>("study_quiz_attempt", { p_attempt: status.last.attempt });
      if (r.ok) { setResult({ ...r, pass_percent: status.pass_percent, attempts: status.attempts, best_percent: status.best_percent, best_score: status.best_score }); focusTop(); }
    } finally { setBusy(false); }
  }

  if (error === "quiz_in_preparation") {
    return <div className="rounded-card border border-hairline bg-paper p-5"><p className="text-body text-charcoal"><b>This quiz is in preparation.</b> Its questions are being written and reviewed.</p></div>;
  }
  if (error) {
    return (
      <div role="alert" className="rounded-card border border-hairline bg-paper p-5">
        <p className="text-body text-charcoal">{error === "not_enrolled" ? "Your access to this course has ended, so the quiz can't be taken. Your earlier results are kept." : "The quiz couldn't be loaded. Check your connection and try again."}</p>
        {error !== "not_enrolled" && <button type="button" className="btn-outline mt-3" onClick={() => { setError(null); void load(); }}>Try again</button>}
      </div>
    );
  }
  if (!status) return <p className="text-body text-graphite" role="status">Loading the quiz…</p>;

  const answered = attempt ? attempt.items.filter((it) => answers[it.id]).length : 0;
  const passScore = Math.ceil((status.pass_percent * status.items_per_attempt) / 100);

  return (
    <div className="space-y-5">
      <div ref={topRef} tabIndex={-1} className="focus:outline-none" />

      {/* Summary card */}
      <section aria-label="Quiz status" className="rounded-card border border-hairline bg-white p-5">
        <dl className="grid gap-4 sm:grid-cols-3">
          <div><dt className="text-caption text-slate">Questions</dt><dd className="text-heading-sm text-ink">{status.items_per_attempt}</dd></div>
          <div><dt className="text-caption text-slate">Pass mark</dt><dd className="text-heading-sm text-ink">{status.pass_percent}% <span className="text-body-sm font-normal text-graphite">({passScore} of {status.items_per_attempt})</span></dd></div>
          <div><dt className="text-caption text-slate">Best score</dt><dd className="text-heading-sm text-ink">
            {status.best_percent == null ? "Not taken yet" : `${status.best_percent}%`}
            {status.passed && <span className="ml-2 inline-flex rounded-pill bg-forest-green px-2.5 py-0.5 align-middle text-caption font-semibold text-white">Passed</span>}
          </dd></div>
        </dl>
        {!attempt && !result && (
          <>
            <p className="mt-4 text-body-sm text-graphite">
              No time limit. Each attempt draws {status.items_per_attempt} questions from the chapter&apos;s question pool, in a new order; your best score counts.
              {status.attempts > 0 ? ` You have taken it ${status.attempts} ${status.attempts === 1 ? "time" : "times"}.` : ""} The questions are original practice items, not exam items.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {!readOnly && <button type="button" className="btn-primary min-h-[44px]" onClick={start} disabled={busy}>
                {status.open_attempt ? "Resume the quiz" : status.attempts ? "Retake the quiz" : "Start the quiz"}
              </button>}
              {status.last && <button type="button" className="btn-outline min-h-[44px]" onClick={reviewLast} disabled={busy}>Review your last attempt ({status.last.percent}%)</button>}
            </div>
          </>
        )}
      </section>

      {/* Taking the quiz */}
      {attempt && (
        <form onSubmit={(e) => { e.preventDefault(); if (answered < attempt.items.length) setConfirm(true); else void submit(); }} aria-label="Chapter quiz">
          <ol className="space-y-5">
            {attempt.items.map((it, n) => (
              <li key={it.id} className="rounded-card border border-hairline bg-white p-5">
                <fieldset>
                  <legend className="text-body text-ink"><span className="mr-1 font-semibold">Question {n + 1} of {attempt.items.length}.</span> <StudyText md={it.prompt} /></legend>
                  <div className="mt-3 space-y-2.5">
                    {it.options.map((o, i) => {
                      const checked = answers[it.id] === o.id;
                      return (
                        <label key={o.id} className={`grid min-h-[56px] cursor-pointer grid-cols-[48px_1fr] overflow-hidden rounded-card border transition-colors duration-200 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-midnight ${checked ? "border-midnight bg-midnight" : "border-hairline bg-white hover:border-action"}`}>
                          <input type="radio" name={`${uid}-${it.id}`} value={o.id} checked={checked} className="sr-only"
                            onChange={() => setAnswers((a) => ({ ...a, [it.id]: o.id }))} />
                          <span aria-hidden="true" className={`grid place-items-center text-[20px] font-semibold ${checked ? "bg-marigold text-ink" : "bg-sky-tint text-midnight"}`}>{LETTERS[i]}</span>
                          <span className={`self-center px-4 py-3 text-body ${checked ? "text-white" : "text-charcoal"}`}><StudyText md={o.text} />{checked && <span className="sr-only"> (selected)</span>}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              </li>
            ))}
          </ol>
          <div className="sticky bottom-0 mt-5 flex flex-wrap items-center gap-2 rounded-card border border-hairline bg-white p-4">
            <span className="text-body-sm text-graphite" aria-live="polite">{answered} of {attempt.items.length} answered</span>
            {onCalculator && <button type="button" className="btn-outline ml-auto min-h-[44px]" onClick={onCalculator}>Calculator</button>}
            <button type="submit" className={`btn-primary min-h-[44px] ${onCalculator ? "" : "ml-auto"}`} disabled={busy}>Submit answers</button>
          </div>
          {confirm && (
            <div role="alertdialog" aria-labelledby={`${uid}-cf`} className="mt-3 rounded-card border border-marigold bg-paper p-4">
              <p id={`${uid}-cf`} className="text-body text-ink">{attempt.items.length - answered} {attempt.items.length - answered === 1 ? "question is" : "questions are"} unanswered and will score zero. Submit anyway?</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className="btn-primary min-h-[44px]" onClick={submit} disabled={busy}>Submit anyway</button>
                <button type="button" className="btn-text min-h-[44px]" onClick={() => setConfirm(false)}>Keep answering</button>
              </div>
            </div>
          )}
        </form>
      )}

      {/* Result and review */}
      {result && (
        <section aria-labelledby={`${uid}-res`}>
          <div role="status" aria-live="polite" className={`rounded-card p-5 ${result.passed ? "bg-forest-green text-white" : "border border-hairline bg-paper text-ink"}`}>
            <h3 id={`${uid}-res`} className="text-heading-sm">{result.passed ? "Passed" : "Not passed yet"}: {result.score} of {result.total} ({result.percent}%)</h3>
            <p className="mt-1 text-body">
              {result.passed
                ? `You reached the ${result.pass_percent}% pass mark. Your best score is ${result.best_percent}%.`
                : `The pass mark is ${result.pass_percent}%. Review the questions below, revisit the sections linked to them, then retake the quiz — you'll get a new set of questions.`}
            </p>
          </div>
          <ol className="mt-5 space-y-4">
            {result.review.map((it, n) => {
              const missed = !it.is_correct;
              const letter = (id: string | null) => (id ? LETTERS[it.options.findIndex((o) => o.id === id)] ?? "?" : "—");
              return (
                <li key={it.id} className="rounded-card border border-hairline bg-white p-5">
                  <p className="text-body text-ink">
                    <span className={`mr-2 inline-flex rounded-pill px-2.5 py-0.5 text-caption font-semibold ${missed ? "bg-coral-tint text-ink" : "bg-sky-tint text-ink"}`}>{missed ? (it.choice ? "Incorrect" : "Not answered") : "Correct"}</span>
                    <span className="font-semibold">Question {n + 1}.</span> <StudyText md={it.prompt} />
                  </p>
                  <ul className="mt-3 space-y-1.5">
                    {it.options.map((o, i) => {
                      const key = o.id === it.correct, mine = o.id === it.choice;
                      return (
                        <li key={o.id} className={`rounded-button border px-3 py-2 text-body-sm ${key ? "border-forest-green bg-sky-tint" : mine ? "border-coral" : "border-hairline"}`}>
                          <span className="font-semibold">{LETTERS[i]}.</span> <StudyText md={o.text} />
                          {key && <span className="ml-2 font-semibold text-forest-green">Correct answer</span>}
                          {mine && !key && <span className="ml-2 font-semibold text-ink">Your answer</span>}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-3 text-body-sm text-charcoal">
                    {it.feedback.explanation && <p><StudyText md={it.feedback.explanation} /></p>}
                    {missed && it.choice && it.feedback.options?.[it.choice] && <p className="mt-1"><b>Your answer ({letter(it.choice)}):</b> <StudyText md={it.feedback.options[it.choice]} /></p>}
                  </div>
                  {it.review_chapter && <a className="mt-3 inline-flex text-body-sm font-medium text-action underline underline-offset-2" href={chapterHref(it.review_chapter)}>Review section {it.review_chapter}</a>}
                </li>
              );
            })}
          </ol>
          {!readOnly && (
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className="btn-primary min-h-[44px]" onClick={start} disabled={busy}>Retake the quiz</button>
              <button type="button" className="btn-text min-h-[44px]" onClick={() => { setResult(null); focusTop(); }}>Close the review</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
