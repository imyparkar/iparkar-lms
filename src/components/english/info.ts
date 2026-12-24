import type { Section } from "@/lib/english/types";

export const SECTION_INFO: Record<Section, { time: string; summary: string; lines: string[] }> = {
  speaking: { time: "About 15 minutes", summary: "Ten questions on two topics, then a talk of up to five minutes.", lines: ["Part 1: five short questions about you (not marked).", "Part 2: ten questions on two topics. You hear each question once and speak after the beep.", "Part 3: read a role card for one minute, then talk for up to five minutes.", "You need a microphone and a quiet room."] },
  listening: { time: "About 40 minutes", summary: "Ten short recordings, a conversation and a talk. You hear everything twice.", lines: ["Part 1: ten short recordings, one question each.", "Part 2: a conversation, ten questions.", "Part 3: a talk, ten gaps to fill.", "You hear every recording twice. Headphones help."] },
  reading: { time: "75 minutes", summary: "Five short texts, an information text and an article.", lines: ["Part 1: five short texts, two questions each.", "Part 2: an information text, ten questions.", "Part 3: a longer article, ten questions.", "You can’t go back to a part after you leave it."] },
  writing: { time: "60 minutes", summary: "An email of 100 to 140 words and a discussion of 150 to 200 words.", lines: ["Part 1: an email of 100 to 140 words.", "Part 2: a discussion of 150 to 200 words.", "You can move between the two parts.", "The box stops at the word limit."] },
};
