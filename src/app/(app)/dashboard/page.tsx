import Link from "next/link";
import { BookOpen, ClipboardCheck, Gauge, GraduationCap, TrendingUp } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import type { CourseAnalytics, DashboardOverview, MyCourse } from "@/lib/types";
import type { MyStudyCourse } from "@/lib/study/types";
import { fmtPct } from "@/lib/format";
import {
  computeKpis, courseProgress, dashboardIndicators, fmtMinutes, recommendedActions, resultDistribution, strengthsAndGaps,
} from "@/lib/analytics/dashboard";
import { Alert } from "@/components/ui/Alert";
import { HistoryTable } from "@/components/analytics/CourseAnalyticsPanel";
import { DashboardHeader, type PrimaryAction } from "@/components/dashboard/DashboardHeader";
import { KPICard, KPIRow } from "@/components/dashboard/KPICard";
import { LearningProgressSection } from "@/components/dashboard/LearningProgressSection";
import { ExaminationScoreTrend } from "@/components/dashboard/ExaminationScoreTrend";
import { ExaminationResultDistribution } from "@/components/dashboard/ExaminationResultDistribution";
import { AverageScoreIndicator } from "@/components/dashboard/AverageScoreIndicator";
import { DomainPerformanceChart } from "@/components/dashboard/DomainPerformanceChart";
import { StrengthsAndImprovements } from "@/components/dashboard/StrengthsAndImprovements";
import { RecentExaminationActivity } from "@/components/dashboard/RecentExaminationActivity";
import { LearningActivityChart } from "@/components/dashboard/LearningActivityChart";
import { RecommendedActions } from "@/components/dashboard/RecommendedActions";
import { EmptyState, Panel, SectionError, SectionHeading } from "@/components/dashboard/Primitives";

const PRICING_URL = "https://iparkar.com/practice-exams/";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kuwait" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ course?: string; password?: string }> }) {
  const { profile, supabase } = await requireUser();
  const sp = await searchParams;

  // Data retrieval. Every call is scoped to the signed-in learner by the database (auth.uid()).
  const [coursesRes, studyRes, overviewRes] = await Promise.all([
    supabase.rpc("get_my_courses"),
    supabase.rpc("get_my_study_courses"),
    supabase.rpc("get_dashboard_overview", { p_limit: 8, p_weeks: 12 }),
  ]);
  const coursesFailed = !!coursesRes.error || !Array.isArray(coursesRes.data);
  const studyFailed = !!studyRes.error || !Array.isArray(studyRes.data);
  const overview = !overviewRes.error && overviewRes.data?.ok ? (overviewRes.data as DashboardOverview) : null;

  // Exam packages the learner has, or had (so their history stays reachable).
  const courses = ((coursesFailed ? [] : coursesRes.data) as MyCourse[])
    .filter((c) => c.has_access || c.completed_attempts > 0 || c.active_attempt_id);
  const study = ((studyFailed ? [] : studyRes.data) as MyStudyCourse[]).map(courseProgress);
  const selected = courses.find((c) => c.code === sp.course?.toUpperCase())
    ?? courses.find((c) => c.has_access && c.completed_attempts > 0) ?? courses.find((c) => c.has_access) ?? courses[0] ?? null;
  const active = courses.find((c) => c.active_attempt_id);
  const ready = courses.find((c) => c.has_access && c.exams_enabled);

  let analytics: CourseAnalytics | null = null;
  let analyticsFailed = false;
  if (selected) {
    const { data, error } = await supabase.rpc("get_course_analytics", { p_course: selected.id, p_blueprint: null });
    if (!error && data?.ok) analytics = data as CourseAnalytics; else analyticsFailed = true;
  }

  // Analytics calculations (pure; see src/lib/analytics/dashboard.ts).
  const ind = dashboardIndicators(analytics?.indicators);
  const kpis = computeKpis(study, courses);
  const dist = analytics ? resultDistribution(analytics.history, ind) : null;
  const insights = analytics ? strengthsAndGaps(analytics.domains, ind) : null;
  const actions = recommendedActions({
    study, ind, analytics, course: selected,
    activeAttempt: active?.active_attempt_id ? { id: active.active_attempt_id, code: active.code } : null,
  });
  const unfinished = study.find((c) => c.hasAccess && c.status === "in_progress");
  const primary: PrimaryAction = active ? { href: `/exam/${active.active_attempt_id}`, label: `Resume ${active.code} exam` }
    : unfinished ? { href: unfinished.continueHref, label: `Continue ${unfinished.code}` }
    : ready ? { href: `/courses/${ready.code}`, label: "Start practice exam" } : null;
  const programmes = [
    ...study.filter((c) => c.hasAccess).map((c) => `${c.code} study course`),
    ...courses.filter((c) => c.has_access).map((c) => `${c.code} practice exams`),
  ];
  const byCourse = overview ? Object.entries(overview.exams_by_course) : [];

  return (
    <div className="space-y-10">
      {sp.password === "updated" && <Alert tone="success">Your password was updated.</Alert>}

      {/* 1. Welcome */}
      <DashboardHeader greeting={`${greeting()},`} name={profile.full_name || profile.username} programmes={programmes} action={primary} />

      {/* 2. KPIs */}
      <section aria-label="Key figures">
        <KPIRow>
          <KPICard icon={BookOpen} label="Courses enrolled" value={studyFailed || coursesFailed ? null : String(kpis.coursesEnrolled)}
            description={studyFailed || coursesFailed ? "Couldn’t load enrolments" : `${kpis.studyCourses} study course${kpis.studyCourses === 1 ? "" : "s"} · ${kpis.examPackages} exam package${kpis.examPackages === 1 ? "" : "s"}`} />
          <KPICard icon={GraduationCap} accent="green" label="Courses completed" value={studyFailed ? null : String(kpis.coursesCompleted)}
            description={studyFailed ? "Couldn’t load study progress" : kpis.studyCourses ? `of ${kpis.studyCourses} study course${kpis.studyCourses === 1 ? "" : "s"}` : "No study course started"} />
          <KPICard icon={TrendingUp} accent="blue" label="Learning progress" value={studyFailed ? null : kpis.progressPct == null ? null : `${kpis.progressPct}%`}
            description={studyFailed ? "Couldn’t load study progress" : kpis.chaptersRequired ? `${kpis.chaptersDone} of ${kpis.chaptersRequired} required chapters${overview?.study_seconds ? ` · ${fmtMinutes(overview.study_seconds)} studied` : ""}` : "Start a study course to track progress"} />
          <KPICard icon={ClipboardCheck} label="Exams completed" value={overview ? String(overview.exams_completed) : null}
            description={!overview ? "Couldn’t load exam activity" : byCourse.length ? byCourse.map(([code, v]) => `${code} ${v.completed}`).join(" · ") : "No exams completed yet"} />
          <KPICard icon={Gauge} accent="amber" label={selected ? `Average score · ${selected.code}` : "Average score"}
            value={analytics?.summary.average_score != null ? fmtPct(analytics.summary.average_score, 1) : null}
            description={analyticsFailed ? "Couldn’t load exam analytics" : !selected ? "No exam package yet" : analytics?.summary.completed ? `Across ${analytics.summary.completed} completed ${selected.code} exam${analytics.summary.completed === 1 ? "" : "s"} (current blueprint)` : `No completed ${selected.code} exams yet`} />
        </KPIRow>
      </section>

      {/* 3. Learning progress */}
      {studyFailed ? <SectionError what="your study progress" /> : <LearningProgressSection courses={study} />}

      {/* 4–7. Examination analytics, one course at a time */}
      <section aria-labelledby="exam-h" className="space-y-4">
        <SectionHeading id="exam-h" title="Examination performance"
          description={selected ? `${selected.name}. Each course is analysed on its own blueprint; results from different examinations are never combined.` : undefined}
          actions={courses.length > 1 ? (
            <nav aria-label="Choose examination" className="flex max-w-full gap-1 overflow-x-auto rounded-button border border-hairline bg-white p-1">
              {courses.map((c) => (
                <Link key={c.code} href={`/dashboard?course=${c.code}#exam-h`} scroll={false} aria-current={c.code === selected?.code ? "page" : undefined}
                  className={`whitespace-nowrap rounded-small px-3 py-1.5 text-body-sm font-medium transition-colors ${c.code === selected?.code ? "bg-midnight text-white" : "text-ink-54 hover:text-ink"}`}>
                  {c.code}
                </Link>
              ))}
            </nav>
          ) : undefined} />

        {coursesFailed ? <SectionError what="your exam packages" />
          : !selected ? (
            <EmptyState title="You don’t have a practice-exam package yet." action={{ href: PRICING_URL, label: "View practice exam packages", external: true }}>
              Practice exams follow each examination blueprint and give you domain-level feedback.
            </EmptyState>
          ) : analyticsFailed || !analytics || !dist || !insights ? <SectionError what={`your ${selected.code} exam analytics`} />
          : analytics.summary.completed === 0 ? (
            <EmptyState title={`No completed ${selected.code} exams yet`} action={{ href: `/courses/${selected.code}`, label: `Start a ${selected.code} practice exam` }}>
              Finish a practice exam and your score trend, domain competency and study priorities will appear here. A 20-question domain set is a quick way to get a baseline.
            </EmptyState>
          ) : (
            <>
              <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
                <Panel id="trend-h" title="Score trend" className="lg:col-span-2"
                  description={`Your last ${analytics.trend.length} completed ${selected.code} exams on the current blueprint, oldest to newest.`}>
                  <ExaminationScoreTrend points={analytics.trend} ind={ind} courseCode={selected.code} />
                </Panel>
                <div className="grid gap-4">
                  <Panel id="dist-h" title="Results by study band" description="Completed attempts. Practice exams have no pass mark.">
                    <ExaminationResultDistribution total={dist.total} counts={dist.counts} ind={ind} />
                  </Panel>
                  <Panel id="avg-h" title="Average score">
                    <AverageScoreIndicator average={analytics.summary.average_score} best={analytics.summary.best_score}
                      completed={analytics.summary.completed} ind={ind} courseCode={selected.code} />
                  </Panel>
                </div>
              </div>
              {analytics.attempts_on_other_blueprints > 0 && (
                <p className="text-caption font-normal text-slate">
                  {analytics.attempts_on_other_blueprints} earlier exam{analytics.attempts_on_other_blueprints === 1 ? " was" : "s were"} taken on a previous blueprint version. {analytics.attempts_on_other_blueprints === 1 ? "It is" : "They are"} in your history but not in these charts.
                </p>
              )}

              <Panel id="domains-h" title="Domain competency"
                description={<>Accuracy in each {selected.code} blueprint domain. Bands: Strong ≥ {ind.strong}%, Good {ind.good}–{ind.strong - 1}%, Developing {ind.developing}–{ind.good - 1}%, Needs improvement below {ind.developing}%. These are iParkar study indicators, not official passing standards; a domain is classified after {ind.min_questions} answered questions.</>}>
                <DomainPerformanceChart courseId={selected.id} courseCode={selected.code} domains={analytics.domains}
                  tasks={analytics.tasks} missed={analytics.missed_topics} ind={ind} />
              </Panel>
            </>
          )}
      </section>

      {/* 6. Trends in activity (cross-course counts only, never combined scores) */}
      <Panel id="activity-h" title="Learning activity" description="Exams completed, questions answered and study chapters completed each week, across all your courses.">
        {overview ? <LearningActivityChart weekly={overview.weekly} /> : <SectionError what="your weekly activity" />}
      </Panel>

      {/* 7. Strengths and improvement areas */}
      {selected && analytics && insights && analytics.summary.completed > 0 && (
        <section aria-labelledby="focus-h" className="space-y-4">
          <SectionHeading id="focus-h" title={`Strengths and improvement areas · ${selected.code}`} />
          <StrengthsAndImprovements {...insights} ind={ind} courseCode={selected.code} />
        </section>
      )}

      {/* 8. Recent examination activity */}
      <Panel id="recent-h" title="Recent examination activity" description="Your latest attempts across all courses, most recent first.">
        {!overview ? <SectionError what="your examination history" />
          : overview.recent.length === 0 ? <p className="text-body-sm text-graphite">No examination attempts yet.</p>
          : <RecentExaminationActivity attempts={overview.recent} ind={ind} />}
        {analytics && analytics.history.length > 0 && (
          <details className="group mt-5 border-t border-hairline pt-4">
            <summary className="cursor-pointer text-body-sm font-medium text-action">Full {selected?.code} history ({analytics.history.length})</summary>
            <div className="mt-4 [&_section]:border-0 [&_section]:p-0"><HistoryTable history={analytics.history} /></div>
          </details>
        )}
      </Panel>

      {/* 9. Recommended next actions */}
      <section aria-labelledby="next-h" className="space-y-4">
        <SectionHeading id="next-h" title="Recommended next steps" description="Based on your recorded progress and results." />
        <RecommendedActions actions={actions} />
      </section>
    </div>
  );
}
