"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { audioUrl, type SpeakingContent } from "@/lib/english/types";
import { Bar } from "./Bar";
import type { SectionProps } from "./Reading";
import { Recorder, micError } from "./recorder";
import { clock, useAnswers, useCountdown, useStaySignedIn } from "./useAttempt";

type Step =
  | { part: 1 | 2; kind: "question"; audio: string; secs: number; item: string | null; n: number; of: number; topic?: string }
  | { part: 3; kind: "talk"; n: 1; of: 1 };
export const PREP_SECS = 60, TALK_SECS = 300, CHUNK_SECS = 60;
/** Longest single answer with the timer off: a recording may be about a minute long. */
const OWN_PACE_SECS = 60;

export function speakingSteps(c: SpeakingContent): Step[] {
  return [
    ...c.part1.map((q, i): Step => ({ part: 1, kind: "question", audio: q.audio, secs: 10, item: null, n: i + 1, of: c.part1.length })),
    ...c.part2.flatMap((t, ti) => t.questions.map((q, i): Step => ({ part: 2, kind: "question", audio: q.audio, secs: i === 4 ? 40 : 30, item: `S2.${ti * 5 + i + 1}`, n: ti * 5 + i + 1, of: 10, topic: t.topic }))),
    { part: 3, kind: "talk", n: 1, of: 1 },
  ];
}

const question = (c: SpeakingContent, s: Step) => (s.kind === "talk" ? "" : s.part === 1 ? c.part1[s.n - 1].q : c.part2.flatMap((t) => t.questions)[s.n - 1].q);

type Phase = "mic" | "ready" | "listen" | "wait" | "prepare" | "speak" | "sending" | "upload-failed";

export function Speaking({ state, content, finish, busy, timer }: SectionProps<SpeakingContent>) {
  const { set, flush } = useAnswers(state);
  const steps = useMemo(() => speakingSteps(content), [content]);
  const [at, setAt] = useState(() => Math.min(steps.length - 1, Math.max(0, Number(state.answers.S0) || 0)));
  const [phase, setPhase] = useState<Phase>("mic");
  const [error, setError] = useState<string | null>(null);
  const [left2, setLeft2] = useState(0);
  const [level, setLevel] = useState(0);
  const [stuck, setStuck] = useState(false);
  const [checkUrl, setCheckUrl] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const rec = useRef<Recorder | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const uploads = useRef(new Map<string, Uint8Array<ArrayBuffer>>());
  const jobs = useRef(new Set<Promise<void>>());
  const stopNow = useRef<(() => void) | null>(null);
  const alive = useRef(true);
  const ending = useRef(false);
  const ownPace = Boolean(timer && !timer.on);
  const own = useRef(ownPace);
  useEffect(() => { own.current = ownPace; }, [ownPace]);
  useStaySignedIn(!ownPace || phase === "listen" || phase === "speak" || phase === "sending");

  useEffect(() => {
    alive.current = true;
    const id = setInterval(() => setLevel(rec.current?.level ?? 0), 100);
    return () => { alive.current = false; clearInterval(id); rec.current?.close(); rec.current = null; };
  }, []);

  /** Sends a recording, retrying for about half a minute; anything unsent stays in `uploads`. */
  const upload = useCallback((item: string, wav: Uint8Array<ArrayBuffer>) => {
    uploads.current.set(item, wav);
    const job = (async () => {
      for (let i = 0; i < 5; i++) {
        try {
          const r = await fetch(`/api/english/recording?attempt=${state.id}&item=${item}`, { method: "PUT", headers: { "content-type": "audio/wav" }, body: wav });
          if (r.ok || r.status === 409) { uploads.current.delete(item); return; }
        } catch { /* offline */ }
        await new Promise((res) => setTimeout(res, 1000 * 2 ** i));
      }
    })();
    jobs.current.add(job);
    void job.finally(() => jobs.current.delete(job));
  }, [state.id]);

  const wrapUp = useCallback(async () => {
    if (ending.current) return;
    ending.current = true;
    stopNow.current?.();
    audio.current?.pause();
    setPhase("sending");
    await new Promise((r) => setTimeout(r, 50)); // let a stopped answer reach the queue
    await Promise.all(jobs.current);
    ending.current = false;
    if (uploads.current.size) { setPhase("upload-failed"); return; }
    await flush();
    await finish();
  }, [finish, flush]);
  const left = useCountdown(state.sections.speaking!.deadline_at, state.now, () => void wrapUp());

  /** Counts down, then resolves; "I've finished" resolves it early. */
  const countdown = useCallback((secs: number, onSecond?: (elapsed: number) => void) => new Promise<void>((resolve) => {
    const start = performance.now();
    let last = 0;
    const done = () => { clearInterval(id); stopNow.current = null; resolve(); };
    const id = setInterval(() => {
      const e = (performance.now() - start) / 1000;
      setLeft2(Math.max(0, Math.ceil(secs - e)));
      if (Math.floor(e) > last) { last = Math.floor(e); if (e < secs) onSecond?.(last); }
      if (e >= secs || !alive.current) done();
    }, 100);
    setLeft2(secs);
    stopNow.current = done;
  }), []);

  /** Timer off: waits until the learner presses the button. */
  const untilReady = useCallback(() => new Promise<void>((resolve) => { stopNow.current = () => { stopNow.current = null; resolve(); }; }), []);

  const playQuestion = useCallback((name: string) => new Promise<void>((resolve) => {
    const el = audio.current!;
    const start = () => { setStuck(false); el.play().catch(() => setStuck(true)); };
    el.onended = () => { setStuck(false); resolve(); };
    el.onerror = () => setStuck(true);
    el.src = audioUrl(state.test, name);
    stopNow.current = () => { el.pause(); resolve(); };
    start();
  }), [state.test]);

  const run = useCallback(async (from: number) => {
    for (let i = from; i < steps.length; i++) {
      const s = steps[i], r = rec.current;
      if (!r || !alive.current || ending.current) return;
      if (!r.live) { setError("The microphone stopped working. Check it, then carry on from this question."); setPhase("mic"); return; }
      setAt(i);
      set("S0", String(i), true);
      if (s.kind === "question") {
        setPhase("listen");
        await playQuestion(s.audio);
        if (ending.current || !alive.current) return;
        const relaxed = own.current;
        if (relaxed) {
          setPhase("wait");
          await untilReady();
          if (ending.current || !alive.current) return;
        }
        await r.beep();
        if (ending.current || !alive.current) return;
        setPhase("speak");
        r.start();
        await countdown(relaxed ? OWN_PACE_SECS : s.secs);
        const wav = r.stop();
        if (s.item) upload(s.item, wav);
      } else {
        setPhase("prepare");
        if (own.current) { setLeft2(0); await untilReady(); } else await countdown(PREP_SECS);
        if (ending.current || !alive.current) return;
        await r.beep();
        setPhase("speak");
        let chunk = 1;
        r.start();
        await countdown(TALK_SECS, (sec) => { if (sec % CHUNK_SECS === 0) upload(`S3.${chunk++}`, r.cut()); });
        upload(`S3.${Math.min(chunk, 5)}`, r.stop());
      }
      if (ending.current || !alive.current) return;
    }
    await wrapUp();
  }, [steps, set, playQuestion, untilReady, countdown, upload, wrapUp]);

  const openMic = async () => {
    setError(null);
    try {
      rec.current?.close();
      rec.current = await Recorder.open();
      setChecking(true);
      rec.current.start();
      await new Promise((r) => setTimeout(r, 4000));
      const wav = rec.current?.stop();
      if (!wav || !alive.current) return;
      setCheckUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(new Blob([wav], { type: "audio/wav" })); });
      setPhase("ready");
    } catch (e) { setError(micError(e)); } finally { setChecking(false); }
  };

  const s = steps[at];
  const meter = <div className="mx-auto mt-4 h-2 w-full max-w-[320px] overflow-hidden rounded-pill bg-ink-20" aria-hidden="true"><div className="h-full bg-forest-green" style={{ width: `${Math.min(100, level * 140)}%` }} /></div>;

  return (
    <>
      <Bar title="Speaking" part={phase === "mic" || phase === "ready" ? "Microphone check" : s.part === 3 ? "Part 3 of 3" : `Part ${s.part} of 3 · question ${s.n} of ${s.of}`} left={left} timeLabel="Time limit"
        busy={busy || phase === "sending"} onFinish={() => void wrapUp()} finishNote="Questions you haven’t answered will score nothing." timer={timer} />
      { }
      <audio ref={audio} preload="auto" />
      <main className="mx-auto max-w-[820px] px-4 py-8 sm:px-8">
        <div className="card text-center">
          {(phase === "mic" || phase === "ready") && (
            <>
              <h2 className="text-heading-sm">{at > 0 ? "Check your microphone, then carry on" : "Check your microphone"}</h2>
              <p className="mx-auto mt-2 max-w-[520px] text-body text-graphite">Press the button and say a sentence. We record four seconds, then you can listen to it.</p>
              {error && <p role="alert" className="mx-auto mt-4 max-w-[560px] rounded-button bg-coral-tint p-3 text-body-sm">{error}</p>}
              {checking && <p role="status" className="mt-4 text-body font-semibold">Recording. Say something now.</p>}
              {meter}
              {checkUrl && phase === "ready" && !checking && (
                 
                <audio controls src={checkUrl} className="mx-auto mt-5" aria-label="Your microphone test" />
              )}
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button type="button" className={phase === "ready" ? "btn-outline" : "btn-primary"} disabled={checking} onClick={() => void openMic()}>{phase === "ready" ? "Test again" : "Test my microphone"}</button>
                {phase === "ready" && <button type="button" className="btn-primary" disabled={checking} onClick={() => void run(at)}>{at > 0 ? "Carry on" : "I can hear myself. Start"}</button>}
              </div>
            </>
          )}
          {(phase === "listen" || phase === "wait" || phase === "speak" || phase === "prepare") && s.kind === "question" && (
            <>
              <p className="text-body-sm text-graphite">{s.part === 1 ? "About you. This part is a warm-up and is not marked." : `Topic: ${s.topic}`}</p>
              <h2 className="mt-3 text-[28px] font-semibold" role="status">{phase === "listen" ? "Listen to the question" : phase === "wait" ? "Answer when you’re ready" : "Speak now"}</h2>
              {(phase === "wait" || (ownPace && phase === "speak")) && <p className="mx-auto mt-3 max-w-[560px] text-body font-medium">{question(content, s)}</p>}
              {phase === "listen" ? <p className="mt-2 text-body text-graphite">{ownPace ? "Then take as long as you need before you answer." : "You will hear it once. Start speaking after the beep."}</p>
                : phase === "wait" ? (
                  <>
                    <p className="mt-3 text-body-sm text-graphite">Start speaking after the beep. Your answer can last up to one minute.</p>
                    <div className="mt-6 flex flex-wrap justify-center gap-3">
                      <button type="button" className="btn-outline" onClick={() => { const el = audio.current; if (el) { el.onended = null; el.currentTime = 0; void el.play().catch(() => undefined); } }}>Hear it again</button>
                      <button type="button" className="btn-primary" onClick={() => { audio.current?.pause(); stopNow.current?.(); }}>Start my answer</button>
                    </div>
                  </>
                )
                : <><p className="mt-2 text-[40px] font-semibold tabular-nums" role="timer">{clock(left2)}</p>{meter}<button type="button" className="btn-outline mt-6" onClick={() => stopNow.current?.()}>I’ve finished this answer</button></>}
              {stuck && <button type="button" className="btn-primary mt-4" onClick={() => void audio.current?.play().then(() => setStuck(false)).catch(() => undefined)}>Sound didn’t start. Play the question</button>}
            </>
          )}
          {(phase === "prepare" || phase === "speak") && s.kind === "talk" && (
            <>
              <h2 className="text-[28px] font-semibold" role="status">{phase === "prepare" ? "Prepare your talk" : "Speak now"}</h2>
              {(phase === "speak" || left2 > 0) && <p className="mt-1 text-[40px] font-semibold tabular-nums" role="timer">{clock(left2)}</p>}
              {phase === "speak" && meter}
              <div className="mx-auto mt-6 max-w-[600px] rounded-card border border-hairline bg-paper p-5 text-left">
                <p className="text-body-sm text-graphite">{content.part3.intro}</p>
                <p className="mt-2 text-body font-semibold">{content.part3.title}</p>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-body">{content.part3.prompts.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
              <button type="button" className="btn-outline mt-6" onClick={() => stopNow.current?.()}>{phase === "prepare" ? "I’m ready to speak" : "I’ve finished my talk"}</button>
            </>
          )}
          {phase === "sending" && <p role="status" className="py-8 text-body">Sending your recordings. Keep this page open.</p>}
          {phase === "upload-failed" && (
            <div role="alert">
              <h2 className="text-heading-sm">Some recordings haven’t been sent</h2>
              <p className="mt-2 text-body text-graphite">{uploads.current.size} of your answers are still on this device. Check your internet connection and keep this page open.</p>
              <button type="button" className="btn-primary mt-5" onClick={() => { for (const [k, v] of [...uploads.current]) upload(k, v); void wrapUp(); }}>Send them again</button>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
