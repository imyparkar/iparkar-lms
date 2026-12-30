import { SECTIONS, type Grade, type KeyItem, type Marks, type ModuleResult, type ObjectiveMarks, type Result, type Section } from "./types";

/**
 * Practice thresholds out of 30. PSI does not publish its B2 pass marks, so these are iParkar's own:
 * 18 (60%) to pass and 24 (80%) for merit. The results page says so.
 */
export const PASS_MARK = 18;
export const MERIT_MARK = 24;

/** Spelling must be right; capitals, punctuation, hyphens and a leading article don't matter. */
export const normalise = (s: string) =>
  s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim().replace(/^(a|an|the) (?=.)/, "");

export function isCorrect(key: KeyItem, given: string | null | undefined): boolean {
  if (!given?.trim()) return false;
  if (Array.isArray(key.answer)) return key.answer.some((a) => normalise(a) === normalise(given));
  return given === String(key.answer);
}

export function scoreObjective(prefix: "L" | "R", key: KeyItem[], responses: Record<string, { value?: string | null }>): ObjectiveMarks {
  const correct = key.map((k, i) => isCorrect(k, responses[`${prefix}${i + 1}`]?.value));
  return { score: correct.filter(Boolean).length, correct };
}

export const gradeFor = (score: number): Grade => (score >= MERIT_MARK ? "Pass with Merit" : score >= PASS_MARK ? "Pass" : "Fail");

export const moduleResult = (score: number): ModuleResult => ({ total: score, grade: gradeFor(score) });

/** Overall: every component must pass; merit overall needs merit in all four (specification, "Results"). */
export function buildResult(m: Required<Marks>): Result {
  const components = Object.fromEntries(SECTIONS.map((s) => [s, { score: m[s].score, grade: gradeFor(m[s].score) }])) as Result["components"];
  const grades = SECTIONS.map((s: Section) => components[s].grade);
  return {
    components,
    total: SECTIONS.reduce((t, s) => t + components[s].score, 0),
    grade: grades.includes("Fail") ? "Fail" : grades.every((g) => g === "Pass with Merit") ? "Pass with Merit" : "Pass",
  };
}
