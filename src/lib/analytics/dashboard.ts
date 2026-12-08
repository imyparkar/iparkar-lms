/**
 * Learner-dashboard analytics: pure functions over RPC results, so the rules are
 * unit-testable and the components only present them.
 *
 * Bands are iParkar study indicators (admin-configurable in
 * app_settings.study_indicators), NOT official examination passing standards.
 * Scores from different courses are never combined here.
 */
import type { CourseAnalytics, ExamMode, MyCourse } from "@/lib/types";
import type { MyStudyCourse, ProgressStatus } from "@/lib/study/types";
import { courseSlug } from "@/lib/study/types";

export type DashboardIndicators = { strong: number; good: number; developing: number; min_questions: number };
export type Band = "strong" | "good" | "developing" | "needs";
export type Classification = Band | "insufficient" | "no-data";

export const BAND_ORDER: Band[] = ["strong", "good", "developing", "needs"];
export const BAND_LABEL: Record<Classification, string> = {
  strong: "Strong",
  good: "Good",
  developing: "Developing",
  needs: "Needs improvement",
  insufficient: "Not enough data yet",
  "no-data": "Not attempted",
};

/** Read the configured indicators; `good` is optional in the setting and defaults to 70 (clamped between the other two). */
export function dashboardIndicators(ind: Partial<DashboardIndicators> | null | undefined): DashboardIndicators {
  const strong = Number(ind?.strong ?? 80);
  const developing = Number(ind?.developing ?? 60);
  const good = Math.min(strong, Math.max(developing, Number(ind?.good ?? 70)));
  return { strong, good, developing, min_questions: Number(ind?.min_questions ?? 20) };
}

/** Band for one score (an attempt's score or an accuracy). */
export function bandFor(pct: number, ind: DashboardIndicators): Band {
  if (pct >= ind.strong) return "strong";
  if (pct >= ind.good) return "good";
  if (pct >= ind.developing) return "developing";
  return "needs";
}

/** Classification for an aggregate (domain), honouring the minimum sample. */
export function classify(pct: number | null | undefined, total: number, ind: DashboardIndicators): Classification {
  if (pct == null || total === 0) return "no-data";
  if (total < ind.min_questions) return "insufficient";
  return bandFor(Number(pct), ind);
}

// ---------- learning progress (study courses) ----------

export type CourseProgress = {
  code: string; title: string; done: number; total: number; pct: number; status: ProgressStatus;
  hasAccess: boolean; continueHref: string; overviewHref: string; lastActivity: string | null;
};

export function courseProgress(c: MyStudyCourse): CourseProgress {
  const done = c.progress.completed_chapters, total = c.progress.required_chapters;
  const status: ProgressStatus = c.completed_at || (total > 0 && done >= total) ? "completed" : done > 0 || c.resume ? "in_progress" : "not_started";
  const slug = courseSlug(c.code);
  const continueHref = c.resume ? `/study/${slug}/${c.resume.chapter}${c.resume.section ? `?s=${c.resume.section}` : ""}` : `/study/${slug}/1.1`;
  return {
    code: c.code, title: c.title, done, total, pct: total ? Math.round((done / total) * 100) : 0, status,
    hasAccess: c.access.has_access, continueHref, overviewHref: `/learn/${slug}`, lastActivity: c.last_activity_at,
  };
}

// ---------- KPIs ----------

export type Kpis = {
  coursesEnrolled: number; studyCourses: number; examPackages: number;
  coursesCompleted: number;
  chaptersDone: number; chaptersRequired: number; progressPct: number | null;
};

export function computeKpis(study: CourseProgress[], examPackages: MyCourse[]): Kpis {
  const active = study.filter((c) => c.hasAccess || c.status === "completed");
  const chaptersDone = active.reduce((s, c) => s + c.done, 0);
  const chaptersRequired = active.reduce((s, c) => s + c.total, 0);
  const packages = examPackages.filter((c) => c.has_access).length;
  return {
    coursesEnrolled: active.length + packages, studyCourses: active.length, examPackages: packages,
    coursesCompleted: study.filter((c) => c.status === "completed").length,
    chaptersDone, chaptersRequired,
    progressPct: chaptersRequired ? Math.round((chaptersDone / chaptersRequired) * 100) : null,
  };
}

// ---------- examination results ----------

/** Finalized attempts of one course split into bands by score. */
export function resultDistribution(history: CourseAnalytics["history"], ind: DashboardIndicators) {
  const done = history.filter((h) => h.status !== "in_progress" && h.score_pct != null);
  const counts: Record<Band, number> = { strong: 0, good: 0, developing: 0, needs: 0 };
  done.forEach((h) => counts[bandFor(Number(h.score_pct), ind)]++);
  return { total: done.length, counts };
}

export type TrendPoint = { attempt_id: string; submitted_at: string; score_pct: number; mode: ExamMode };

export function trendDirection(scores: number[]): "up" | "down" | "flat" | "insufficient" {
  if (scores.length < 3) return "insufficient";
  const half = Math.floor(scores.length / 2);
  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const delta = avg(scores.slice(half)) - avg(scores.slice(0, half));
  return delta > 3 ? "up" : delta < -3 ? "down" : "flat";
}

// ---------- strengths and improvement areas ----------

export type DomainRow = CourseAnalytics["domains"][number];
export type DomainInsight = DomainRow & { classification: Classification; note: string };

/**
 * Strengths: enough questions, overall Strong, and recent accuracy not below Good.
 * Improvement areas: enough questions and below Good overall, or Strong/Good overall
 * but the last three attempts dropped below Developing (inconsistent).
 * Domains under the minimum sample are returned separately, never classified.
 */
export function strengthsAndGaps(domains: DomainRow[], ind: DashboardIndicators) {
  const strengths: DomainInsight[] = [], gaps: DomainInsight[] = [], insufficient: DomainInsight[] = [];
  for (const d of domains) {
    const c = classify(d.pct, d.total, ind);
    if (c === "no-data") continue;
    if (c === "insufficient") { insufficient.push({ ...d, classification: c, note: `${d.total} of ${ind.min_questions} questions needed` }); continue; }
    const recent = d.recent_pct == null ? null : Number(d.recent_pct);
    if (c === "strong" && (recent == null || recent >= ind.good)) strengths.push({ ...d, classification: c, note: "Keep it fresh with mixed exams" });
    else if (c === "developing" || c === "needs") gaps.push({ ...d, classification: c, note: c === "needs" ? "Review the chapter, then take a domain exam" : "Review missed explanations, then retake a domain exam" });
    else if (recent != null && recent < ind.developing) gaps.push({ ...d, classification: c, note: `Recent accuracy fell to ${recent}%; revisit this domain` });
  }
  strengths.sort((a, b) => Number(b.pct) - Number(a.pct));
  // weakest first; ties → heavier blueprint weight first
  gaps.sort((a, b) => Number(a.pct) - Number(b.pct) || Number(b.weight) - Number(a.weight));
  return { strengths, gaps, insufficient };
}

// ---------- recommended next actions ----------

export type Action = { id: string; title: string; detail: string; href: string; cta: string };

export function recommendedActions(input: {
  study: CourseProgress[];
  activeAttempt: { id: string; code: string } | null;
  course: { code: string } | null;
  analytics: CourseAnalytics | null;
  ind: DashboardIndicators;
}): Action[] {
  const out: Action[] = [];
  const { study, activeAttempt, course, analytics, ind } = input;
  if (activeAttempt) out.push({ id: "resume", title: `Finish your ${activeAttempt.code} exam`, detail: "Your timer keeps running on the server.", href: `/exam/${activeAttempt.id}`, cta: "Resume exam" });
  const unfinished = study.filter((c) => c.hasAccess && c.status === "in_progress").sort((a, b) => (b.lastActivity ?? "").localeCompare(a.lastActivity ?? ""))[0];
  if (unfinished) out.push({ id: "continue", title: `Continue ${unfinished.code}`, detail: `${unfinished.done} of ${unfinished.total} chapters completed.`, href: unfinished.continueHref, cta: "Continue course" });
  if (course && analytics) {
    const { gaps } = strengthsAndGaps(analytics.domains, ind);
    const weakest = gaps[0];
    if (weakest) out.push({ id: "weak", title: `Review ${weakest.code} · ${weakest.name}`, detail: `${weakest.pct}% across ${weakest.total} questions. A domain exam will show whether revision is working.`, href: `/courses/${course.code}`, cta: "Practise this domain" });
    const lastReviewable = analytics.history.find((h) => h.status !== "in_progress" && h.review_available && h.correct != null && h.correct < h.question_count);
    if (lastReviewable) out.push({ id: "review", title: "Revisit incorrect answers", detail: `Your latest ${course.code} exam has ${lastReviewable.question_count - (lastReviewable.correct ?? 0)} questions to review.`, href: `/results/${lastReviewable.attempt_id}`, cta: "Review answers" });
    if (!activeAttempt) {
      const done = analytics.summary.completed;
      out.push(done === 0
        ? { id: "first", title: `Take your first ${course.code} exam`, detail: "A 20-question set gives you a quick baseline.", href: `/courses/${course.code}`, cta: "Start practice exam" }
        : { id: "mixed", title: `Take another ${course.code} practice exam`, detail: "A full mixed exam tests every domain in blueprint proportions.", href: `/courses/${course.code}`, cta: "Start practice exam" });
    }
  }
  if (!out.length) out.push({ id: "browse", title: "Start learning", detail: "Choose a self-paced study course or a practice-exam package.", href: "/learn", cta: "Browse courses" });
  return out.slice(0, 4);
}

// ---------- formatting ----------

export function fmtMinutes(seconds: number | null | undefined) {
  if (seconds == null) return "—";
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}
