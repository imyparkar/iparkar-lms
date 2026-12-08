-- ============================================================================
-- Learner dashboard (redesign): two read-only analytics RPCs.
--
-- * get_dashboard_overview()           one call for the cross-course parts of the
--                                      dashboard: recent attempts with question
--                                      count / duration / result, weekly activity,
--                                      study time and attempt counts per course.
-- * get_domain_history(course, domain) per-attempt accuracy in ONE domain of ONE
--                                      course on its current blueprint, for the
--                                      domain drill-down.
--
-- No tables, no writes. Both are scoped to auth.uid(): a learner only ever sees
-- their own attempts and study progress. Scores are never averaged across
-- courses here; the course-scoped averages stay in get_course_analytics.
-- ============================================================================

create or replace function public.get_dashboard_overview(p_limit int default 10, p_weeks int default 12)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_weeks int := least(greatest(coalesce(p_weeks, 12), 1), 52);
  v_from date;
  v_recent jsonb; v_weekly jsonb; v_counts jsonb; v_study_seconds bigint;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_AUTHENTICATED');
  end if;
  -- ISO weeks (Monday start), oldest first, including the current week.
  v_from := date_trunc('week', now())::date - (v_weeks - 1) * 7;

  select coalesce(jsonb_agg(x order by x ->> 'started_at' desc), '[]'::jsonb) into v_recent from (
    select jsonb_build_object(
             'attempt_id', ea.id, 'course_code', c.code, 'course_name', c.name, 'mode', ea.mode,
             'domain_name', (select bd.domain_name from blueprint_domains bd
                              where bd.blueprint_id = ea.blueprint_id and bd.domain_id = ea.domain_id),
             'subject_area', ea.subject_area,
             'status', ea.status, 'finalized_reason', ea.finalized_reason,
             'awaiting_finalization', ea.status = 'in_progress' and ea.expires_at <= now(),
             'started_at', ea.started_at, 'submitted_at', ea.submitted_at,
             'question_count', ea.question_count, 'correct', ea.correct_count,
             'unanswered', ea.unanswered_count, 'score_pct', ea.score_pct,
             'time_used_seconds', ea.time_used_seconds) x
    from exam_attempts ea join courses c on c.id = ea.course_id
    where ea.user_id = v_uid
    order by ea.started_at desc
    limit least(greatest(coalesce(p_limit, 10), 1), 50)) s;

  -- Weekly activity. Exams and questions come from finalized attempts (by
  -- submitted_at); chapters from study chapter completions. Study time is not
  -- recorded per week, so it is not split by week here.
  select coalesce(jsonb_agg(jsonb_build_object(
           'week_start', w.week_start,
           'exams', coalesce(e.exams, 0),
           'questions', coalesce(e.questions, 0),
           'chapters', coalesce(ch.chapters, 0)) order by w.week_start), '[]'::jsonb)
    into v_weekly
  from (select (v_from + i * 7) as week_start from generate_series(0, v_weeks - 1) i) w
  left join (
    select date_trunc('week', submitted_at)::date wk, count(*) exams, sum(question_count) questions
    from exam_attempts
    where user_id = v_uid and status <> 'in_progress' and submitted_at >= v_from
    group by 1) e on e.wk = w.week_start
  left join (
    select date_trunc('week', cp.completed_at)::date wk, count(*) chapters
    from study_chapter_progress cp join study_enrollments se on se.id = cp.enrollment_id
    where se.user_id = v_uid and cp.completed_at >= v_from
    group by 1) ch on ch.wk = w.week_start;

  select coalesce(jsonb_object_agg(c.code, jsonb_build_object(
           'completed', x.completed, 'questions', x.questions)), '{}'::jsonb)
    into v_counts
  from (select course_id, count(*) completed, sum(question_count) questions from exam_attempts
        where user_id = v_uid and status <> 'in_progress' group by course_id) x
  join courses c on c.id = x.course_id;

  select coalesce(sum(cp.active_seconds), 0) into v_study_seconds
  from study_chapter_progress cp join study_enrollments se on se.id = cp.enrollment_id
  where se.user_id = v_uid and se.status = 'active';

  return jsonb_build_object('ok', true,
    'recent', v_recent,
    'weekly', v_weekly,
    'exams_by_course', v_counts,
    'exams_completed', (select count(*) from exam_attempts where user_id = v_uid and status <> 'in_progress'),
    'study_seconds', v_study_seconds);
end $$;

create or replace function public.get_domain_history(p_course uuid, p_domain uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_bp uuid;
  v_points jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_AUTHENTICATED');
  end if;
  select id into v_bp from blueprints where course_id = p_course and is_current;
  if v_bp is null or not exists (select 1 from blueprint_domains where blueprint_id = v_bp and domain_id = p_domain) then
    return jsonb_build_object('ok', false, 'error', 'INVALID_DOMAIN');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'attempt_id', ea.id, 'submitted_at', ea.submitted_at, 'mode', ea.mode,
           'total', dp.total, 'answered', dp.answered, 'correct', dp.correct, 'pct', dp.pct)
         order by ea.submitted_at), '[]'::jsonb)
    into v_points
  from domain_performance dp
  join exam_attempts ea on ea.id = dp.attempt_id
  where dp.user_id = v_uid and ea.user_id = v_uid and dp.course_id = p_course
    and dp.blueprint_id = v_bp and dp.domain_id = p_domain and ea.status <> 'in_progress';

  return jsonb_build_object('ok', true, 'blueprint_id', v_bp, 'points', v_points);
end $$;

revoke execute on function public.get_dashboard_overview(int, int) from public, anon;
revoke execute on function public.get_domain_history(uuid, uuid) from public, anon;
grant execute on function public.get_dashboard_overview(int, int) to authenticated;
grant execute on function public.get_domain_history(uuid, uuid) to authenticated;
