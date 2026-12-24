"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { audioUrl, type ListeningContent, type Question } from "@/lib/english/types";
import { Bar } from "./Bar";
import { QuestionField, unanswered, unansweredNote } from "./Questions";
import type { SectionProps } from "./Reading";
import { clock, useAnswers, useCountdown, useStaySignedIn } from "./useAttempt";

type Step = { part: 1 | 2 | 3; view: number; label: string } & ({ kind: "wait"; secs: number } | { kind: "play"; audio: string });

/** The order of the real test: time to read, the recording twice, time to check. */
export function listeningSteps(c: ListeningContent): Step[] {
  const s: Step[] = [];
  const twice = (part: Step["part"], view: number, audio: string, read: number, check: number) => {
    s.push({ part, view, kind: "wait", secs: read, label: "Read the questions" }, { part, view, kind: "play", audio, label: "First listening" },
      { part, view, kind: "wait", secs: 4, label: "You will hear it again" }, { part, view, kind: "play", audio, label: "Second listening" },
      { part, view, kind: "wait", secs: check, label: "Check your answers" });
  };
  c.part1.forEach((q, i) => twice(1, i, q.audio, 15, 12));
  twice(2, 0, c.part2.audioA, 20, 15);
  twice(2, 1, c.part2.audioB, 40, 30);
  twice(3, 0, c.part3.audio, 60, 30);
  return s;
}

export function Listening({ state, content, finish, busy }: SectionProps<ListeningContent>) {
  const { answers, set, flush, save } = useAnswers(state);
  const steps = useMemo(() => listeningSteps(content), [content]);
  const [at, setAt] = useState(() => Math.min(steps.length - 1, Math.max(0, Number(state.answers.L0) || 0)));
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState(0);
  const [wait, setWait] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const step = steps[at];
  const ending = useRef(false);
  const end = async () => { if (ending.current) return; ending.current = true; audio.current?.pause(); await flush(); await finish(); ending.current = false; };
  const endRef = useRef(end);
  useEffect(() => { endRef.current = end; });
  const left = useCountdown(state.sections.listening!.deadline_at, state.now, () => void end());
  useStaySignedIn();

  const advance = useCallback(() => {
    if (at + 1 >= steps.length) { setRunning(false); void endRef.current(); return; }
    set("L0", String(at + 1));
    setProgress(0);
    if (steps[at + 1].view !== step.view || steps[at + 1].part !== step.part) window.scrollTo(0, 0);
    setAt(at + 1);
  }, [at, set, step, steps]);
  const advanceRef = useRef(advance);
  useEffect(() => { advanceRef.current = advance; }, [advance]);

  const play = useCallback(() => {
    const el = audio.current;
    if (!el || step.kind !== "play") return;
    setFailed(false);
    el.src = audioUrl(state.test, step.audio);
    el.play().catch(() => setFailed(true));
  }, [step, state.test]);

  useEffect(() => {
    if (!running) return;
    if (step.kind === "play") { play(); return; }
    const next = steps[at + 1];
    if (next?.kind === "play") void fetch(audioUrl(state.test, next.audio)).catch(() => undefined); // warm the cache
    const until = performance.now() + step.secs * 1000;
    const tick = () => {
      const s = Math.max(0, Math.ceil((until - performance.now()) / 1000));
      setWait(s);
      if (s === 0) { clearInterval(id); advanceRef.current(); }
    };
    const id = setInterval(tick, 200);
    tick();
    return () => clearInterval(id);
  }, [running, at, step, steps, play, state.test]);

  /** The first tap also unlocks sound on phones, so later recordings can start by themselves. */
  const begin = () => {
    const el = audio.current;
    if (el && step.kind === "wait") {
      const next = steps[at + 1];
      if (next?.kind === "play") { el.src = audioUrl(state.test, next.audio); el.muted = true; void el.play().then(() => { el.pause(); el.muted = false; }).catch(() => { el.muted = false; }); }
    }
    setRunning(true);
  };

  const all: Question[] = [...content.part1, ...content.part2.questions, ...content.part3.groups.flatMap((g) => g.questions)];
  const shared = { prefix: "L" as const, answers, set };
  const instructions = step.part === 1 ? `Recording ${step.view + 1} of 10. Choose the best answer.`
    : step.part === 2 ? content.part2.intro : content.part3.intro;

  return (
    <>
      <Bar title="Listening" part={`Part ${step.part} of 3`} left={left} timeLabel="Time limit" save={save} busy={busy} onFinish={() => void end()} finishNote={unansweredNote(unanswered(all, "L", answers))} />
      { }
      <audio ref={audio} preload="auto" onEnded={() => { if (running && step.kind === "play") advance(); }} onError={() => { if (running && step.kind === "play") setFailed(true); }}
        onTimeUpdate={(e) => { const el = e.currentTarget; if (el.duration) setProgress(el.currentTime / el.duration); }} />
      <main className="mx-auto max-w-[820px] px-4 py-6 sm:px-8">
        {!running ? (
          <section className="card text-center">
            <h2 className="text-heading-sm">{at === 0 ? "Put your headphones on" : "Carry on where you stopped"}</h2>
            <p className="mx-auto mt-2 max-w-[520px] text-body text-graphite">You will hear every recording twice. It plays by itself, and you can’t pause it or go back.</p>
            <button type="button" className="btn-primary mt-5" onClick={begin}>{at === 0 ? "Start listening" : "Resume"}</button>
          </section>
        ) : (
          <>
            <section aria-label="Recording" className="on-dark rounded-card bg-midnight p-5 text-white">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-body font-semibold" role="status">{step.label}</p>
                {step.kind === "wait" ? (
                  <div className="flex items-center gap-4">
                    <span className="text-body-sm tabular-nums">{clock(wait)}</span>
                    {step.secs > 5 && <button type="button" className="rounded-button border border-white px-3 py-1.5 text-body-sm hover:bg-white hover:text-midnight" onClick={advance}>I’m ready</button>}
                  </div>
                ) : failed && <button type="button" className="rounded-button bg-white px-3 py-1.5 text-body-sm font-medium text-midnight" onClick={play}>Sound didn’t start. Play it</button>}
              </div>
              <div className="mt-4 h-1.5 overflow-hidden rounded-pill bg-white/25" aria-hidden="true"><div className="h-full bg-marigold" style={{ width: `${step.kind === "play" ? progress * 100 : 0}%` }} /></div>
            </section>
            <section aria-label="Questions" className="card mt-5">
              <p className="text-body-sm text-graphite">{instructions}</p>
              {step.part === 1 && <QuestionField q={content.part1[step.view]} {...shared} />}
              {step.part === 2 && <>
                {step.view === 0 && <p className="mt-3 text-body-sm font-medium">Complete the sentences with ONE WORD OR A NUMBER from the recording.</p>}
                {(step.view === 0 ? content.part2.questions.slice(0, 3) : content.part2.questions.slice(3)).map((q) => <QuestionField key={q.n} q={q} {...shared} />)}
              </>}
              {step.part === 3 && <>
                <p className="mt-3 text-body-sm font-medium">Complete the notes with ONE OR TWO WORDS from the recording.</p>
                <h2 className="mt-4 text-heading-sm">{content.part3.title}</h2>
                {content.part3.groups.map((g) => <div key={g.heading} className="mt-4"><h3 className="text-body font-semibold">{g.heading}</h3>{g.questions.map((q) => <QuestionField key={q.n} q={q} {...shared} />)}</div>)}
              </>}
            </section>
          </>
        )}
      </main>
    </>
  );
}
