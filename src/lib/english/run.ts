import "server-only";
import { getServiceClient } from "@/lib/supabase/admin";
import { certificateBucket } from "@/lib/certificates/issue";
import { askJson, transcribe } from "./ai";
import { markSpeaking, markWriting, writingScore } from "./mark";
import { buildResult, moduleResult, scoreObjective } from "./score";
import { measure } from "./wav";
import { countWords, type AnswerKey, type Marks, type Section, type TestContent, type Transcript } from "./types";

type Row = { value: string | null; audio_key: string | null; transcript: Transcript | null };
type Bundle = { status: string; section?: Section | null; marks: Marks; content: TestContent; answer_key: AnswerKey; responses: Record<string, Row> };
export type MarkStep = { done: boolean; step: number; steps: number; label: string };

const BATCH = 5;

/** Private store shared with certificates: R2 in production, memory in `next dev`. */
export const recordingStore = certificateBucket;

async function transcribeOne(key: string): Promise<Transcript> {
  const store = await recordingStore();
  if (!store) throw new Error("Recording storage is unavailable");
  const obj = await store.get(key);
  if (!obj) throw new Error("Recording not found");
  const wav = new Uint8Array(await new Response(obj.body).arrayBuffer());
  const m = measure(wav);
  // Silence is not sent for transcription: speech models tend to invent words for it.
  if (m.voiced < 0.6) return { text: "", words: 0, confidence: null, ...m };
  const t = await transcribe(wav);
  return { ...t, words: countWords(t.text), ...m };
}

/** Does the next piece of marking and says how far it has got. Safe to repeat after a failure. */
export async function markNext(userId: string, attemptId: string): Promise<MarkStep | null> {
  const db = getServiceClient();
  const call = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  };
  const b = (await call("service_english_marking", { p_user: userId, p_attempt: attemptId })) as Bundle | null;
  if (!b || b.status === "in_progress") return null;

  const recordings = Object.entries(b.responses).filter(([, r]) => r.audio_key);
  const batches = Math.ceil(recordings.length / BATCH), steps = batches + (b.section ? 1 : 2);
  if (b.status === "complete") return { done: true, step: steps, steps, label: "Finished" };

  const waiting = recordings.filter(([, r]) => !r.transcript);
  if (waiting.length) {
    await Promise.all(waiting.slice(0, BATCH).map(async ([item, r]) =>
      call("service_english_save_transcript", { p_attempt: attemptId, p_item: item, p_transcript: await transcribeOne(r.audio_key!) })));
    return { done: false, step: batches - Math.ceil(waiting.length / BATCH) + 1, steps, label: "Listening to your speaking answers" };
  }
  const mark = {
    speaking: () => markSpeaking(b.content.speaking, Object.fromEntries(Object.entries(b.responses).map(([k, r]) => [k, r.transcript ?? undefined])), askJson),
    listening: async () => scoreObjective("L", b.answer_key.listening, b.responses),
    reading: async () => scoreObjective("R", b.answer_key.reading, b.responses),
    writing: async () => {
      const [w1, w2] = await Promise.all(b.content.writing.tasks.map((t) => markWriting(t, b.responses[t.id]?.value ?? "", askJson)));
      const parts = { W1: w1, W2: w2 };
      return { parts, score: writingScore(parts) };
    },
  };
  // A practice module: only its own skill is marked and reported.
  if (b.section) {
    const m = await mark[b.section]();
    await call("service_english_save_marks", { p_attempt: attemptId, p_marks: { [b.section]: m }, p_result: moduleResult(m.score) });
    return { done: true, step: steps, steps, label: "Finished" };
  }
  if (!b.marks.writing) {
    await call("service_english_save_marks", { p_attempt: attemptId, p_marks: { writing: await mark.writing() }, p_result: null });
    return { done: false, step: batches + 1, steps, label: "Marking your writing" };
  }
  const marks = { speaking: await mark.speaking(), writing: b.marks.writing, listening: await mark.listening(), reading: await mark.reading() };
  await call("service_english_save_marks", { p_attempt: attemptId, p_marks: marks, p_result: buildResult(marks) });
  return { done: true, step: steps, steps, label: "Finished" };
}
