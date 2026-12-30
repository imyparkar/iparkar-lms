"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { SECTIONS, SECTION_LABEL, type AttemptState, type ListeningContent, type ReadingContent, type Section, type SpeakingContent, type WritingContent } from "@/lib/english/types";
import { SECTION_INFO } from "./info";
import { Listening } from "./Listening";
import { Reading } from "./Reading";
import { Speaking } from "./Speaking";
import { Writing } from "./Writing";

export function EnglishTest({ initial }: { initial: AttemptState }) {
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(async (fn: "english_begin_section" | "english_finish_section", section: Section) => {
    setBusy(true); setError(null);
    try {
      const { data, error: e } = await getBrowserClient().rpc(fn, { p_attempt: initial.id, p_section: section });
      if (e || !data) throw new Error(e?.message);
      setState(data as AttemptState);
      window.scrollTo(0, 0);
    } catch {
      setError(fn === "english_begin_section" ? "We couldn’t start the section. Check your connection and try again." : "We couldn’t finish the section. Your answers are safe. Check your connection and try again.");
    } finally { setBusy(false); }
  }, [initial.id]);

  /** Practice modules only. The open question set stays as it is; only the clock changes. */
  const setTimer = useCallback(async (on: boolean) => {
    setError(null);
    const { data, error: e } = await getBrowserClient().rpc("english_set_timer", { p_attempt: initial.id, p_on: on });
    if (e || !data) { setError("We couldn’t change the timer. Check your connection and try again."); return; }
    setState((s) => { const n = data as AttemptState; return n.open ? { ...n, content: s.content } : n; });
  }, [initial.id]);

  const home = state.module ? "/english/practice" : "/english";
  if (state.status !== "in_progress") return <Marking id={state.id} title={state.module ? `${state.title}: ${SECTION_LABEL[state.module]}` : state.title} home={home} />;

  const alert = error && <p role="alert" className="mx-auto mt-4 max-w-[820px] rounded-button bg-coral-tint p-3 text-body-sm">{error}</p>;
  if (state.open) {
    const p = { state, busy, finish: () => call("english_finish_section", state.open!), timer: state.module ? { on: state.timed, set: setTimer } : undefined };
    return (
      <div key={state.open} className="min-h-screen">
        {alert}
        {state.open === "speaking" && <Speaking {...p} content={state.content as SpeakingContent} />}
        {state.open === "listening" && <Listening key={String(state.timed)} {...p} content={state.content as ListeningContent} />}
        {state.open === "reading" && <Reading {...p} content={state.content as ReadingContent} />}
        {state.open === "writing" && <Writing {...p} content={state.content as WritingContent} />}
      </div>
    );
  }

  const next = SECTIONS.find((s) => !state.sections[s]?.finished_at)!;
  const info = SECTION_INFO[next];
  return (
    <main className="mx-auto max-w-[820px] px-4 py-10 sm:px-8">
      <p className="text-body-sm text-graphite">{state.title}</p>
      <ol className="mt-4 flex flex-wrap gap-2" aria-label="Sections">
        {SECTIONS.map((s) => {
          const done = Boolean(state.sections[s]?.finished_at);
          return <li key={s} aria-current={s === next ? "step" : undefined} className={`pill ${done ? "bg-sky-tint text-midnight" : s === next ? "bg-midnight text-white" : "border border-ink-20 text-graphite"}`}>{SECTION_LABEL[s]}{done && " ✓"}</li>;
        })}
      </ol>
      <section className="card mt-6">
        <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.8px]">{SECTION_LABEL[next]}</h1>
        <p className="mt-1 text-body font-medium">{info.time}</p>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-body">{info.lines.map((l) => <li key={l}>{l}</li>)}</ul>
        <p className="mt-4 text-body text-graphite">The clock starts when you press the button and keeps running if you close the page.</p>
        {alert}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void call("english_begin_section", next)}>{busy ? "Starting…" : `Start ${SECTION_LABEL[next].toLowerCase()}`}</button>
          <Link href="/english" className="btn-outline">Take a break</Link>
        </div>
      </section>
    </main>
  );
}

function Marking({ id, title, home }: { id: string; title: string; home: string }) {
  const router = useRouter();
  const [p, setP] = useState({ step: 0, steps: 1, label: "Getting ready" });
  const [failed, setFailed] = useState(false);
  const running = useRef(false);

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setFailed(false);
    let errors = 0;
    while (errors < 3) {
      try {
        const r = await fetch("/api/english/mark", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ attempt: id }) });
        if (!r.ok) throw new Error(String(r.status));
        const s = (await r.json()) as { done: boolean; step: number; steps: number; label: string };
        errors = 0;
        setP(s);
        if (s.done) { router.replace(`/english/result/${id}`); return; }
      } catch { errors++; if (errors < 3) await new Promise((res) => setTimeout(res, 2000 * errors)); }
    }
    running.current = false;
    setFailed(true);
  }, [id, router]);
  useEffect(() => { void run(); }, [run]);

  return (
    <main className="mx-auto max-w-[620px] px-4 py-16 sm:px-8">
      <section className="card text-center">
        <p className="text-body-sm text-graphite">{title}</p>
        <h1 className="mt-2 text-[28px] font-semibold">{failed ? "Marking has stopped" : "Marking your answers"}</h1>
        {failed ? (
          <div role="alert">
            <p className="mt-3 text-body text-graphite">Your answers are saved, and nothing needs to be done again. Try now, or come back later.</p>
            <div className="mt-5 flex justify-center gap-3"><button type="button" className="btn-primary" onClick={() => void run()}>Try again</button><Link className="btn-outline" href={home}>Come back later</Link></div>
          </div>
        ) : (
          <>
            <p role="status" className="mt-3 text-body">{p.label}</p>
            <div className="mt-5 h-2 overflow-hidden rounded-pill bg-ink-20" role="progressbar" aria-label="Marking progress" aria-valuemin={0} aria-valuemax={p.steps} aria-valuenow={p.step}><div className="h-full bg-action transition-[width]" style={{ width: `${Math.max(4, (p.step / p.steps) * 100)}%` }} /></div>
            <p className="mt-4 text-body-sm text-graphite">Speaking and writing usually take a minute or two.</p>
          </>
        )}
      </section>
    </main>
  );
}
