-- =====================================================================
-- English practice tests (B2, four timed sections)
--
-- * english_tests: one row per mock test. `content` is what a learner sees while a
--   section is open; `answer_key` (answers, explanations, scripts, model answers) is
--   never returned until that learner's attempt has been marked.
-- * english_attempts / english_sections: one timed attempt. The database sets every
--   deadline from its own clock; sections are taken in order and cannot be reopened.
-- * english_responses: one row per answer. Speaking answers point to a private
--   recording in R2 (english-recordings/<user>/<attempt>/<item>.wav).
-- * Learners never touch the tables: every RPC derives the learner from auth.uid().
--   Marking runs in the app server through the service_role-only functions.
--
-- Additive and re-runnable. Test content is loaded with admin_english_import, not from this
-- (public) repository.
-- =====================================================================

create table if not exists public.english_tests (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[a-z0-9-]{2,40}$'),
  title       text not null,
  level       text not null default 'B2' check (level in ('B2')),
  status      text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  content     jsonb not null,
  answer_key  jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.english_attempts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  test_id      uuid not null references public.english_tests (id) on delete restrict,
  status       text not null default 'in_progress' check (status in ('in_progress', 'marking', 'complete')),
  started_at   timestamptz not null default now(),
  completed_at timestamptz,
  marks        jsonb not null default '{}'::jsonb,
  result       jsonb
);
create index if not exists english_attempts_user on public.english_attempts (user_id, started_at desc);
create index if not exists english_attempts_test on public.english_attempts (test_id);
create unique index if not exists english_attempts_one_open on public.english_attempts (user_id, test_id) where status = 'in_progress';

create table if not exists public.english_sections (
  attempt_id  uuid not null references public.english_attempts (id) on delete cascade,
  section     text not null check (section in ('speaking', 'listening', 'reading', 'writing')),
  started_at  timestamptz not null default now(),
  deadline_at timestamptz not null,
  finished_at timestamptz,
  primary key (attempt_id, section)
);

create table if not exists public.english_responses (
  attempt_id  uuid not null references public.english_attempts (id) on delete cascade,
  item        text not null check (item ~ '^(S0|S2\.([1-9]|10)|S3\.[1-5]|L([0-9]|[12][0-9]|30)|R([0-9]|[12][0-9]|30)|W[12])$'),
  value       text check (length(value) <= 6000),
  audio_key   text,
  transcript  jsonb,
  updated_at  timestamptz not null default now(),
  primary key (attempt_id, item)
);

alter table public.english_tests     enable row level security;
alter table public.english_attempts  enable row level security;
alter table public.english_sections  enable row level security;
alter table public.english_responses enable row level security;
revoke all on public.english_tests, public.english_attempts, public.english_sections, public.english_responses from anon, authenticated;

-- ---------------------------------------------------------------------
-- Helpers (not callable by learners)
-- ---------------------------------------------------------------------
create or replace function public.english_section_order(p text) returns int
language sql immutable set search_path = public as $$
  select array_position(array['speaking', 'listening', 'reading', 'writing'], p);
$$;

-- Time allowed per section. Speaking and listening are paced by the player (about 15 and 40
-- minutes); their limits leave room for reading instructions and a page reload.
create or replace function public.english_section_minutes(p text) returns int
language sql immutable set search_path = public as $$
  select case p when 'speaking' then 25 when 'listening' then 45 when 'reading' then 75 when 'writing' then 60 end;
$$;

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
  if a.status = 'in_progress' and (select count(*) from english_sections where attempt_id = a.id and finished_at is not null) = 4 then
    update english_attempts set status = 'marking' where id = a.id returning * into a;
  end if;
  return a;
end $$;

-- ---------------------------------------------------------------------
-- Learner RPCs
-- ---------------------------------------------------------------------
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
  where public.is_active_user() and (t.status = 'published' or public.is_admin()
     or exists (select 1 from english_attempts a where a.test_id = t.id and a.user_id = auth.uid()));
$$;

-- Start a new attempt, or return the open one. At most 3 new attempts a day (marking has a running cost).
create or replace function public.english_start(p_test text) returns uuid
language plpgsql security definer set search_path = public as $$
declare t english_tests; v uuid;
begin
  if not public.is_active_user() then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('english_start:' || auth.uid()::text));
  select * into t from english_tests where code = p_test;
  if t.id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  select id into v from english_attempts where user_id = auth.uid() and test_id = t.id and status = 'in_progress';
  if v is not null then return v; end if;
  if t.status <> 'published' and not public.is_admin() then raise exception 'not_found' using errcode = 'P0001'; end if;
  if not public.is_admin() and (select count(*) from english_attempts where user_id = auth.uid() and started_at > now() - interval '1 day') >= 3 then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  insert into english_attempts (user_id, test_id) values (auth.uid(), t.id) returning id into v;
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
    'id', a.id, 'status', a.status, 'test', t.code, 'title', t.title, 'now', now(),
    'sections', coalesce((select jsonb_object_agg(x.section, jsonb_build_object(
        'started_at', x.started_at, 'deadline_at', x.deadline_at, 'finished_at', x.finished_at))
      from english_sections x where x.attempt_id = a.id), '{}'::jsonb),
    'open', s.section,
    'content', case when s.section is null then null else t.content->s.section end,
    'answers', case when s.section is null then '{}'::jsonb else coalesce((
        select jsonb_object_agg(r.item, coalesce(r.value, '')) from english_responses r
         where r.attempt_id = a.id and left(r.item, 1) = upper(left(s.section, 1))), '{}'::jsonb) end);
end $$;

create or replace function public.english_begin_section(p_attempt uuid, p_section text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a english_attempts; n int := public.english_section_order(p_section);
begin
  a := public.english_own_attempt(p_attempt);
  if a.status <> 'in_progress' or n is null then raise exception 'section_closed' using errcode = 'P0001'; end if;
  if (select count(*) from english_sections where attempt_id = a.id and finished_at is not null and public.english_section_order(section) < n) <> n - 1 then
    raise exception 'section_order' using errcode = 'P0001';
  end if;
  insert into english_sections (attempt_id, section, deadline_at)
  values (a.id, p_section, now() + make_interval(mins => public.english_section_minutes(p_section)))
  on conflict do nothing;
  return public.english_get(p_attempt);
end $$;

-- Save answers of the open section: {"R1": "a", ...}. Accepted until 30 s after the deadline.
create or replace function public.english_save(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a english_attempts; s english_sections; k text; v text;
begin
  a := public.english_own_attempt(p_attempt);
  select * into s from english_sections where attempt_id = a.id and finished_at is null;
  if s.section is null then return jsonb_build_object('ok', false, 'error', 'section_closed'); end if;
  if jsonb_typeof(p_answers) <> 'object' or (select count(*) from jsonb_object_keys(p_answers)) > 40 then
    raise exception 'bad_answers' using errcode = 'P0001';
  end if;
  for k, v in select * from jsonb_each_text(p_answers) loop
    -- recordings (S2.x, S3.x) are saved only by service_english_save_recording
    if left(k, 1) <> upper(left(s.section, 1)) or (left(k, 1) = 'S' and k <> 'S0') then
      raise exception 'wrong_section' using errcode = 'P0001';
    end if;
    insert into english_responses (attempt_id, item, value) values (a.id, k, v)
    on conflict (attempt_id, item) do update set value = excluded.value, updated_at = now();
  end loop;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.english_finish_section(p_attempt uuid, p_section text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a english_attempts;
begin
  a := public.english_own_attempt(p_attempt);
  update english_sections set finished_at = least(now(), deadline_at)
   where attempt_id = a.id and section = p_section and finished_at is null;
  a := public.english_own_attempt(p_attempt);
  return public.english_get(p_attempt);
end $$;

-- Full result with answers and explanations: the learner's own marked attempt, or any for an administrator.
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
    'id', a.id, 'status', a.status, 'own', a.user_id = auth.uid(), 'title', t.title, 'test', t.code,
    'learner', (select coalesce(p.full_name, p.username) from profiles p where p.id = a.user_id),
    'completed_at', a.completed_at, 'result', a.result, 'marks', a.marks,
    'content', t.content, 'answer_key', t.answer_key,
    'responses', coalesce((select jsonb_object_agg(r.item, jsonb_build_object('value', r.value, 'audio', r.audio_key is not null, 'transcript', r.transcript))
                             from english_responses r where r.attempt_id = a.id and r.item not in ('S0', 'L0', 'R0')), '{}'::jsonb));
end $$;

-- R2 key of a recording the caller may play back (own, or administrator).
create or replace function public.english_recording_key(p_attempt uuid, p_item text) returns text
language sql stable security definer set search_path = public as $$
  select r.audio_key from english_responses r join english_attempts a on a.id = r.attempt_id
   where r.attempt_id = p_attempt and r.item = p_item and a.status = 'complete'
     and public.is_active_user() and (a.user_id = auth.uid() or public.is_admin());
$$;

-- ---------------------------------------------------------------------
-- Administrator RPCs
-- ---------------------------------------------------------------------
create or replace function public.admin_english_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v english_tests;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if not (p ? 'code' and p ? 'title' and p->'content' ?& array['speaking', 'listening', 'reading', 'writing']
          and jsonb_array_length(p->'answer_key'->'listening') = 30 and jsonb_array_length(p->'answer_key'->'reading') = 30) then
    raise exception 'bad_test_file' using errcode = 'P0001';
  end if;
  insert into english_tests (code, title, content, answer_key) values (p->>'code', p->>'title', p->'content', p->'answer_key')
  on conflict (code) do update set title = excluded.title, content = excluded.content, answer_key = excluded.answer_key, updated_at = now()
  returning * into v;
  perform public.write_audit('english_import', 'english_test', v.id::text, jsonb_build_object('code', v.code));
  return jsonb_build_object('ok', true, 'code', v.code, 'status', v.status);
end $$;

create or replace function public.admin_english_set_status(p_test text, p_status text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  update english_tests set status = p_status, updated_at = now() where code = p_test returning id into v;
  if v is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform public.write_audit('english_status', 'english_test', v::text, jsonb_build_object('status', p_status));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_english_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'tests', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'title', title, 'status', status, 'updated_at', updated_at) order by code) from english_tests), '[]'::jsonb),
    'attempts', coalesce((select jsonb_agg(x) from (
      select a.id, a.status, a.started_at, a.completed_at, a.result->>'grade' as grade, a.result->'total' as total, t.code as test,
             coalesce(p.full_name, p.username) as learner
        from english_attempts a join english_tests t on t.id = a.test_id join profiles p on p.id = a.user_id
       order by a.started_at desc limit 100) x), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- Service functions (app server only). The server passes the verified user id.
-- ---------------------------------------------------------------------
-- Uploads may finish a little after the learner stops speaking, hence the 3-minute allowance.
create or replace function public.service_english_save_recording(p_user uuid, p_attempt uuid, p_item text, p_key text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_item !~ '^S[23]\.' or not exists (
    select 1 from english_attempts a join english_sections s on s.attempt_id = a.id and s.section = 'speaking'
     where a.id = p_attempt and a.user_id = p_user and a.status = 'in_progress'
       and s.finished_at is null and now() < s.deadline_at + interval '3 minutes') then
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
  select jsonb_build_object('status', a.status, 'marks', a.marks, 'content', t.content, 'answer_key', t.answer_key,
    'responses', coalesce((select jsonb_object_agg(r.item, jsonb_build_object('value', r.value, 'audio_key', r.audio_key, 'transcript', r.transcript))
                             from english_responses r where r.attempt_id = a.id), '{}'::jsonb))
  from english_attempts a join english_tests t on t.id = a.test_id
  where a.id = p_attempt and (a.user_id = p_user or exists (select 1 from profiles p where p.id = p_user and p.role = 'admin' and p.status = 'active'));
$$;

create or replace function public.service_english_save_transcript(p_attempt uuid, p_item text, p_transcript jsonb) returns void
language sql security definer set search_path = public as $$
  update english_responses set transcript = p_transcript where attempt_id = p_attempt and item = p_item;
$$;

-- Adds one component's marks; with p_result, completes the attempt.
create or replace function public.service_english_save_marks(p_attempt uuid, p_marks jsonb, p_result jsonb default null) returns void
language sql security definer set search_path = public as $$
  update english_attempts set marks = marks || p_marks,
         result = coalesce(p_result, result),
         status = case when p_result is null then status else 'complete' end,
         completed_at = case when p_result is null then completed_at else now() end
   where id = p_attempt and status = 'marking';
$$;

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------
revoke all on function public.english_section_order(text), public.english_section_minutes(text), public.english_own_attempt(uuid),
  public.english_my_tests(), public.english_start(text), public.english_get(uuid), public.english_begin_section(uuid, text),
  public.english_save(uuid, jsonb), public.english_finish_section(uuid, text), public.english_result(uuid), public.english_recording_key(uuid, text),
  public.admin_english_import(jsonb), public.admin_english_set_status(text, text), public.admin_english_overview(),
  public.service_english_save_recording(uuid, uuid, text, text), public.service_english_marking(uuid, uuid),
  public.service_english_save_transcript(uuid, text, jsonb), public.service_english_save_marks(uuid, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.english_my_tests(), public.english_start(text), public.english_get(uuid), public.english_begin_section(uuid, text),
  public.english_save(uuid, jsonb), public.english_finish_section(uuid, text), public.english_result(uuid), public.english_recording_key(uuid, text),
  public.admin_english_import(jsonb), public.admin_english_set_status(text, text), public.admin_english_overview()
  to authenticated;
grant execute on function public.service_english_save_recording(uuid, uuid, text, text), public.service_english_marking(uuid, uuid),
  public.service_english_save_transcript(uuid, text, jsonb), public.service_english_save_marks(uuid, jsonb, jsonb)
  to service_role;
