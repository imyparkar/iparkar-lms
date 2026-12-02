-- =====================================================================
-- iParkar LMS — chapter quizzes for self-paced study courses (shared; first used by CIH-SPS)
--
-- A quiz chapter (CIH-SPS: N.99) holds a pool of single-choice items. Each attempt draws
-- `items_per_attempt` items (CIH: 10 of at least 20), spread across the chapter objectives,
-- preferring items the learner did not see in the previous attempt, in a new random order.
-- The server scores the attempt; the best result is kept; retakes are unlimited. The chapter
-- can be finished only once an attempt reaches `pass_percent` (CIH: 70%).
--
-- Rules, as for every study activity:
--   * the pool and answer keys never reach the browser before an attempt; only the drawn items'
--     prompts and options do, and keys are revealed only in the submitted attempt's review;
--   * every learner call derives the learner from auth.uid() and requires current access;
--   * submissions are idempotent (resubmitting returns the stored result).
--
-- The gate is added to study_chapter_missing, so study_finish_chapter, the Player's to-do list and
-- course completion need no other change. Chapters without a quiz behave exactly as before.
-- Additive and re-runnable.
-- =====================================================================

create table if not exists public.study_quizzes (
  chapter_id         uuid primary key references public.study_chapters (id) on delete cascade,
  version_id         uuid not null references public.study_course_versions (id) on delete cascade,
  items_per_attempt  int not null check (items_per_attempt between 1 and 100),
  pass_percent       int not null check (pass_percent between 1 and 100),
  updated_at         timestamptz not null default now()
);

create table if not exists public.study_quiz_items (
  id           uuid primary key default gen_random_uuid(),
  version_id   uuid not null references public.study_course_versions (id) on delete cascade,
  chapter_id   uuid not null references public.study_quizzes (chapter_id) on delete cascade,
  code         text not null check (code ~ '^[a-z0-9-]{1,40}$'),
  sort_order   int not null default 0,
  objective    int,                       -- chapter objective the item tests (draw weighting)
  review_chapter text check (review_chapter is null or review_chapter ~ '^[0-9]+\.[0-9]+$'), -- section to revisit if missed
  spec         jsonb not null,            -- prompt + options (shown only when drawn)
  answer_key   jsonb not null,            -- {"correct": "<option id>"}; never sent before submission
  feedback     jsonb not null default '{}'::jsonb,
  tags         jsonb not null default '{}'::jsonb,
  unique (chapter_id, code)
);
create index if not exists study_quiz_items_chapter on public.study_quiz_items (chapter_id);

create table if not exists public.study_quiz_attempts (
  id             uuid primary key default gen_random_uuid(),
  enrollment_id  uuid not null references public.study_enrollments (id) on delete cascade,
  chapter_id     uuid not null references public.study_quizzes (chapter_id) on delete cascade,
  item_ids       uuid[] not null,          -- drawn items, in presentation order
  started_at     timestamptz not null default now(),
  submitted_at   timestamptz,
  answers        jsonb,                    -- {"<item id>": "<option id>"}
  score          int,
  total          int not null,
  percent        int,
  passed         boolean
);
create index if not exists study_quiz_attempts_lookup on public.study_quiz_attempts (enrollment_id, chapter_id, started_at desc);
-- at most one open (unsubmitted) attempt per learner and quiz
create unique index if not exists study_quiz_attempts_one_open on public.study_quiz_attempts (enrollment_id, chapter_id) where submitted_at is null;

do $$
declare t text;
begin
  foreach t in array array['study_quizzes', 'study_quiz_items', 'study_quiz_attempts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Import (admin): quiz settings and pool for one chapter of a version
--   p = {course, version, chapter, items_per_attempt, pass_percent, items: [{code, objective, review_chapter,
--        spec:{prompt, options:[{id,text}]}, answer_key:{correct}, feedback:{explanation, options}, tags}]}
-- Items are upserted by code. Items that are no longer in the pool are removed only while nobody has
-- attempted the quiz; otherwise the import is refused (publish a new version instead).
-- ---------------------------------------------------------------------
create or replace function public.admin_study_import_quiz(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v study_course_versions; ch study_chapters; it jsonb; n int := 0; v_codes text[]; v_ids text[];
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select v2.* into v from study_course_versions v2 join study_courses c on c.id = v2.course_id
   where c.code = upper(p ->> 'course') and v2.version = p ->> 'version';
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'version_not_found'); end if;
  select * into ch from study_chapters where version_id = v.id and code = p ->> 'chapter';
  if ch.id is null then return jsonb_build_object('ok', false, 'error', 'chapter_not_found'); end if;
  if coalesce((p ->> 'items_per_attempt')::int, 0) < 1 or coalesce((p ->> 'pass_percent')::int, 0) < 1 then
    return jsonb_build_object('ok', false, 'error', 'bad_settings');
  end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]'::jsonb)) < (p ->> 'items_per_attempt')::int then
    return jsonb_build_object('ok', false, 'error', 'pool_too_small');
  end if;

  -- every item: single choice, key among its options
  for it in select * from jsonb_array_elements(p -> 'items') loop
    select array_agg(o ->> 'id') into v_ids from jsonb_array_elements(it -> 'spec' -> 'options') o;
    if coalesce(btrim(it -> 'spec' ->> 'prompt'), '') = '' or coalesce(array_length(v_ids, 1), 0) < 2
       or not ((it -> 'answer_key' ->> 'correct') = any (v_ids)) then
      return jsonb_build_object('ok', false, 'error', 'bad_item', 'code', it ->> 'code');
    end if;
  end loop;

  select array_agg(x ->> 'code') into v_codes from jsonb_array_elements(p -> 'items') x;
  if exists (select 1 from study_quiz_items q where q.chapter_id = ch.id and not (q.code = any (v_codes)))
     and exists (select 1 from study_quiz_attempts a where a.chapter_id = ch.id) then
    return jsonb_build_object('ok', false, 'error', 'pool_change_with_attempts');
  end if;

  insert into study_quizzes (chapter_id, version_id, items_per_attempt, pass_percent)
  values (ch.id, v.id, (p ->> 'items_per_attempt')::int, (p ->> 'pass_percent')::int)
  on conflict (chapter_id) do update set items_per_attempt = excluded.items_per_attempt,
    pass_percent = excluded.pass_percent, updated_at = now();

  delete from study_quiz_items q where q.chapter_id = ch.id and not (q.code = any (v_codes));
  for it in select * from jsonb_array_elements(p -> 'items') loop
    n := n + 1;
    insert into study_quiz_items (version_id, chapter_id, code, sort_order, objective, review_chapter, spec, answer_key, feedback, tags)
    values (v.id, ch.id, it ->> 'code', n, (it ->> 'objective')::int, it ->> 'review_chapter',
            it -> 'spec', it -> 'answer_key', coalesce(it -> 'feedback', '{}'::jsonb), coalesce(it -> 'tags', '{}'::jsonb))
    on conflict (chapter_id, code) do update
       set sort_order = excluded.sort_order, objective = excluded.objective, review_chapter = excluded.review_chapter,
           spec = excluded.spec, answer_key = excluded.answer_key, feedback = excluded.feedback, tags = excluded.tags;
  end loop;
  perform public.write_audit('study_import_quiz', 'study_chapter', ch.id::text, jsonb_build_object('chapter', ch.code, 'items', n));
  return jsonb_build_object('ok', true, 'chapter', ch.code, 'items', n);
end $$;

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.study_quiz_best(p_enrollment uuid, p_chapter uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'attempts', (select count(*) from study_quiz_attempts where enrollment_id = p_enrollment and chapter_id = p_chapter and submitted_at is not null),
    'best_percent', (select max(percent) from study_quiz_attempts where enrollment_id = p_enrollment and chapter_id = p_chapter and submitted_at is not null),
    'best_score', (select score from study_quiz_attempts where enrollment_id = p_enrollment and chapter_id = p_chapter and submitted_at is not null
                    order by percent desc, submitted_at asc limit 1),
    'passed', exists (select 1 from study_quiz_attempts where enrollment_id = p_enrollment and chapter_id = p_chapter and passed));
$$;
revoke all on function public.study_quiz_best(uuid, uuid) from public, anon, authenticated;

-- The drawn items as the learner sees them (no keys).
create or replace function public.study_quiz_items_public(p_attempt uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'prompt', q.spec -> 'prompt', 'options', q.spec -> 'options')
                            order by o.ord), '[]'::jsonb)
    from study_quiz_attempts a
    cross join lateral unnest(a.item_ids) with ordinality o(item_id, ord)
    join study_quiz_items q on q.id = o.item_id
   where a.id = p_attempt;
$$;
revoke all on function public.study_quiz_items_public(uuid) from public, anon, authenticated;

-- Review of a submitted attempt: the learner's choice, the key, feedback and the section to revisit.
create or replace function public.study_quiz_review(p_attempt uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'prompt', q.spec -> 'prompt', 'options', q.spec -> 'options',
      'choice', a.answers ->> q.id::text, 'correct', q.answer_key ->> 'correct',
      'is_correct', (a.answers ->> q.id::text) = (q.answer_key ->> 'correct'),
      'feedback', q.feedback, 'review_chapter', q.review_chapter) order by o.ord), '[]'::jsonb)
    from study_quiz_attempts a
    cross join lateral unnest(a.item_ids) with ordinality o(item_id, ord)
    join study_quiz_items q on q.id = o.item_id
   where a.id = p_attempt and a.submitted_at is not null;
$$;
revoke all on function public.study_quiz_review(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Learner RPCs
-- ---------------------------------------------------------------------
create or replace function public.study_quiz_status(p_chapter uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e study_enrollments; z study_quizzes; v_open uuid; v_last study_quiz_attempts; v_pool int;
begin
  e := public.study_enrollment_for_chapter(p_chapter);
  if e.id is null then return jsonb_build_object('ok', false, 'error', 'not_enrolled'); end if;
  select * into z from study_quizzes where chapter_id = p_chapter;
  select count(*) into v_pool from study_quiz_items where chapter_id = p_chapter;
  if z.chapter_id is null or v_pool < z.items_per_attempt then
    return jsonb_build_object('ok', false, 'error', 'quiz_in_preparation');
  end if;
  select id into v_open from study_quiz_attempts where enrollment_id = e.id and chapter_id = p_chapter and submitted_at is null;
  select * into v_last from study_quiz_attempts where enrollment_id = e.id and chapter_id = p_chapter and submitted_at is not null
   order by submitted_at desc limit 1;
  return jsonb_build_object('ok', true, 'items_per_attempt', z.items_per_attempt, 'pass_percent', z.pass_percent,
    'open_attempt', v_open,
    'last', case when v_last.id is null then null else jsonb_build_object('attempt', v_last.id, 'score', v_last.score,
              'total', v_last.total, 'percent', v_last.percent, 'passed', v_last.passed, 'submitted_at', v_last.submitted_at) end)
    || public.study_quiz_best(e.id, p_chapter);
end $$;

-- Starts an attempt (or returns the open one). Draw: items not in the previous attempt first; within that,
-- round-robin across objectives (random order inside each objective); then the drawn set is shuffled.
create or replace function public.study_quiz_start(p_chapter uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e study_enrollments; z study_quizzes; a study_quiz_attempts; v_prev uuid[]; v_ids uuid[];
begin
  e := public.study_enrollment_for_chapter(p_chapter);
  if e.id is null then return jsonb_build_object('ok', false, 'error', 'not_enrolled'); end if;
  perform 1 from study_enrollments where id = e.id for update;  -- one start at a time per learner
  select * into z from study_quizzes where chapter_id = p_chapter;
  if z.chapter_id is null or (select count(*) from study_quiz_items where chapter_id = p_chapter) < z.items_per_attempt then
    return jsonb_build_object('ok', false, 'error', 'quiz_in_preparation');
  end if;

  select * into a from study_quiz_attempts where enrollment_id = e.id and chapter_id = p_chapter and submitted_at is null;
  if a.id is null then
    select item_ids into v_prev from study_quiz_attempts where enrollment_id = e.id and chapter_id = p_chapter
     order by started_at desc limit 1;
    select array_agg(id order by random()) into v_ids from (
      select id from (
        select q.id, (q.id = any (coalesce(v_prev, '{}'))) as seen,
               row_number() over (partition by (q.id = any (coalesce(v_prev, '{}'))), coalesce(q.objective, 0) order by random()) as rk
          from study_quiz_items q where q.chapter_id = p_chapter) s
       order by seen, rk, random()
       limit z.items_per_attempt) d;
    insert into study_quiz_attempts (enrollment_id, chapter_id, item_ids, total)
    values (e.id, p_chapter, v_ids, z.items_per_attempt) returning * into a;
    -- the chapter is "in progress" from the first attempt (study_finish_chapter completes this row)
    insert into study_chapter_progress (enrollment_id, chapter_id) values (e.id, p_chapter)
    on conflict (enrollment_id, chapter_id) do update set last_opened_at = now();
    perform public.study_touch(e.id);
  end if;
  return jsonb_build_object('ok', true, 'attempt', a.id, 'started_at', a.started_at, 'pass_percent', z.pass_percent,
                            'items', public.study_quiz_items_public(a.id));
end $$;

-- Scores an attempt. p_answers = {"<item id>": "<option id>", …}; unanswered items score zero.
-- Submitting an already-submitted attempt returns the stored result unchanged.
create or replace function public.study_quiz_submit(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a study_quiz_attempts; e study_enrollments; z study_quizzes; v_answers jsonb; v_score int; v_pct int; v_passed boolean;
begin
  select * into a from study_quiz_attempts where id = p_attempt;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  e := public.study_enrollment_for_chapter(a.chapter_id);
  if e.id is null or e.id <> a.enrollment_id then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into a from study_quiz_attempts where id = p_attempt for update;
  select * into z from study_quizzes where chapter_id = a.chapter_id;

  if a.submitted_at is null then
    if jsonb_typeof(coalesce(p_answers, '{}'::jsonb)) <> 'object' then return jsonb_build_object('ok', false, 'error', 'bad_answers'); end if;
    -- keep only answers to drawn items, as strings
    select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into v_answers
      from jsonb_each(coalesce(p_answers, '{}'::jsonb)) x(k, v)
     where jsonb_typeof(v) = 'string' and k in (select unnest(a.item_ids)::text);
    select count(*) into v_score from study_quiz_items q
     where q.id = any (a.item_ids) and (v_answers ->> q.id::text) = (q.answer_key ->> 'correct');
    v_pct := floor(v_score * 100.0 / a.total);
    v_passed := v_score * 100 >= z.pass_percent * a.total;
    update study_quiz_attempts set submitted_at = now(), answers = v_answers, score = v_score, percent = v_pct, passed = v_passed
     where id = a.id returning * into a;
    perform public.write_audit('study_quiz_submitted', 'study_enrollment', e.id::text,
      jsonb_build_object('chapter', (select code from study_chapters where id = a.chapter_id), 'score', v_score, 'total', a.total, 'passed', v_passed));
    perform public.study_touch(e.id);
  end if;

  return jsonb_build_object('ok', true, 'attempt', a.id, 'score', a.score, 'total', a.total, 'percent', a.percent,
    'passed', a.passed, 'pass_percent', z.pass_percent, 'review', public.study_quiz_review(a.id),
    'missing', public.study_chapter_missing(e.id, a.chapter_id))
    || public.study_quiz_best(e.id, a.chapter_id);
end $$;

-- Review of an earlier submitted attempt (own attempts only).
create or replace function public.study_quiz_attempt(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  a study_quiz_attempts; e study_enrollments;
begin
  select * into a from study_quiz_attempts where id = p_attempt;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  e := public.study_enrollment_for_chapter(a.chapter_id);
  if e.id is null or e.id <> a.enrollment_id or a.submitted_at is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'attempt', a.id, 'score', a.score, 'total', a.total, 'percent', a.percent,
    'passed', a.passed, 'submitted_at', a.submitted_at, 'review', public.study_quiz_review(a.id));
end $$;

-- ---------------------------------------------------------------------
-- Completion gate: a quiz chapter has content once its pool is loaded, and stays incomplete until passed.
-- Same output shape as before; quiz chapters add one 'activities' entry {code:'chapter-quiz', state:'quiz_not_passed'}.
-- ---------------------------------------------------------------------
create or replace function public.study_chapter_missing(p_enrollment uuid, p_chapter uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with z as (
    select q.*, (select count(*) from study_quiz_items i where i.chapter_id = q.chapter_id) as pool
      from study_quizzes q where q.chapter_id = p_chapter
  )
  select jsonb_build_object(
    'has_content', exists (select 1 from study_sections s where s.chapter_id = p_chapter and s.is_required)
                   or exists (select 1 from z where z.pool >= z.items_per_attempt),
    'sections', coalesce((
      select jsonb_agg(jsonb_build_object('code', s.code, 'title', s.title,
               'state', case when sp.section_id is null then 'not_opened' else 'not_acknowledged' end)
             order by s.sort_order)
        from study_sections s
        left join study_section_progress sp on sp.section_id = s.id and sp.enrollment_id = p_enrollment
       where s.chapter_id = p_chapter and s.is_required and sp.acknowledged_at is null), '[]'::jsonb),
    'activities', coalesce((
      select jsonb_agg(jsonb_build_object('code', a.code, 'section', s.code,
               'state', case when not exists (select 1 from study_activity_attempts t
                                                where t.enrollment_id = p_enrollment and t.activity_id = a.id)
                             then 'not_attempted' else 'feedback_not_viewed' end)
             order by s.sort_order, a.sort_order)
        from study_activities a join study_sections s on s.id = a.section_id
       where a.chapter_id = p_chapter and a.is_required
         and not exists (select 1 from study_activity_attempts t
                          where t.enrollment_id = p_enrollment and t.activity_id = a.id
                            and t.feedback_viewed_at is not null)), '[]'::jsonb)
      || coalesce((
      select jsonb_build_array(jsonb_build_object('code', 'chapter-quiz',
               'section', (select s.code from study_sections s where s.chapter_id = p_chapter order by s.sort_order limit 1),
               'state', 'quiz_not_passed', 'pass_percent', z.pass_percent))
        from z
       where not exists (select 1 from study_quiz_attempts t where t.enrollment_id = p_enrollment
                            and t.chapter_id = p_chapter and t.passed)), '[]'::jsonb)
  );
$$;

grant execute on function public.admin_study_import_quiz(jsonb), public.study_quiz_status(uuid), public.study_quiz_start(uuid),
  public.study_quiz_submit(uuid, jsonb), public.study_quiz_attempt(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Publication check: a quiz chapter (whose only section is optional) has content once its pool is loaded.
-- Same as 20261113000100 otherwise.
-- ---------------------------------------------------------------------
create or replace function public.study_chapter_has_content(p_chapter uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from study_sections s where s.chapter_id = p_chapter and s.is_required)
      or exists (select 1 from study_quizzes z where z.chapter_id = p_chapter
                    and (select count(*) from study_quiz_items i where i.chapter_id = p_chapter) >= z.items_per_attempt);
$$;
revoke all on function public.study_chapter_has_content(uuid) from public, anon, authenticated;

create or replace function public.admin_study_set_version_status(p_version uuid, p_status text, p_default boolean default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v study_course_versions; v_problems text[] := '{}';
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into v from study_course_versions where id = p_version for update;
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if p_status = 'published' then
    -- Publication never promotes incomplete content.
    select coalesce(array_agg(ch.code || ': ' || case when not public.study_chapter_has_content(ch.id)
                                                      then 'no lesson content' else 'review status ' || ch.review_status end order by ch.sort_order), '{}')
      into v_problems
      from study_chapters ch where ch.version_id = v.id and ch.is_required
       and (ch.review_status not in ('approved', 'published') or not public.study_chapter_has_content(ch.id));
    if array_length(v_problems, 1) > 0 then
      return jsonb_build_object('ok', false, 'error', 'not_ready', 'problems', to_jsonb(v_problems[1:50]),
                                'problem_count', array_length(v_problems, 1));
    end if;
  end if;
  update study_course_versions set status = p_status::study_content_status,
         published_at = case when p_status = 'published' then coalesce(published_at, now()) else published_at end
   where id = v.id;
  if p_default is not null then
    if p_default then update study_course_versions set is_enrollment_default = false where course_id = v.course_id and id <> v.id; end if;
    update study_course_versions set is_enrollment_default = p_default where id = v.id;
  end if;
  perform public.write_audit('study_version_status', 'study_course_version', v.id::text,
                             jsonb_build_object('from', v.status, 'to', p_status, 'default', p_default));
  return jsonb_build_object('ok', true);
end $$;
