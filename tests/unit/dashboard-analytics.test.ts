import { describe, expect, it } from "vitest";
import {
  bandFor, classify, computeKpis, courseProgress, dashboardIndicators, recommendedActions, resultDistribution, strengthsAndGaps, trendDirection,
  type CourseProgress,
} from "@/lib/analytics/dashboard";
import type { CourseAnalytics, MyCourse } from "@/lib/types";
import type { MyStudyCourse } from "@/lib/study/types";

const ind = dashboardIndicators({ strong: 80, developing: 60, min_questions: 20 });

const study = (over: Partial<MyStudyCourse> & { done: number; total: number }): MyStudyCourse => ({
  code: "ASP", title: "ASP course", version: "1", version_status: "published", is_pilot: false, enrolled_at: "2026-11-01T00:00:00Z",
  last_activity_at: null, completed_at: null,
  access: { has_access: true, source: "purchase", expires_at: null, trial_started_at: null, days_left: null, trial_days: null, access_days: null, price_label: null },
  progress: { required_chapters: over.total, completed_chapters: over.done, domains_total: 0, domains_completed: 0, domains: [] },
  resume: null, recent: [], bookmarks: [], ...over,
});

const domain = (code: string, total: number, correct: number, recent: number | null = null, weight = 10) => ({
  domain_id: code, code, number: 1, name: `Domain ${code}`, weight, total, correct,
  pct: total ? Math.round((correct * 1000) / total) / 10 : null, attempts: 2, recent_pct: recent,
});

describe("dashboard indicators and bands", () => {
  it("defaults Good to 70 and keeps it between developing and strong", () => {
    expect(ind).toEqual({ strong: 80, good: 70, developing: 60, min_questions: 20 });
    expect(dashboardIndicators({ strong: 75, developing: 65, good: 90 }).good).toBe(75);
    expect(dashboardIndicators(null).strong).toBe(80);
  });
  it("maps scores to the four bands at the boundaries", () => {
    expect([100, 80, 79.9, 70, 69.9, 60, 59.9, 0].map((p) => bandFor(p, ind)))
      .toEqual(["strong", "strong", "good", "good", "developing", "developing", "needs", "needs"]);
  });
  it("never classifies a domain on too few questions", () => {
    expect(classify(100, 2, ind)).toBe("insufficient");
    expect(classify(null, 0, ind)).toBe("no-data");
    expect(classify(55, 20, ind)).toBe("needs");
  });
});

describe("learning progress and KPIs", () => {
  it("derives status from recorded chapters, not guesses", () => {
    expect(courseProgress(study({ done: 0, total: 10 })).status).toBe("not_started");
    expect(courseProgress(study({ done: 3, total: 10 })).status).toBe("in_progress");
    expect(courseProgress(study({ done: 10, total: 10 })).status).toBe("completed");
    expect(courseProgress(study({ done: 3, total: 10 })).pct).toBe(30);
  });
  it("sums chapters across courses and keeps exam packages separate", () => {
    const s: CourseProgress[] = [courseProgress(study({ done: 5, total: 10 })), courseProgress(study({ code: "CSP", done: 20, total: 20, completed_at: "2026-12-01T00:00:00Z" }))];
    const pkgs = [{ has_access: true }, { has_access: false }] as MyCourse[];
    expect(computeKpis(s, pkgs)).toMatchObject({ coursesEnrolled: 3, studyCourses: 2, examPackages: 1, coursesCompleted: 1, chaptersDone: 25, chaptersRequired: 30, progressPct: 83 });
    expect(computeKpis([], []).progressPct).toBeNull();
  });
});

describe("examination analytics", () => {
  it("counts only finalized attempts in the distribution", () => {
    const h = [
      { status: "submitted", score_pct: 85 }, { status: "expired", score_pct: 72 }, { status: "submitted", score_pct: 40 },
      { status: "in_progress", score_pct: null },
    ] as CourseAnalytics["history"];
    expect(resultDistribution(h, ind)).toEqual({ total: 3, counts: { strong: 1, good: 1, developing: 0, needs: 1 } });
  });
  it("needs three attempts before calling a direction", () => {
    expect(trendDirection([50, 60])).toBe("insufficient");
    expect(trendDirection([50, 60, 70, 80])).toBe("up");
    expect(trendDirection([80, 79, 81])).toBe("flat");
  });
  it("separates strengths, gaps (weakest first) and insufficient data", () => {
    const r = strengthsAndGaps([
      domain("D1", 40, 36, 85), domain("D2", 40, 22), domain("D3", 40, 26), domain("D4", 5, 5), domain("D5", 0, 0),
      domain("D6", 40, 34, 50), // strong overall but dropped recently → inconsistent
    ], ind);
    expect(r.strengths.map((d) => d.code)).toEqual(["D1"]);
    expect(r.gaps.map((d) => d.code)).toEqual(["D2", "D3", "D6"]);
    expect(r.insufficient.map((d) => d.code)).toEqual(["D4"]);
  });
});

describe("recommended actions", () => {
  it("links only to real next steps from the learner's data", () => {
    const analytics = {
      summary: { completed: 2 }, domains: [domain("D2", 40, 20)],
      history: [{ attempt_id: "a1", status: "submitted", review_available: true, correct: 15, question_count: 20 }],
    } as unknown as CourseAnalytics;
    const acts = recommendedActions({
      study: [courseProgress(study({ done: 3, total: 10, resume: { chapter: "2.1", chapter_title: "x", section: null } }))],
      activeAttempt: null, course: { code: "ASP" }, analytics, ind,
    });
    expect(acts.map((a) => a.id)).toEqual(["continue", "weak", "review", "mixed"]);
    expect(acts.find((a) => a.id === "review")!.href).toBe("/results/a1");
    expect(acts.find((a) => a.id === "continue")!.href).toBe("/study/asp/2.1");
  });
  it("falls back to browsing when there is nothing yet", () => {
    expect(recommendedActions({ study: [], activeAttempt: null, course: null, analytics: null, ind }).map((a) => a.id)).toEqual(["browse"]);
  });
});
