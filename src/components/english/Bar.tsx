"use client";
import { useRef, useState } from "react";
import { clock, type SaveState } from "./useAttempt";

/** The on/off timer of a practice module. Full tests have none: they are always timed. */
export type TimerSwitch = { on: boolean; set: (on: boolean) => Promise<void> };

/** Sticky header for an open section: name, position, time left, save state and the way out. */
export function Bar({ title, part, left, timeLabel = "Time left", save, finishNote, onFinish, busy, timer }: {
  title: string; part: string; left: number | null; timeLabel?: string; save?: SaveState; finishNote: string; onFinish: () => void; busy: boolean; timer?: TimerSwitch;
}) {
  const [switching, setSwitching] = useState(false);
  const dlg = useRef<HTMLDialogElement>(null);
  const low = left !== null && left <= 300;
  return (
    <header className="sticky top-0 z-30 bg-white shadow-nav">
      <div className="mx-auto flex min-h-nav max-w-page flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2 sm:px-8">
        <div className="min-w-0 flex-1">
          <h1 className="text-body font-semibold leading-tight">{title}</h1>
          <p className="text-caption text-graphite">{part}</p>
        </div>
        {save && (
          <p role="status" className={`text-caption ${save === "offline" ? "font-semibold text-vermillion" : "text-graphite"}`}>
            {save === "saved" ? "Answers saved" : save === "saving" ? "Saving…" : "No connection. Your answers are kept here and will be sent."}
          </p>
        )}
        {left !== null && (
          <p className="text-right">
            <span className="block text-caption text-graphite">{timeLabel}</span>
            <span role="timer" className={`text-heading-sm tabular-nums ${low ? "text-vermillion" : ""}`}>{clock(left)}</span>
          </p>
        )}
        {timer && (
          <button type="button" role="switch" aria-checked={timer.on} disabled={busy || switching} className="flex items-center gap-2 text-body-sm font-medium"
            onClick={async () => { setSwitching(true); try { await timer.set(!timer.on); } finally { setSwitching(false); } }}>
            <span aria-hidden="true" className={`relative h-6 w-11 rounded-pill transition-colors ${timer.on ? "bg-action" : "bg-stone"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-pill bg-white transition-[left] ${timer.on ? "left-[22px]" : "left-0.5"}`} /></span>
            Timer <span aria-hidden="true" className="w-6 text-left">{timer.on ? "on" : "off"}</span>
          </button>
        )}
        <button type="button" className="btn-outline" disabled={busy} onClick={() => dlg.current?.showModal()}>{busy ? "Finishing…" : timer ? "Finish" : "Finish section"}</button>
      </div>
      <p className="sr-only" role="status">{left === 300 ? "Five minutes left" : left === 60 ? "One minute left" : ""}</p>
      <dialog ref={dlg} aria-labelledby="fin-h" className="w-[min(440px,92vw)] rounded-card border border-hairline p-6 backdrop:bg-ink-40">
        <h2 id="fin-h" className="text-heading-sm">Finish {title.toLowerCase()} now?</h2>
        <p className="mt-2 text-body-sm text-graphite">{finishNote} {timer ? "You will see your result next, and you can practise this module again." : "You can’t come back to this section."}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-outline" onClick={() => dlg.current?.close()}>Keep working</button>
          <button type="button" className="btn-primary" onClick={() => { dlg.current?.close(); onFinish(); }}>{timer ? "Finish and see my result" : "Finish section"}</button>
        </div>
      </dialog>
    </header>
  );
}
