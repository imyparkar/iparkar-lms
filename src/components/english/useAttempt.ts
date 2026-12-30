"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import type { AttemptState } from "@/lib/english/types";

const ACTIVITY_KEY = "iparkar:last-activity"; // read by IdleLogout

/**
 * Seconds left on the server's clock; the device clock is only used to measure elapsed time.
 * Null while the timer is off. A new deadline (timer turned on again) restarts the count.
 */
export function useCountdown(deadline: string | null, serverNow: string, onZero: () => void): number | null {
  const [left, setLeft] = useState(() => (deadline ? Math.max(0, Math.ceil((Date.parse(deadline) - Date.parse(serverNow)) / 1000)) : null));
  const zero = useRef(onZero);
  useEffect(() => { zero.current = onZero; });
  useEffect(() => {
    if (!deadline) return;
    const end = performance.now() + (Date.parse(deadline) - Date.parse(serverNow));
    let fired = false;
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      setLeft(s);
      if (s === 0 && !fired) { fired = true; zero.current(); }
    }, 250);
    return () => clearInterval(id);
  }, [deadline, serverNow]);
  return deadline ? left : null;
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Listening and speaking involve long stretches with no mouse or keyboard use: keep the idle sign-out away. */
export function useStaySignedIn(active = true) {
  useEffect(() => {
    if (!active) return;
    const ping = () => { try { localStorage.setItem(ACTIVITY_KEY, String(Date.now())); } catch { /* storage unavailable */ } };
    ping();
    const id = setInterval(ping, 20_000);
    return () => clearInterval(id);
  }, [active]);
}

export type SaveState = "saved" | "saving" | "offline";

/** Answers with autosave. Unsent changes are kept on the device and retried until the server has them. */
export function useAnswers(state: AttemptState) {
  const store = `english:${state.id}:${state.open}`;
  const [answers, setAnswers] = useState<Record<string, string>>(state.answers);
  const [save, setSave] = useState<SaveState>("saved");
  const pending = useRef<Record<string, string>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = useRef<Promise<boolean> | null>(null);
  const flushRef = useRef<() => Promise<boolean>>(async () => true);

  const flush = useCallback(async (): Promise<boolean> => {
    if (running.current) await running.current;
    const batch = pending.current;
    if (!Object.keys(batch).length) return true;
    pending.current = {};
    setSave("saving");
    const job = (async () => {
      let ok = false;
      try {
        const { data, error } = await getBrowserClient().rpc("english_save", { p_attempt: state.id, p_answers: batch });
        ok = !error;
        if (data?.ok === false) ok = true; // the section has closed: nothing more can be saved
      } catch { /* offline */ }
      if (!ok) {
        pending.current = { ...batch, ...pending.current };
        setSave("offline");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flushRef.current(), 4000);
      } else if (!Object.keys(pending.current).length) {
        setSave("saved");
        try { localStorage.removeItem(store); } catch { /* storage unavailable */ }
      }
      return ok;
    })();
    running.current = job;
    const ok = await job;
    running.current = null;
    return ok;
  }, [state.id, store]);
  useEffect(() => { flushRef.current = flush; }, [flush]);

  const set = useCallback((item: string, value: string, now = false) => {
    setAnswers((a) => ({ ...a, [item]: value }));
    pending.current[item] = value;
    try { localStorage.setItem(store, JSON.stringify(pending.current)); } catch { /* storage unavailable */ }
    setSave("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), now ? 0 : 1000);
  }, [store]);

  useEffect(() => {
    // answers typed just before a crash or reload
    try {
      const left = JSON.parse(localStorage.getItem(store) ?? "null") as Record<string, string> | null;
      if (left) {
        pending.current = { ...left, ...pending.current };
        setAnswers((a) => ({ ...a, ...left }));
        void flushRef.current();
      }
    } catch { /* storage unavailable */ }
    const hide = () => { if (document.visibilityState === "hidden") void flushRef.current(); };
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); clearTimeout(timer.current); };
  }, [store]);

  return { answers, set, flush, save };
}
