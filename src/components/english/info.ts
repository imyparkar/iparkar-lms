import type { Section } from "@/lib/english/types";

/** What the timer changes in a practice module. */
export const TIMER_INFO: Record<Section, { on: string; off: string }> = {
  speaking: { on: "Exam timing: 30 to 40 seconds for each answer, and one minute to prepare your talk.", off: "Read each question, hear it again and start when you’re ready. An answer can last up to one minute, and the talk up to five." },
  listening: { on: "Exam timing: every recording plays twice by itself, with a short time to check.", off: "Play, pause and repeat each recording as often as you like." },
  reading: { on: "75 minutes for all three parts, as in the exam.", off: "Take as long as you like." },
  writing: { on: "60 minutes for both parts, as in the exam.", off: "Take as long as you like." },
};
/** What a module contains, without the exam's rules, which depend on the timer. */
export const MODULE_LINES: Record<Section, string[]> = {
  speaking: ["Part 1: five short questions about you (not marked).", "Part 2: ten questions on two topics.", "Part 3: read a role card, prepare, then talk for up to five minutes.", "You need a microphone and a quiet room."],
  listening: ["Part 1: ten short recordings, one question each.", "Part 2: a conversation or an interview, ten questions.", "Part 3: a talk, ten gaps to fill."],
  reading: ["Part 1: five short texts, two questions each.", "Part 2: an information text, ten questions.", "Part 3: a longer article, ten questions."],
  writing: ["Part 1: an email or a post of 100 to 140 words.", "Part 2: a discussion of 150 to 200 words.", "The box stops at the word limit."],
};
export const MODULE_SUMMARY: Record<Section, string> = {
  speaking: "Answer ten questions on two topics, then give a talk. You need a microphone.",
  listening: "Ten short recordings, a conversation and a talk, with 30 questions.",
  reading: "Five short texts, an information text and an article, with 30 questions.",
  writing: "An email or post, and a discussion.",
};

export const SECTION_INFO: Record<Section, { time: string; summary: string; lines: string[] }> = {
  speaking: { time: "About 15 minutes", summary: "Ten questions on two topics, then a talk of up to five minutes.", lines: ["Part 1: five short questions about you (not marked).", "Part 2: ten questions on two topics. You hear each question once and speak after the beep.", "Part 3: read a role card for one minute, then talk for up to five minutes.", "You need a microphone and a quiet room."] },
  listening: { time: "About 40 minutes", summary: "Ten short recordings, a conversation and a talk. You hear everything twice.", lines: ["Part 1: ten short recordings, one question each.", "Part 2: a conversation, ten questions.", "Part 3: a talk, ten gaps to fill.", "You hear every recording twice. Headphones help."] },
  reading: { time: "75 minutes", summary: "Five short texts, an information text and an article.", lines: ["Part 1: five short texts, two questions each.", "Part 2: an information text, ten questions.", "Part 3: a longer article, ten questions.", "You can’t go back to a part after you leave it."] },
  writing: { time: "60 minutes", summary: "An email of 100 to 140 words and a discussion of 150 to 200 words.", lines: ["Part 1: an email of 100 to 140 words.", "Part 2: a discussion of 150 to 200 words.", "You can move between the two parts.", "The box stops at the word limit."] },
};
