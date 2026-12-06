-- =====================================================================
-- Free course: Foundations of Occupational Hygiene (owner request, 6 Dec 2026).
--
-- * One SCORM 1.2 module ("course"): six units (lessons, videos, knowledge checks, reflective accounts)
--   and a 40-question final assessment. The package reports 'passed' only once every unit is complete
--   and the final assessment is passed (60 %), so the existing certificate rule (every module passed)
--   is exactly "all units and assessments complete".
-- * Certificate of completion OHF: nordic-a4-landscape-v1, 30 contact hours (3.0 CEU, provider-issued),
--   signed Imran Parkar, CIH, CIT, Course director. Same claim / finalize / verify pipeline as SAT.
-- * suspend_data may now hold up to 64000 characters (the SCORM 2004 size) instead of 4096: this course
--   keeps the learner's six reflective accounts there. Existing packages are unaffected.
-- * scorm_modules.minutes may be up to 6000 (was 600): this one module is about 30 hours of study.
-- * Additive and re-runnable. Code 'ohf' (not 'ohbp', which was retired on 5 Dec 2026).
-- =====================================================================

-- ---------- larger suspend_data ----------
do $$
declare r record;
begin
  for r in select conname from pg_constraint
            where conrelid = 'public.scorm_attempts'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) ilike '%suspend_data%'
  loop
    execute format('alter table public.scorm_attempts drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.scorm_attempts add constraint scorm_attempts_suspend_data_check check (length(suspend_data) <= 64000);

create or replace function public.scorm_commit(p_course text, p_module text, p_data jsonb, p_finish boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare c scorm_courses; m scorm_modules; a scorm_attempts;
        v_status text; v_loc text; v_susp text; v_score numeric; v_sess interval; v_new_status text; v_was_done boolean;
begin
  c := public.scorm_open_course(p_course);
  if c.id is null then raise exception 'course_unavailable' using errcode = 'P0001'; end if;
  select * into m from scorm_modules where course_id = c.id and code = p_module;
  if m.id is null then raise exception 'module_not_found' using errcode = 'P0001'; end if;
  if jsonb_typeof(coalesce(p_data, '{}'::jsonb)) <> 'object' then raise exception 'invalid_data' using errcode = 'P0001'; end if;

  v_status := p_data->>'lesson_status';
  if v_status is not null and v_status not in ('passed', 'completed', 'failed', 'incomplete', 'browsed') then
    raise exception 'invalid_lesson_status' using errcode = 'P0001';
  end if;
  v_loc := p_data->>'lesson_location';
  if v_loc is not null and length(v_loc) > 255 then raise exception 'lesson_location_too_long' using errcode = 'P0001'; end if;
  v_susp := p_data->>'suspend_data';
  if v_susp is not null and length(v_susp) > 64000 then raise exception 'suspend_data_too_long' using errcode = 'P0001'; end if;
  if nullif(p_data->>'score_raw', '') is not null then
    if (p_data->>'score_raw') !~ '^\d{1,3}(\.\d{1,2})?$' then raise exception 'invalid_score' using errcode = 'P0001'; end if;
    v_score := (p_data->>'score_raw')::numeric;
    if v_score > 100 then raise exception 'invalid_score' using errcode = 'P0001'; end if;
  end if;
  if p_finish and p_data ? 'session_time' then
    v_sess := public.scorm_parse_timespan(p_data->>'session_time');
    if v_sess is null then raise exception 'invalid_session_time' using errcode = 'P0001'; end if;
    v_sess := least(v_sess, interval '12 hours');
  end if;

  select * into a from scorm_attempts where user_id = auth.uid() and module_id = m.id for update;
  if a.user_id is null then raise exception 'not_launched' using errcode = 'P0001'; end if;
  v_was_done := a.completed_at is not null;

  -- A finished module never goes back to unfinished; passed beats completed beats failed.
  v_new_status := case when v_status is null then a.lesson_status
                       when public.scorm_status_rank(v_status) >= public.scorm_status_rank(a.lesson_status) then v_status
                       when a.lesson_status in ('passed', 'completed') then a.lesson_status
                       else v_status end;

  update scorm_attempts set
    lesson_status   = v_new_status,
    lesson_location = coalesce(v_loc, lesson_location),
    suspend_data    = coalesce(v_susp, suspend_data),
    score_raw       = coalesce(v_score, score_raw),
    best_score      = greatest(best_score, v_score),
    total_time      = total_time + coalesce(v_sess, interval '0'),
    completed_at    = case when completed_at is null and v_new_status in ('passed', 'completed') then now() else completed_at end,
    updated_at      = now()
  where user_id = auth.uid() and module_id = m.id
  returning * into a;

  if not v_was_done and a.completed_at is not null then
    insert into audit_logs (actor_id, action, entity, entity_id, details)
    values (auth.uid(), 'scorm.module_completed', 'scorm_module', m.id::text,
            jsonb_build_object('course', c.code, 'module', m.code, 'status', v_new_status, 'score', a.score_raw));
  end if;

  return jsonb_build_object('ok', true, 'lesson_status', a.lesson_status, 'best_score', a.best_score);
end $$;

-- ---------- a module may be a whole course (up to 100 hours) ----------
alter table public.scorm_modules drop constraint if exists scorm_modules_minutes_check;
alter table public.scorm_modules add constraint scorm_modules_minutes_check check (minutes between 1 and 6000);

-- ---------- the course ----------
insert into public.scorm_courses (code, title, summary, access, status, sort_order)
values ('ohf', 'Foundations of Occupational Hygiene',
        'A free self-paced course in six units: what occupational hygiene is, how the body responds to hazards, chemical, physical and biological agents, exposure assessment and control, with short videos, interactive tools, knowledge checks, reflective accounts and a final assessment.',
        'signed_in', 'published', 20)
on conflict (code) do update set title = excluded.title, summary = excluded.summary;

insert into public.scorm_modules (course_id, code, title, summary, sort_order, mastery_score, minutes)
select c.id, 'course', 'Foundations of Occupational Hygiene: units 1–6 and final assessment',
       'Six units, then a 40-question final assessment that unlocks when every unit is complete. Score 60% or more to pass.',
       1, 60, 1800
  from public.scorm_courses c
 where c.code = 'ohf'
on conflict (course_id, code) do update
   set title = excluded.title, summary = excluded.summary, mastery_score = excluded.mastery_score, minutes = excluded.minutes;

-- ---------- its certificate ----------
insert into public.study_certificate_programs (course_code, template, certificate_title, short_title, hours, categories, wording,
                                               signatory_name, signatory_title, completion_rule, scorm_course_code)
values ('OHF', 'nordic-a4-landscape-v1', 'Foundations of Occupational Hygiene', 'Foundations of Occupational Hygiene', 30,
        '{}'::jsonb, 'hours', 'Imran Parkar, CIH, CIT', 'Course director, iParkar Learning', 'scorm', 'ohf')
on conflict (course_code) do update set template = excluded.template, certificate_title = excluded.certificate_title,
  short_title = excluded.short_title, hours = excluded.hours, signatory_name = excluded.signatory_name,
  signatory_title = excluded.signatory_title, completion_rule = excluded.completion_rule, scorm_course_code = excluded.scorm_course_code,
  updated_at = now();
