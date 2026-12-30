-- =====================================================================
-- English practice modules: one skill at a time, with an optional timer
--
-- * english_tests.kind = 'practice' marks a practice set. It has the same content as an exam,
--   but each of its four sections is taken, marked and reported as a module of its own.
-- * english_attempts.section names the module (null = a full test); timed says whether its
--   timer is on. With the timer off, the section has no deadline.
-- * Full tests keep their rules: fixed order, always timed, three a day.
--
-- Additive and re-runnable. Existing tests and attempts keep their meaning.
-- =====================================================================

alter table public.english_tests add column if not exists kind text not null default 'exam' check (kind in ('exam', 'practice'));
alter table public.english_attempts add column if not exists section text check (section in ('speaking', 'listening', 'reading', 'writing'));
alter table public.english_attempts add column if not exists timed boolean not null default true;
alter table public.english_sections alter column deadline_at drop not null;

drop index if exists public.english_attempts_one_open;
create unique index if not exists english_attempts_one_open_module on public.english_attempts (user_id, test_id, coalesce(section, '')) where status = 'in_progress';

-- The caller's attempt, with any section that has run out of time closed. Row-locked.
create or replace function public.english_own_attempt(p_attempt uuid) returns public.english_attempts
language plpgsql security definer set search_path = public as $$
declare a english_attempts;
begin
  if not public.is_active_user() then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select * into a from english_attempts where id = p_attempt and user_id = auth.uid() for update;
  if a.id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  update english_sections set finished_at = deadline_at
   where attempt_id = a.id and finished_at is null and deadline_at < now() - interval '30 seconds';
  if a.status = 'in_progress' and (select count(*) from english_sections where attempt_id = a.id and finished_at is not null)
       = (case when a.section is null then 4 else 1 end) then
    update english_attempts set status = 'marking' where id = a.id returning * into a;
  end if;
  return a;
end $$;

create or replace function public.english_my_tests() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'code', t.code, 'title', t.title, 'level', t.level, 'status', t.status,
    'attempts', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'status', a.status, 'started_at', a.started_at,
               'completed_at', a.completed_at, 'grade', a.result->>'grade', 'total', a.result->'total') order by a.started_at desc)
        from english_attempts a where a.test_id = t.id and a.user_id = auth.uid()), '[]'::jsonb)
  ) order by t.code), '[]'::jsonb)
  from english_tests t
  where t.kind = 'exam' and public.is_active_user() and (t.status = 'published' or public.is_admin()
     or exists (select 1 from english_attempts a where a.test_id = t.id and a.user_id = auth.uid()));
$$;

-- Practice sets with the caller's module attempts, newest first.
create or replace function public.english_my_practice() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'code', t.code, 'title', t.title, 'status', t.status,
    'attempts', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'section', a.section, 'timed', a.timed, 'status', a.status, 'started_at', a.started_at,
               'completed_at', a.completed_at, 'grade', a.result->>'grade', 'total', a.result->'total') order by a.started_at desc)
        from english_attempts a where a.test_id = t.id and a.user_id = auth.uid()), '[]'::jsonb)
  ) order by t.code), '[]'::jsonb)
  from english_tests t
  where t.kind = 'practice' and public.is_active_user() and (t.status = 'published' or public.is_admin()
     or exists (select 1 from english_attempts a where a.test_id = t.id and a.user_id = auth.uid()));
$$;

-- Start a new full test, or return the open one. At most 3 a day (marking has a running cost).
create or replace function public.english_start(p_test text) returns uuid
language plpgsql security definer set search_path = public as $$
declare t english_tests; v uuid;
begin
  if not public.is_active_user() then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('english_start:' || auth.uid()::text));
  select * into t from english_tests where code = p_test and kind = 'exam';
  if t.id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  select id into v from english_attempts where user_id = auth.uid() and test_id = t.id and status = 'in_progress';
  if v is not null then return v; end if;
  if t.status <> 'published' and not public.is_admin() then raise exception 'not_found' using errcode = 'P0001'; end if;
  if not public.is_admin() and (select count(*) from english_attempts where user_id = auth.uid() and section is null and started_at > now() - interval '1 day') >= 3 then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  insert into english_attempts (user_id, test_id) values (auth.uid(), t.id) returning id into v;
  return v;
end $$;

-- Start one module and open it at once, or return the open one. In 24 hours: 6 modules that AI
-- marks (speaking and writing together) and 30 that are scored exactly (listening and reading).
create or replace function public.english_start_module(p_test text, p_section text, p_timed boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare t english_tests; v uuid; v_ai boolean := p_section in ('speaking', 'writing');
begin
  if not public.is_active_user() then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('english_start:' || auth.uid()::text));
  select * into t from english_tests where code = p_test and kind = 'practice';
  if t.id is null or public.english_section_order(p_section) is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  select id into v from english_attempts where user_id = auth.uid() and test_id = t.id and section = p_section and status = 'in_progress';
  if v is not null then return v; end if;
  if t.status <> 'published' and not public.is_admin() then raise exception 'not_found' using errcode = 'P0001'; end if;
  if not public.is_admin() and (select count(*) from english_attempts
       where user_id = auth.uid() and section is not null and (section in ('speaking', 'writing')) = v_ai and started_at > now() - interval '1 day')
       >= (case when v_ai then 6 else 30 end) then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  insert into english_attempts (user_id, test_id, section, timed) values (auth.uid(), t.id, p_section, coalesce(p_timed, true)) returning id into v;
  insert into english_sections (attempt_id, section, deadline_at)
  values (v, p_section, case when coalesce(p_timed, true) then now() + make_interval(mins => public.english_section_minutes(p_section)) end);
  return v;
end $$;

-- Attempt state. Includes questions only for the section that is open now, and never any answers.
create or replace function public.english_get(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a english_attempts; t english_tests; s english_sections;
begin
  a := public.english_own_attempt(p_attempt);
  select * into t from english_tests where id = a.test_id;
  select * into s from english_sections where attempt_id = a.id and finished_at is null;
  return jsonb_build_object(
    'id', a.id, 'status', a.status, 'test', t.code, 'title', t.title, 'now', now(), 'module', a.section, 'timed', a.timed,
    'sections', coalesce((select jsonb_object_agg(x.section, jsonb_build_object(
        'started_at', x.started_at, 'deadline_at', x.deadline_at, 'finished_at', x.finished_at))
      from english_sections x where x.attempt_id = a.id), '{}'::jsonb),
    'open', s.section,
    'content', case when s.section is null then null else t.content->s.section end,
    'answers', case when s.section is null then '{}'::jsonb else coalesce((
        select jsonb_object_agg(r.item, coalesce(r.value, '')) from english_responses r
         where r.attempt_id = a.id and left(r.item, 1) = upper(left(s.section, 1))), '{}'::jsonb) end);
end $$;

-- Turn the timer of an open module off, or on again with the module's full time from now.
create or replace function public.english_set_timer(p_attempt uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a english_attempts;
begin
  a := public.english_own_attempt(p_attempt);
  if a.section is null then raise exception 'not_a_module' using errcode = 'P0001'; end if;
  if a.status = 'in_progress' and a.timed is distinct from p_on then
    update english_attempts set timed = p_on where id = a.id;
    update english_sections set deadline_at = case when p_on then now() + make_interval(mins => public.english_section_minutes(section)) end
     where attempt_id = a.id and finished_at is null;
  end if;
  return public.english_get(p_attempt);
end $$;

create or replace function public.english_begin_section(p_attempt uuid, p_section text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a english_attempts; n int := public.english_section_order(p_section);
begin
  a := public.english_own_attempt(p_attempt);
  if a.status <> 'in_progress' or n is null or a.section is not null then raise exception 'section_closed' using errcode = 'P0001'; end if;
  if (select count(*) from english_sections where attempt_id = a.id and finished_at is not null and public.english_section_order(section) < n) <> n - 1 then
    raise exception 'section_order' using errcode = 'P0001';
  end if;
  insert into english_sections (attempt_id, section, deadline_at)
  values (a.id, p_section, now() + make_interval(mins => public.english_section_minutes(p_section)))
  on conflict do nothing;
  return public.english_get(p_attempt);
end $$;

-- Full result with answers and explanations: the learner's own marked attempt, or any for an
-- administrator. A module returns only its own section, so the rest of the set stays unseen.
create or replace function public.english_result(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a english_attempts; t english_tests;
begin
  if not public.is_active_user() then return null; end if;
  select * into a from english_attempts where id = p_attempt and (user_id = auth.uid() or public.is_admin());
  if a.id is null then return null; end if;
  if a.status <> 'complete' then
    return jsonb_build_object('id', a.id, 'status', a.status, 'own', a.user_id = auth.uid());
  end if;
  select * into t from english_tests where id = a.test_id;
  return jsonb_build_object(
    'id', a.id, 'status', a.status, 'own', a.user_id = auth.uid(), 'title', t.title, 'test', t.code, 'module', a.section, 'timed', a.timed,
    'learner', (select coalesce(p.full_name, p.username) from profiles p where p.id = a.user_id),
    'completed_at', a.completed_at, 'result', a.result, 'marks', a.marks,
    'content', case when a.section is null then t.content else jsonb_build_object(a.section, t.content->a.section) end,
    'answer_key', case a.section
        when 'speaking' then '{}'::jsonb
        when 'listening' then jsonb_build_object('listening', t.answer_key->'listening', 'scripts', t.answer_key->'scripts')
        when 'reading' then jsonb_build_object('reading', t.answer_key->'reading')
        when 'writing' then jsonb_build_object('models', t.answer_key->'models')
        else t.answer_key end,
    'responses', coalesce((select jsonb_object_agg(r.item, jsonb_build_object('value', r.value, 'audio', r.audio_key is not null, 'transcript', r.transcript))
                             from english_responses r where r.attempt_id = a.id and r.item not in ('S0', 'L0', 'R0')), '{}'::jsonb));
end $$;

create or replace function public.admin_english_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v english_tests; k text := coalesce(p->>'kind', 'exam');
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if not (p ? 'code' and p ? 'title' and k in ('exam', 'practice') and p->'content' ?& array['speaking', 'listening', 'reading', 'writing']
          and jsonb_array_length(p->'answer_key'->'listening') = 30 and jsonb_array_length(p->'answer_key'->'reading') = 30)
     or exists (select 1 from english_tests where code = p->>'code' and kind <> k) then
    raise exception 'bad_test_file' using errcode = 'P0001';
  end if;
  insert into english_tests (code, title, kind, content, answer_key) values (p->>'code', p->>'title', k, p->'content', p->'answer_key')
  on conflict (code) do update set title = excluded.title, content = excluded.content, answer_key = excluded.answer_key, updated_at = now()
  returning * into v;
  perform public.write_audit('english_import', 'english_test', v.id::text, jsonb_build_object('code', v.code));
  return jsonb_build_object('ok', true, 'code', v.code, 'status', v.status);
end $$;

create or replace function public.admin_english_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'tests', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'title', title, 'kind', kind, 'status', status, 'updated_at', updated_at) order by kind, code) from english_tests), '[]'::jsonb),
    'attempts', coalesce((select jsonb_agg(x) from (
      select a.id, a.status, a.section, a.started_at, a.completed_at, a.result->>'grade' as grade, a.result->'total' as total, t.code as test,
             coalesce(p.full_name, p.username) as learner
        from english_attempts a join english_tests t on t.id = a.test_id join profiles p on p.id = a.user_id
       order by a.started_at desc limit 100) x), '[]'::jsonb));
end $$;

create or replace function public.service_english_save_recording(p_user uuid, p_attempt uuid, p_item text, p_key text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_item !~ '^S[23]\.' or not exists (
    select 1 from english_attempts a join english_sections s on s.attempt_id = a.id and s.section = 'speaking'
     where a.id = p_attempt and a.user_id = p_user and a.status = 'in_progress'
       and s.finished_at is null and (s.deadline_at is null or now() < s.deadline_at + interval '3 minutes')) then
    return false;
  end if;
  if p_key is not null then
    insert into english_responses (attempt_id, item, audio_key) values (p_attempt, p_item, p_key)
    on conflict (attempt_id, item) do update set audio_key = excluded.audio_key, transcript = null, updated_at = now();
  end if;
  return true;
end $$;

create or replace function public.service_english_marking(p_user uuid, p_attempt uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('status', a.status, 'section', a.section, 'marks', a.marks, 'content', t.content, 'answer_key', t.answer_key,
    'responses', coalesce((select jsonb_object_agg(r.item, jsonb_build_object('value', r.value, 'audio_key', r.audio_key, 'transcript', r.transcript))
                             from english_responses r where r.attempt_id = a.id), '{}'::jsonb))
  from english_attempts a join english_tests t on t.id = a.test_id
  where a.id = p_attempt and (a.user_id = p_user or exists (select 1 from profiles p where p.id = p_user and p.role = 'admin' and p.status = 'active'));
$$;

revoke all on function public.english_my_practice(), public.english_start_module(text, text, boolean), public.english_set_timer(uuid, boolean) from public, anon, authenticated;
grant execute on function public.english_my_practice(), public.english_start_module(text, text, boolean), public.english_set_timer(uuid, boolean) to authenticated;
