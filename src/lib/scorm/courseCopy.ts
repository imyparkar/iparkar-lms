/**
 * Wording on the free-course page (/free/<course>) that differs per course.
 * SAT keeps its original text (the default); the occupational hygiene course is one long SCORM module
 * with its own final assessment, so it needs its own lines.
 */
export type FreeCourseCopy = {
  /** Short line on the My learning card. */
  card: (modules: number) => string;
  meta: (modules: number, minutes: number) => string;
  how: string[];
  modulesHeading: string;
  unlock: (hours: number, done: number, total: number) => string;
  disclaimer: string;
};

const SAT_COPY: FreeCourseCopy = {
  card: (n) => `${n} modules`,
  meta: (n, minutes) => `${n} modules · about ${Math.round(minutes / 5) * 5} minutes in total · free with your iParkar account`,
  how: [
    "Work through the modules in order — each takes 15 to 25 minutes.",
    "Every module ends with knowledge checks. Score 80% or more to pass it.",
    "Your place is saved automatically, so you can stop and pick up again on any device.",
  ],
  modulesHeading: "Modules",
  unlock: (hours, done, total) =>
    `Pass all ${total} modules, scoring 80% or more in each module's knowledge checks, to unlock your certificate: ` +
    `${hours} contact hours (${hours / 10} CEU), self-paced online, with a QR code anyone can use to verify it. You've passed ${done} of ${total}.`,
  disclaimer:
    "This free course is general professional development. The certificate of completion is issued by iParkar Learning and its contact hours and CEU are provider-issued; it isn't a certification and doesn't count towards any BCSP credential.",
};

const COPY: Record<string, FreeCourseCopy> = {
  ohf: {
    card: () => "6 units · final assessment · certificate",
    meta: () => "6 units and a final assessment · about 30 hours of guided study · free with your iParkar account",
    how: [
      "Study the six units at your own pace and in any order: lessons, short videos, interactive cards, a knowledge check and a reflective account in each unit.",
      "When every unit is complete, the 40-question final assessment unlocks. Score 60% or more to pass.",
      "Your place is saved automatically, so you can stop and pick up again on any device.",
    ],
    modulesHeading: "Course",
    unlock: (hours) =>
      `Complete all six units and pass the final assessment (60% or more) to unlock your certificate: ` +
      `${hours} contact hours (${hours / 10} CEU), self-paced online, with a QR code anyone can use to verify it.`,
    disclaimer:
      "This free course is general professional development in occupational hygiene. The certificate of completion is issued by iParkar Learning and its contact hours and CEU are provider-issued; it isn't a qualification and isn't awarded or endorsed by any professional or awarding body.",
  },
};

export function freeCourseCopy(code: string): FreeCourseCopy {
  return COPY[code.toLowerCase()] ?? SAT_COPY;
}
