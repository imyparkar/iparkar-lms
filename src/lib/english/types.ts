/** Shared by the browser and the server. Nothing here reveals an answer. */
export const SECTIONS = ["speaking", "listening", "reading", "writing"] as const;
export type Section = (typeof SECTIONS)[number];
export const SECTION_LABEL: Record<Section, string> = { speaking: "Speaking", listening: "Listening", reading: "Reading", writing: "Writing" };

export type Question =
  | { n: number; type: "mcq"; q: string; options: string[] }
  | { n: number; type: "gap"; q: string }
  | { n: number; type: "tfng"; q: string }
  | { n: number; type: "match"; q: string };

export type SpeakingContent = {
  part1: { q: string; audio: string }[];
  part2: { topic: string; questions: { q: string; audio: string }[] }[];
  part3: { title: string; intro: string; prompts: string[] };
};
export type ListeningContent = {
  part1: (Question & { audio: string })[];
  part2: { intro: string; audioA: string; audioB: string; questions: Question[] };
  part3: { intro: string; title: string; audio: string; groups: { heading: string; questions: Question[] }[] };
};
export type ReadingText = { title: string; kind: string; text: string };
export type ReadingContent = {
  part1: (ReadingText & { questions: Question[] })[];
  part2: ReadingText & { questions: Question[] };
  part3: { kind: string; paras: string[]; questions: Question[] };
};
export type WritingTask = { id: "W1" | "W2"; min: number; max: number; minutes: number; prompt: string; instruction: string; lead: string; bullets: string[] };
export type WritingContent = { tasks: WritingTask[] };
export type TestContent = { speaking: SpeakingContent; listening: ListeningContent; reading: ReadingContent; writing: WritingContent };

/** answer: the option's index for choices, or every accepted spelling for a gap. */
export type KeyItem = { answer: number | string[]; why: string };
export type AnswerKey = {
  listening: KeyItem[]; reading: KeyItem[];
  scripts: { title: string; audio: string[]; turns: { who: string; text: string }[] }[];
  models: Record<"W1" | "W2", string>;
};

/** deadline_at is null while a practice module's timer is off. */
export type SectionState = { started_at: string; deadline_at: string | null; finished_at: string | null };
export type AttemptState = {
  id: string; status: "in_progress" | "marking" | "complete"; test: string; title: string; now: string;
  /** The skill being practised, or null in a full test. Only a module can have its timer off. */
  module: Section | null; timed: boolean;
  sections: Partial<Record<Section, SectionState>>;
  open: Section | null; content: TestContent[Section] | null; answers: Record<string, string>;
};

export type Grade = "Pass with Merit" | "Pass" | "Fail";
export type Correction = { original: string; better: string; why: string };
export type Transcript = { text: string; words: number; seconds: number; voiced: number; longPauses: number; confidence: number | null };
export type ObjectiveMarks = { score: number; correct: boolean[] };
export type WritingPartMarks = { words: number; criteria: { response: number; grammar: number; vocabulary: number }; comments: Record<string, string>; strengths: string[]; improvements: string[]; corrections: Correction[] };
export type SpeakingMarks = {
  score: number; criteria: { relevance: number; grammar: number; vocabulary: number; pronunciation: number; coherence: number };
  comments: Record<string, string>; strengths: string[]; improvements: string[]; corrections: Correction[]; wpm: number | null;
};
export type Marks = { listening?: ObjectiveMarks; reading?: ObjectiveMarks; writing?: { score: number; parts: Record<"W1" | "W2", WritingPartMarks> }; speaking?: SpeakingMarks };
export type Result = { grade: Grade; total: number; components: Record<Section, { score: number; grade: Grade }> };
export type ModuleResult = { grade: Grade; total: number };

export const TFNG = ["True", "False", "Not given"] as const;
export const audioUrl = (test: string, name: string) => `/english/${test}/${name}.mp3`;
export const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
export const allQuestions = (c: Partial<TestContent>): { listening: Question[]; reading: Question[] } => ({
  listening: c.listening ? [...c.listening.part1, ...c.listening.part2.questions, ...c.listening.part3.groups.flatMap((g) => g.questions)] : [],
  reading: c.reading ? [...c.reading.part1.flatMap((t) => t.questions), ...c.reading.part2.questions, ...c.reading.part3.questions] : [],
});

/** Speaking recordings are deleted by a lifecycle rule on the R2 bucket (docs/ENGLISH-TESTS.md). Keep this number equal to the rule. */
export const RECORDING_DAYS = 90;
export const recordingsDeleted = (completedAt: string, now = Date.now()) => now - Date.parse(completedAt) >= RECORDING_DAYS * 86_400_000;
