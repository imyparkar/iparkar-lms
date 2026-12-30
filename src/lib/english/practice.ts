import type { Grade, Section } from "./types";

/** Rows of english_my_practice. */
export type ModuleAttempt = {
  id: string; section: Section; timed: boolean; status: "in_progress" | "marking" | "complete";
  started_at: string; completed_at: string | null; grade: Grade | null; total: number | null;
};
export type PracticeSet = { code: string; title: string; status: string; attempts: ModuleAttempt[] };
