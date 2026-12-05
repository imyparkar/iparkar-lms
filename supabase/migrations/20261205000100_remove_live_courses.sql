-- =====================================================================
-- Remove the live instructor-led course OHBP ("Basic Principles in Occupational Hygiene") and the
-- live-course engine (owner decision, 5 Dec 2026).
--
-- * Shared certificate functions lose their 'live' branches. The purchase check that the CIH certificate
--   rule uses (formerly live_purchase_verified) is kept as study_purchase_verified, unchanged.
-- * Every OHBP row goes: course, version, enrolments and their progress, SCORM courses 'ohbp-study' and
--   'ohbp-slides' with their modules and attempts, the completion, the certificate (its delete guard is
--   lifted for this one statement only), the certificate programme and the OHBP audit-log entries.
-- * All live_* tables, live_* / admin_live_* / service_live_* functions and the pg_cron job are dropped.
-- * Kept: payment_disputes and service_record_payment_dispute (Razorpay disputes for every course),
--   and the generic columns study_courses.delivery, study_enrollments.is_pilot, scorm_courses.study_course_id/role.
--   The 'live' values stay allowed by the check constraints because 20261125000100 re-seeds OHBP when the
--   migrations are re-run; this migration then removes it again, so a re-run ends in the same state.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Purchase check used by the CIH rule (same body as the old live_purchase_verified)
-- ---------------------------------------------------------------------
create or replace function public.study_purchase_verified(e public.study_enrollments) returns boolean
language sql stable security definer set search_path = public as $$
  select e.id is not null and not coalesce(e.is_pilot, false) and e.status = 'active' and exists (
    select 1 from study_purchases sp join payments p on p.id = sp.payment_id
     where sp.enrollment_id = e.id and sp.revoked_at is null
       and p.status = 'captured' and p.user_id = e.user_id
       and not exists (select 1 from payments r where r.provider = p.provider and r.provider_txn_id = p.provider_txn_id
                         and r.status = 'refunded')
       and (p.provider <> 'razorpay' or exists (select 1 from checkout_orders o where o.payment_id = p.id and o.status = 'paid'))
       and not exists (select 1 from payment_disputes d where d.provider = p.provider and d.provider_payment_id = p.provider_txn_id
                         and d.status in ('open', 'lost')));
$$;
revoke all on function public.study_purchase_verified(public.study_enrollments) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Shared certificate functions without the 'live' rule
-- ---------------------------------------------------------------------
create or replace function public.study_certificate_access_ok(e public.study_enrollments, pr public.study_certificate_programs)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when e.id is null then false
    when coalesce(pr.admin_grant_needs_flag, false) then
      not coalesce(e.is_pilot, false) and e.access_source <> 'pilot'
      and (e.access_source = 'purchase' or public.study_purchase_verified(e)
           or (e.access_source = 'admin' and e.certificate_eligible))
    else public.study_enrollment_paid(e) end;
$$;

create or replace function public.study_certificate_status(p_course_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  e study_enrollments; k study_course_completions; pr study_certificate_programs; c study_certificates;
  v_paid boolean; v_done boolean; v_active boolean; v_written boolean;
begin
  if not public.is_active_user() then return jsonb_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into pr from study_certificate_programs where course_code = upper(p_course_code) and is_enabled;
  select en.* into e from study_enrollments en join study_courses co on co.id = en.course_id
   where co.code = upper(p_course_code) and en.user_id = auth.uid();
  if e.id is not null then select * into k from study_course_completions where enrollment_id = e.id; end if;
  if k.id is not null then select * into c from study_certificates where completion_id = k.id; end if;
  v_paid := public.study_certificate_access_ok(e, pr);
  v_done := k.id is not null;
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
    'conditions', case when pr.course_code is null or e.id is null then null else public.study_certificate_conditions(e, pr) end,
    'suggested_name', coalesce(c.name_on_certificate, k.learner_name),
    'certificate', case when c.id is null then null else public.study_certificate_json(c) end);
end $$;

create or replace function public.study_claim_certificate(p_course_code text, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  e study_enrollments; k study_course_completions; pr study_certificate_programs; c study_certificates;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_code text; v_token uuid := gen_random_uuid(); v_try int := 0;
begin
  if not public.is_active_user() then return jsonb_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into pr from study_certificate_programs where course_code = upper(p_course_code) and is_enabled;
  if pr.course_code is null then return jsonb_build_object('ok', false, 'error', 'not_offered'); end if;
  select en.* into e from study_enrollments en join study_courses co on co.id = en.course_id
   where co.code = pr.course_code and en.user_id = auth.uid();
  if e.id is null or e.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'not_enrolled'); end if;
  perform 1 from study_enrollments where id = e.id for update;
  select * into e from study_enrollments where id = e.id;

  select * into k from study_course_completions where enrollment_id = e.id;
  if k.id is null then return jsonb_build_object('ok', false, 'error', 'course_incomplete'); end if;

  select * into c from study_certificates where completion_id = k.id for update;
  if c.status = 'issued' then
    if c.revoked_at is not null then return jsonb_build_object('ok', false, 'error', 'certificate_revoked'); end if;
    -- An issued certificate stays available after access ends (no new generation, see below).
    return jsonb_build_object('ok', true, 'state', 'issued', 'certificate', public.study_certificate_json(c));
  end if;
  if not public.study_certificate_access_ok(e, pr) then return jsonb_build_object('ok', false, 'error', 'purchase_required'); end if;
  if coalesce(pr.require_active_access, false) and not public.study_has_access(e) then
    return jsonb_build_object('ok', false, 'error', 'access_expired');
  end if;
  if not public.study_certificate_written_ok(e, pr) then return jsonb_build_object('ok', false, 'error', 'written_incomplete'); end if;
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
                                                'certificate_eligible', e.certificate_eligible));
  return jsonb_build_object('ok', true, 'state', 'claimed', 'claim_token', v_token,
    'certificate', public.study_certificate_json(c) || jsonb_build_object(
      'id', c.id, 'user_id', c.user_id, 'short_title', c.short_title, 'categories', c.categories, 'wording', c.wording,
      'template', c.template, 'issuer', pr.issuer, 'signatory_name', pr.signatory_name, 'signatory_title', pr.signatory_title,
      'statement', pr.statement));
end $$;

create or replace function public.study_certificate_file(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c study_certificates;
begin
  select * into c from study_certificates where certificate_code = upper(p_code) and status = 'issued';
  if c.id is null or not public.is_active_user() or not (c.user_id = auth.uid() or public.is_admin()) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if c.revoked_at is not null and not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'storage_key', c.storage_key, 'sha256', c.file_sha256, 'bytes', c.file_bytes,
                            'certificate_code', c.certificate_code, 'course_code', c.course_code);
end $$;

create or replace function public.study_verify_certificate(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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
    v_valid := e.id is not null and e.status <> 'revoked';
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

-- ---------------------------------------------------------------------
-- 3. Stop the exam-expiry job
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'iparkar-live-exam-expiry';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. Drop the live-course functions, then the live-course tables
-- ---------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname ~ '^(live_|admin_live_|service_live_)'
  loop
    execute format('drop function %s cascade', f);
  end loop;
end $$;

drop table if exists
  public.live_exam_answers, public.live_exam_attempts, public.live_exam_accommodations, public.live_exam_keys,
  public.live_exam_items, public.live_exam_sections, public.live_exam_forms,
  public.live_practical_submissions, public.live_practicals,
  public.live_makeups, public.live_attendance, public.live_cohort_members, public.live_sessions, public.live_cohorts,
  public.live_session_plan, public.live_course_settings
  cascade;

-- ---------------------------------------------------------------------
-- 5. Delete the OHBP data
-- ---------------------------------------------------------------------
do $$
declare
  v_course uuid := (select id from public.study_courses where code = 'OHBP');
  v_scorm uuid[] := array(select id from public.scorm_courses where code in ('ohbp-study', 'ohbp-slides'));
  v_modules text[] := array(select id::text from public.scorm_modules where course_id = any(v_scorm));
  v_enrol text[] := array(select id::text from public.study_enrollments where course_id = v_course);
  v_certs text[] := array(select certificate_code from public.study_certificates where course_code = 'OHBP');
begin
  -- Audit-log entries about OHBP.
  delete from public.audit_logs a
   where a.action like 'live.%'
      or a.entity_id = any(v_modules) or a.entity_id = any(v_enrol) or a.entity_id = any(v_certs)
      or a.entity_id ilike '%ohbp%'
      or a.details::text ilike '%ohbp%'
      or (v_course is not null and a.details::text ilike '%' || v_course::text || '%');

  -- The certificate (issued certificates are normally undeletable; the guard is lifted for this statement only).
  alter table public.study_certificates disable trigger study_certificates_guard;
  delete from public.study_certificates where course_code = 'OHBP';
  alter table public.study_certificates enable trigger study_certificates_guard;
  delete from public.study_certificate_programs where course_code = 'OHBP';

  -- SCORM courses (modules and attempts cascade).
  delete from public.scorm_courses where id = any(v_scorm);

  if v_course is not null then
    delete from public.study_course_completions where course_id = v_course;
    delete from public.study_enrollments where course_id = v_course;       -- progress, purchases cascade
    delete from public.study_products where course_id = v_course;
    update public.payments set study_course_id = null where study_course_id = v_course;
    delete from public.checkout_orders where study_course_id = v_course;
    delete from public.study_course_versions where course_id = v_course;   -- domains, resources, quizzes cascade
    delete from public.study_courses where id = v_course;
  end if;
end $$;
