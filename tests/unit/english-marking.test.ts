import { describe, expect, it } from "vitest";
import { buildResult, gradeFor, isCorrect, scoreObjective } from "@/lib/english/score";
import { markSpeaking, markWriting, pronunciationMark, writingCap, writingScore, type Ask } from "@/lib/english/mark";
import { encodeWav, isWav, measure } from "@/lib/english/wav";
import { limitWords } from "@/components/english/Writing";
import { listeningSteps } from "@/components/english/Listening";
import { RECORDING_DAYS, recordingsDeleted, type ListeningContent, type Marks, type SpeakingContent, type Transcript, type WritingTask } from "@/lib/english/types";

const gap = (...a: string[]) => ({ answer: a, why: "" });
describe("listening and reading answers", () => {
  it("accepts capitals, spaces, hyphens, articles and listed variants, but not misspellings", () => {
    expect(isCorrect(gap("car park"), "  Car-Park ")).toBe(true);
    expect(isCorrect(gap("car park"), "a car park")).toBe(true);
    expect(isCorrect(gap("25", "twenty-five"), "twenty five")).toBe(true);
    expect(isCorrect(gap("library"), "libary")).toBe(false);
    expect(isCorrect(gap("library"), "town library")).toBe(false);
    expect(isCorrect(gap("library"), " ")).toBe(false);
  });
  it("compares choices by option and counts blanks as wrong", () => {
    expect(isCorrect({ answer: 0, why: "" }, "0")).toBe(true);
    expect(isCorrect({ answer: 0, why: "" }, "")).toBe(false);
    expect(scoreObjective("R", [{ answer: 1, why: "" }, gap("fine"), { answer: 2, why: "" }], { R1: { value: "1" }, R2: { value: "Fine" } })).toEqual({ score: 2, correct: [true, true, false] });
  });
});

describe("grades", () => {
  const m = (s: number, l: number, r: number, w: number) => ({ speaking: { score: s }, listening: { score: l }, reading: { score: r }, writing: { score: w } }) as unknown as Required<Marks>;
  it("needs every section to pass, and merit in all four for merit", () => {
    expect([17, 18, 23, 24].map(gradeFor)).toEqual(["Fail", "Pass", "Pass", "Pass with Merit"]);
    expect(buildResult(m(30, 30, 30, 17)).grade).toBe("Fail");
    expect(buildResult(m(30, 30, 30, 23)).grade).toBe("Pass");
    expect(buildResult(m(24, 25, 26, 27))).toMatchObject({ grade: "Pass with Merit", total: 102 });
  });
});

const task: WritingTask = { id: "W1", min: 100, max: 140, minutes: 20, prompt: "p", instruction: "i", lead: "l", bullets: ["a", "b", "c"] };
const top = { response: 5, grammar: 5, vocabulary: 5, comments: { response: "x", grammar: "x", vocabulary: "x" }, strengths: ["s"], improvements: [], corrections: [{ original: "I has gone", better: "I have gone", why: "" }, { original: "never written", better: "x", why: "" }] };
const reply = (v: unknown): Ask => async (_s, _u, _j, check) => check(v);
describe("writing", () => {
  it("gives nothing for a blank answer without asking the model", async () => {
    const p = await markWriting(task, "  ", async () => { throw new Error("asked"); });
    expect(p.criteria).toEqual({ response: 0, grammar: 0, vocabulary: 0 });
  });
  it("caps far-too-short answers at 1 and drops corrections that quote nothing", async () => {
    expect([0, 39, 40].map((n) => writingCap(n, 100))).toEqual([0, 1, 5]);
    const p = await markWriting(task, "I has gone home early.", reply(top));
    expect(p.criteria).toEqual({ response: 1, grammar: 1, vocabulary: 1 });
    expect(p.corrections.map((c) => c.original)).toEqual(["I has gone"]);
    const full = await markWriting(task, "word ".repeat(120), reply(top));
    expect(writingScore({ W1: full, W2: full })).toBe(30);
  });
  it("rejects marks outside the scale", async () => {
    await expect(markWriting(task, "word ".repeat(120), reply({ ...top, grammar: 6 }))).rejects.toThrow();
  });
  it("stops at the word limit and keeps line breaks", () => {
    expect(limitWords("one two\n\nthree four", 3)).toBe("one two\n\nthree");
    expect(limitWords("one two ", 3)).toBe("one two ");
  });
});

const speaking: SpeakingContent = { part1: [], part2: [{ topic: "T", questions: Array(5).fill({ q: "?", audio: "" }) }, { topic: "U", questions: Array(5).fill({ q: "?", audio: "" }) }], part3: { title: "t", intro: "", prompts: ["p"] } };
const said = (words: number, confidence = 0.9): Transcript => ({ text: "word ".repeat(words).trim(), words, seconds: 30, voiced: words / 2, longPauses: 0, confidence });
const six = { relevance: 6, grammar: 6, vocabulary: 6, coherence: 6, comments: { relevance: "x", grammar: "x", vocabulary: "x", coherence: "x" }, strengths: [], improvements: [], corrections: [] };
describe("speaking", () => {
  it("scores 0 for silence without asking the model", async () => {
    expect((await markSpeaking(speaking, { "S2.1": said(0) }, async () => { throw new Error("asked"); })).score).toBe(0);
  });
  it("caps minimal speech at 1 and a missing Part 3 at 2 for relevance and coherence", async () => {
    expect((await markSpeaking(speaking, { "S2.1": said(20) }, reply(six))).score).toBe(5);
    const noTalk = await markSpeaking(speaking, Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`S2.${i}`, said(50)])), reply(six));
    expect(noTalk.criteria).toMatchObject({ relevance: 2, coherence: 2, grammar: 6 });
    const full = await markSpeaking(speaking, { "S2.1": said(100), "S3.1": said(120) }, reply(six));
    expect(full).toMatchObject({ score: 30, wpm: 120 });
  });
  it("estimates pronunciation from recognition confidence", () => {
    expect([0.95, 0.78, 0.7, 0.6, 0.5, 0.2].map(pronunciationMark)).toEqual([6, 5, 4, 3, 2, 1]);
  });
});

describe("recordings", () => {
  const rate = 48_000, tone = (secs: number, amp: number) => Float32Array.from({ length: rate * secs }, (_, i) => amp * Math.sin((i * 2 * Math.PI * 220) / rate));
  const join = (...p: Float32Array[]) => { const a = new Float32Array(p.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of p) { a.set(x, o); o += x.length; } return a; };
  it("writes 16 kHz mono WAV and measures speech and pauses", () => {
    const wav = encodeWav(join(tone(1, 0), tone(2, 0.4), tone(1.5, 0), tone(1, 0.4), tone(0.5, 0)), rate);
    expect(isWav(wav)).toBe(true);
    expect(wav.length).toBe(44 + 6 * 16_000 * 2);
    const m = measure(wav);
    expect(m.seconds).toBe(6);
    expect(m.voiced).toBeCloseTo(3, 0);
    expect(m.longPauses).toBe(1);
  });
  it("finds no speech in silence and rejects other files", () => {
    expect(measure(encodeWav(tone(3, 0.0005), rate)).voiced).toBeLessThan(0.6);
    expect(isWav(new TextEncoder().encode("<html>".repeat(20)))).toBe(false);
  });
});

it("plays every listening recording twice", () => {
  const c = { part1: Array.from({ length: 10 }, (_, i) => ({ n: i + 1, type: "gap", q: "", audio: `l1-${i}` })), part2: { audioA: "a", audioB: "b" }, part3: { audio: "c" } } as unknown as ListeningContent;
  const plays = listeningSteps(c).flatMap((s) => (s.kind === "play" ? [s.audio] : []));
  expect(plays).toHaveLength(26);
  expect(new Set(plays).size).toBe(13);
});

describe("recordings", () => {
  it("are offered for 90 days, then reported as deleted", () => {
    const done = "2026-12-24T10:00:00Z", day = 86_400_000, t = Date.parse(done);
    expect(RECORDING_DAYS).toBe(90);
    expect(recordingsDeleted(done, t + 90 * day - 1)).toBe(false);
    expect(recordingsDeleted(done, t + 90 * day)).toBe(true);
  });
});
