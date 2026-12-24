"use client";
import { useRef } from "react";
import { clock, type SaveState } from "./useAttempt";

/** Sticky header for an open section: name, position, time left, save state and the way out. */
export function Bar({ title, part, left, timeLabel = "Time left", save, finishNote, onFinish, busy }: {
  title: string; part: string; left: number; timeLabel?: string; save?: SaveState; finishNote: string; onFinish: () => void; busy: boolean;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  const low = left <= 300;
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
        <p className="text-right">
          <span className="block text-caption text-graphite">{timeLabel}</span>
          <span role="timer" className={`text-heading-sm tabular-nums ${low ? "text-vermillion" : ""}`}>{clock(left)}</span>
        </p>
        <button type="button" className="btn-outline" disabled={busy} onClick={() => dlg.current?.showModal()}>{busy ? "Finishing…" : "Finish section"}</button>
      </div>
      <p className="sr-only" role="status">{left === 300 ? "Five minutes left" : left === 60 ? "One minute left" : ""}</p>
      <dialog ref={dlg} aria-labelledby="fin-h" className="w-[min(440px,92vw)] rounded-card border border-hairline p-6 backdrop:bg-ink-40">
        <h2 id="fin-h" className="text-heading-sm">Finish {title.toLowerCase()} now?</h2>
        <p className="mt-2 text-body-sm text-graphite">{finishNote} You can’t come back to this section.</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-outline" onClick={() => dlg.current?.close()}>Keep working</button>
          <button type="button" className="btn-primary" onClick={() => { dlg.current?.close(); onFinish(); }}>Finish section</button>
        </div>
      </dialog>
    </header>
  );
}
