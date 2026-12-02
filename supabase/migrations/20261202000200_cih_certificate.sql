-- =====================================================================
-- CIH Self Paced Study Course certificate (owner decisions D1, D3, D7 of 2 Dec 2026; brief §9).
--
-- Programme options (new columns on study_certificate_programs; existing programmes keep their behaviour):
--   * code_prefix            certificate number prefix, e.g. CIHS → IPL-CIHS-XXXX-XXXX (default: course code before '-').
--   * admin_grant_needs_flag an admin grant counts as trial unless the admin ticks "Certificate eligible"
--                            (study_enrollments.certificate_eligible). A verified purchase always counts.
--   * require_active_access  a NEW certificate needs access that has not expired; an issued certificate stays
--                            downloadable after access ends.
--   * min_written_words      every required written (self_check) activity needs an answer of more than this
--                            many words (CIH: the 17 applied cases, > 50 words each).
-- Sections studied and chapter quizzes passed are already required by the course completion record
-- (study_finish_chapter); study_certificate_conditions reports all four conditions for the Certificate screen.
--
-- Revocation (admin): an issued certificate can be revoked (and reinstated) with a reason. Verification then reports it
-- as revoked, and the learner can no longer download it. The PDF and the record are kept.
-- Additive and re-runnable.
-- =====================================================================

alter table public.study_enrollments add column if not exists certificate_eligible boolean not null default false;

alter table public.study_certificate_programs add column if not exists code_prefix text;
alter table public.study_certificate_programs add column if not exists admin_grant_needs_flag boolean not null default false;
alter table public.study_certificate_programs add column if not exists require_active_access boolean not null default false;
alter table public.study_certificate_programs add column if not exists min_written_words int;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'study_certificate_programs_prefix_check') then
    alter table public.study_certificate_programs add constraint study_certificate_programs_prefix_check
      check (code_prefix is null or code_prefix ~ '^[A-Z]{2,8}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'study_certificate_programs_words_check') then
    alter table public.study_certificate_programs add constraint study_certificate_programs_words_check
      check (min_written_words is null or min_written_words between 1 and 1000);
  end if;
end $$;

alter table public.study_certificates add column if not exists revoked_at timestamptz;
alter table public.study_certificates add column if not exists revoked_reason text;
alter table public.study_certificates add column if not exists revoked_by uuid references public.profiles (id) on delete set null;

-- ---------- the CIH programme ----------
insert into public.study_certificate_programs (course_code, template, certificate_title, short_title, hours, categories, wording,
  signatory_name, signatory_title, completion_rule, code_prefix, admin_grant_needs_flag, require_active_access, min_written_words)
values ('CIH-SPS', 'nordic-a4-landscape-v1',
        'CIH Self Paced Study Course — Certified Industrial Hygienist (CIH®) Exam Preparation', 'CIH Self Paced Study Course',
        40, '{}'::jsonb, 'hours', 'Imran Parkar, CIH, CSP', 'Course director', 'chapters', 'CIHS', true, true, 50)
on conflict (course_code) do update set template = excluded.template, certificate_title = excluded.certificate_title,
  short_title = excluded.short_title, hours = excluded.hours, signatory_name = excluded.signatory_name,
  signatory_title = excluded.signatory_title, completion_rule = excluded.completion_rule, code_prefix = excluded.code_prefix,
  admin_grant_needs_flag = excluded.admin_grant_needs_flag, require_active_access = excluded.require_active_access,
  min_written_words = excluded.min_written_words, updated_at = now();

-- ---------- helpers ----------
create or replace function public.study_certificate_json(c public.study_certificates) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('certificate_code', c.certificate_code, 'status', c.status,
    'name_on_certificate', c.name_on_certificate, 'course_code', c.course_code, 'certificate_title', c.certificate_title,
    'completed_at', c.completed_at, 'issued_at', c.issued_at, 'hours', c.hours, 'version', c.version_label,
    'revoked', c.revoked_at is not null);
$$;

-- Does this enrolment's access entitle the learner to a certificate under this programme?
create or replace function public.study_certificate_access_ok(e public.study_enrollments, pr public.study_certificate_programs)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when e.id is null then false
    when pr.completion_rule = 'live' then public.live_certificate_allowed(e)
    when coalesce(pr.admin_grant_needs_flag, false) then
      not coalesce(e.is_pilot, false) and e.access_source <> 'pilot'
      and (e.access_source = 'purchase' or public.live_purchase_verified(e)
           or (e.access_source = 'admin' and e.certificate_eligible))
    else public.study_enrollment_paid(e) end;
$$;

create or replace function public.study_word_count(t text) returns int language sql immutable as $$
  select case when coalesce(btrim(t), '') = '' then 0 else array_length(regexp_split_to_array(btrim(t), '\s+'), 1) end;
$$;

-- The four conditions shown on the Certificate screen (brief §9.1), from canonical rows only.
create or replace function public.study_certificate_conditions(e public.study_enrollments, pr public.study_certificate_programs)
returns jsonb language sql stable security definer set search_path = public as $$
  with req_sections as (
    select s.id from study_sections s join study_chapters ch on ch.id = s.chapter_id
     where ch.version_id = e.version_id and ch.is_required and s.is_required),
  quizzes as (
    select z.chapter_id from study_quizzes z join study_chapters ch on ch.id = z.chapter_id
     where ch.version_id = e.version_id and ch.is_required),
  written as (
    select a.id from study_activities a join study_sections s on s.id = a.section_id join study_chapters ch on ch.id = s.chapter_id
     where ch.version_id = e.version_id and ch.is_required and a.is_required and a.kind = 'self_check'),
  latest as (
    select distinct on (t.activity_id) t.activity_id, t.response
      from study_activity_attempts t where t.enrollment_id = e.id and t.activity_id in (select id from written)
     order by t.activity_id, t.submitted_at desc)
  select jsonb_build_object(
    'access', jsonb_build_object(
      'eligible_access', public.study_certificate_access_ok(e, pr),
      'active', public.study_has_access(e),
      'source', e.access_source,
      'pilot', coalesce(e.is_pilot, false) or e.access_source = 'pilot',
      'certificate_eligible_flag', coalesce(e.certificate_eligible, false),
      'require_active', coalesce(pr.require_active_access, false)),
    'sections', jsonb_build_object('total', (select count(*) from req_sections),
      'done', (select count(*) from study_section_progress sp where sp.enrollment_id = e.id and sp.acknowledged_at is not null
                 and sp.section_id in (select id from req_sections))),
    'quizzes', jsonb_build_object('total', (select count(*) from quizzes),
      'passed', (select count(distinct qa.chapter_id) from study_quiz_attempts qa where qa.enrollment_id = e.id and qa.passed
                   and qa.chapter_id in (select chapter_id from quizzes))),
    'written', case when pr.min_written_words is null then null else jsonb_build_object(
      'total', (select count(*) from written), 'min_words', pr.min_written_words,
      'done', (select count(*) from latest l where public.study_word_count(l.response ->> 'text') > pr.min_written_words)) end,
    'completed', exists (select 1 from study_course_completions k where k.enrollment_id = e.id));
$$;

create or replace function public.study_certificate_written_ok(e public.study_enrollments, pr public.study_certificate_programs)
returns boolean language sql stable security definer set search_path = public as $$
  select pr.min_written_words is null or (
    select (w ->> 'done')::int >= (w ->> 'total')::int from (select public.study_certificate_conditions(e, pr) -> 'written' as w) x);
$$;

-- ---------- status for the Certificate screen ----------
create or replace function public.study_certificate_status(p_course_code text)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare
  e study_enrollments; k study_course_completions; pr study_certificate_programs; c study_certificates;
  v_live boolean; v_paid boolean; v_done boolean; v_active boolean; v_written boolean;
begin
  if not public.is_active_user() then return jsonb_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into pr from study_certificate_programs where course_code = upper(p_course_code) and is_enabled;
  v_live := coalesce(pr.completion_rule = 'live', false);
  select en.* into e from study_enrollments en join study_courses co on co.id = en.course_id
   where co.code = upper(p_course_code) and en.user_id = auth.uid();
  if e.id is not null then select * into k from study_course_completions where enrollment_id = e.id; end if;
  if k.id is not null then select * into c from study_certificates where completion_id = k.id; end if;
  v_paid := public.study_certificate_access_ok(e, pr);
  v_done := case when v_live then public.live_activities_complete(e) and public.live_exam_passed(e) else k.id is not null end;
  v_active := not coalesce(pr.require_active_access, false) or public.study_has_access(e);
  v_written := public.study_certificate_written_ok(e, pr);
  return jsonb_build_object('ok', true,
    'offered', pr.course_code is not null,
    'enrolled', e.id is not null and e.status = 'active',
    'paid', v_paid,
    'access_active', public.study_has_access(e),
    'completed', v_done,
    'completed_at', k.completed_at,
    'written_ok', v_written,
    'eligible', pr.course_code is not null and e.status = 'active' and v_paid and v_done and v_active and v_written,
    'hours', pr.hours,
    'conditions', case when pr.course_code is null or e.id is null or v_live then null else public.study_certificate_conditions(e, pr) end,
    'suggested_name', coalesce(c.name_on_certificate, k.learner_name),
    'certificate', case when c.id is null or (v_live and not v_paid) then null else public.study_certificate_json(c) end);
end $function$;

-- ---------- claim (step 1 of issuance) ----------
create or replace function public.study_claim_certificate(p_course_code text, p_name text)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  e study_enrollments; k study_course_completions; pr study_certificate_programs; c study_certificates;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_code text; v_token uuid := gen_random_uuid(); v_try int := 0; v_live boolean;
begin
  if not public.is_active_user() then return jsonb_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into pr from study_certificate_programs where course_code = upper(p_course_code) and is_enabled;
  if pr.course_code is null then return jsonb_build_object('ok', false, 'error', 'not_offered'); end if;
  v_live := pr.completion_rule = 'live';
  select en.* into e from study_enrollments en join study_courses co on co.id = en.course_id
   where co.code = pr.course_code and en.user_id = auth.uid();
  if e.id is null or e.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'not_enrolled'); end if;
  perform 1 from study_enrollments where id = e.id for update;
  select * into e from study_enrollments where id = e.id;

  if v_live then
    if not public.live_certificate_allowed(e) then return jsonb_build_object('ok', false, 'error', 'purchase_required'); end if;
    if not public.live_activities_complete(e) then return jsonb_build_object('ok', false, 'error', 'course_incomplete'); end if;
    if not public.live_exam_passed(e) then return jsonb_build_object('ok', false, 'error', 'exam_not_passed'); end if;
    k := public.live_ensure_completion(e);
  else
    select * into k from study_course_completions where enrollment_id = e.id;
  end if;
  if k.id is null then return jsonb_build_object('ok', false, 'error', 'course_incomplete'); end if;

  select * into c from study_certificates where completion_id = k.id for update;
  if c.status = 'issued' then
    if c.revoked_at is not null then return jsonb_build_object('ok', false, 'error', 'certificate_revoked'); end if;
    -- An issued certificate stays available after access ends (no new generation, see below).
    return jsonb_build_object('ok', true, 'state', 'issued', 'certificate', public.study_certificate_json(c));
  end if;
  if not v_live then
    if not public.study_certificate_access_ok(e, pr) then return jsonb_build_object('ok', false, 'error', 'purchase_required'); end if;
    if coalesce(pr.require_active_access, false) and not public.study_has_access(e) then
      return jsonb_build_object('ok', false, 'error', 'access_expired');
    end if;
    if not public.study_certificate_written_ok(e, pr) then return jsonb_build_object('ok', false, 'error', 'written_incomplete'); end if;
  end if;
  if c.id is not null and c.claim_token is not null and c.claimed_at > now() - interval '2 minutes' then
    return jsonb_build_object('ok', false, 'error', 'in_progress', 'certificate', public.study_certificate_json(c));
  end if;
  if not public.study_certificate_name_ok(v_name) then return jsonb_build_object('ok', false, 'error', 'invalid_name'); end if;

  if c.id is null then
    loop
      v_try := v_try + 1;
      v_code := upper(replace(gen_random_uuid()::text, '-', ''));
      v_code := 'IPL-' || coalesce(pr.code_prefix, split_part(pr.course_code, '-', 1)) || '-' || substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4);
      begin
        insert into study_certificates (certificate_code, completion_id, enrollment_id, user_id, course_code, name_on_certificate,
          certificate_title, short_title, version_label, completed_at, hours, categories, wording, template,
          claim_token, claimed_at, attempts)
        values (v_code, k.id, e.id, e.user_id, pr.course_code, v_name, pr.certificate_title, pr.short_title, k.version_label,
          k.completed_at, pr.hours, pr.categories, pr.wording, pr.template, v_token, now(), 1)
        returning * into c;
        exit;
      exception when unique_violation then
        if v_try >= 5 then raise; end if;
      end;
    end loop;
  else
    update study_certificates set name_on_certificate = v_name, claim_token = v_token, claimed_at = now(), attempts = attempts + 1
     where id = c.id returning * into c;
  end if;
  perform public.write_audit('study_certificate_claimed', 'study_certificate', c.certificate_code,
                             jsonb_build_object('attempt', c.attempts, 'rule', pr.completion_rule, 'source', e.access_source,
                                                'certificate_eligible', e.certificate_eligible,
                                                'purchase', case when v_live then public.live_purchase_verified(e) end));
  return jsonb_build_object('ok', true, 'state', 'claimed', 'claim_token', v_token,
    'certificate', public.study_certificate_json(c) || jsonb_build_object(
      'id', c.id, 'user_id', c.user_id, 'short_title', c.short_title, 'categories', c.categories, 'wording', c.wording,
      'template', c.template, 'issuer', pr.issuer, 'signatory_name', pr.signatory_name, 'signatory_title', pr.signatory_title,
      'statement', pr.statement));
end $function$;

-- ---------- download: a revoked certificate is no longer served to the learner ----------
create or replace function public.study_certificate_file(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c study_certificates; pr study_certificate_programs; e study_enrollments;
begin
  select * into c from study_certificates where certificate_code = upper(p_code) and status = 'issued';
  if c.id is null or not public.is_active_user() or not (c.user_id = auth.uid() or public.is_admin()) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if c.revoked_at is not null and not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into pr from study_certificate_programs where course_code = c.course_code;
  if pr.completion_rule = 'live' and not public.is_admin() then
    select * into e from study_enrollments where id = c.enrollment_id;
    if not public.live_certificate_allowed(e) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'storage_key', c.storage_key, 'sha256', c.file_sha256, 'bytes', c.file_bytes,
                            'certificate_code', c.certificate_code, 'course_code', c.course_code);
end $$;

-- ---------- verification: revoked certificates report as revoked ----------
create or replace function public.study_verify_certificate(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c study_certificates; pr study_certificate_programs; e study_enrollments; v_valid boolean := true;
begin
  if p_code is null or upper(btrim(p_code)) !~ '^IPL-[A-Z]{2,8}-[0-9A-Z]{4}-[0-9A-Z]{4}$' then
    return jsonb_build_object('ok', true, 'found', false);
  end if;
  select * into c from study_certificates where certificate_code = upper(btrim(p_code)) and status = 'issued';
  if c.id is null then return jsonb_build_object('ok', true, 'found', false); end if;
  select * into pr from study_certificate_programs where course_code = c.course_code;
  if c.revoked_at is not null then v_valid := false;
  elsif c.scorm_course_id is not null then v_valid := true;
  else
    select * into e from study_enrollments where id = c.enrollment_id;
    if pr.completion_rule = 'live' then v_valid := public.live_certificate_allowed(e);
    else v_valid := e.id is not null and e.status <> 'revoked';
    end if;
  end if;
  -- The public field set is unchanged for certificates in good standing; 'revoked' is added only when revoked.
  return jsonb_build_object('ok', true, 'found', true, 'valid', v_valid,
    'certificate_code', c.certificate_code, 'name', c.name_on_certificate, 'course_title', c.certificate_title,
    'hours', c.hours, 'issued_on', to_char(c.issued_at at time zone 'UTC', 'YYYY-MM-DD'),
    'completed_on', to_char(c.completed_at at time zone 'UTC', 'YYYY-MM-DD'),
    'issuer', coalesce(pr.issuer, 'iParkar Learning'))
    || case when c.revoked_at is null then '{}'::jsonb
            else jsonb_build_object('revoked', true, 'revoked_on', to_char(c.revoked_at at time zone 'UTC', 'YYYY-MM-DD')) end;
end $$;

-- ---------- admin ----------
-- D7: mark an admin grant as eligible for a certificate (or not). Audited; needs a reason.
create or replace function public.admin_study_set_certificate_eligible(p_enrollment uuid, p_on boolean, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e study_enrollments;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if coalesce(btrim(p_reason), '') = '' then return jsonb_build_object('ok', false, 'error', 'reason_required'); end if;
  update study_enrollments set certificate_eligible = coalesce(p_on, false) where id = p_enrollment returning * into e;
  if e.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  perform public.write_audit('study_certificate_eligible', 'study_enrollment', e.id::text,
                             jsonb_build_object('on', e.certificate_eligible, 'reason', p_reason, 'source', e.access_source));
  return jsonb_build_object('ok', true, 'certificate_eligible', e.certificate_eligible);
end $$;

-- Revoke (or reinstate) an issued certificate. The record and PDF are kept; verification shows "revoked".
create or replace function public.admin_study_revoke_certificate(p_code text, p_revoke boolean, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c study_certificates;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if coalesce(btrim(p_reason), '') = '' then return jsonb_build_object('ok', false, 'error', 'reason_required'); end if;
  update study_certificates
     set revoked_at = case when p_revoke then coalesce(revoked_at, now()) end,
         revoked_reason = case when p_revoke then btrim(p_reason) end,
         revoked_by = case when p_revoke then auth.uid() end
   where certificate_code = upper(btrim(p_code)) and status = 'issued'
  returning * into c;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  perform public.write_audit(case when p_revoke then 'study_certificate_revoked' else 'study_certificate_reinstated' end,
                             'study_certificate', c.certificate_code, jsonb_build_object('reason', p_reason));
  return jsonb_build_object('ok', true, 'revoked', c.revoked_at is not null);
end $$;

-- Issued certificates of a study course, for Students & access.
create or replace function public.admin_study_certificates(p_course_code text, p_user uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.is_admin() then jsonb_build_object('ok', false, 'error', 'forbidden') else
    jsonb_build_object('ok', true, 'certificates', coalesce((
      select jsonb_agg(jsonb_build_object('certificate_code', c.certificate_code, 'user_id', c.user_id,
               'name', c.name_on_certificate, 'course_code', c.course_code, 'issued_at', c.issued_at,
               'revoked_at', c.revoked_at, 'revoked_reason', c.revoked_reason) order by c.issued_at desc)
        from study_certificates c
       where c.status = 'issued' and (p_course_code is null or c.course_code = upper(p_course_code))
         and (p_user is null or c.user_id = p_user)), '[]'::jsonb)) end;
$$;

-- ---------- grants ----------
revoke all on function public.study_certificate_access_ok(public.study_enrollments, public.study_certificate_programs),
  public.study_certificate_conditions(public.study_enrollments, public.study_certificate_programs),
  public.study_certificate_written_ok(public.study_enrollments, public.study_certificate_programs)
  from public, anon, authenticated;
revoke all on function public.admin_study_set_certificate_eligible(uuid, boolean, text),
  public.admin_study_revoke_certificate(text, boolean, text), public.admin_study_certificates(text, uuid),
  public.study_verify_certificate(text) from public, anon;
grant execute on function public.admin_study_set_certificate_eligible(uuid, boolean, text),
  public.admin_study_revoke_certificate(text, boolean, text), public.admin_study_certificates(text, uuid) to authenticated;
grant execute on function public.study_verify_certificate(text) to anon, authenticated;
