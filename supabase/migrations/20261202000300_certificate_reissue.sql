-- =====================================================================
-- Certificate reissue for a name correction (brief §9.3: "Reissue (for a name correction) keeps the same code and date
-- of completion; log it").
--
-- Two steps, like first issue:
--   1. admin_study_reissue_claim (admin session): checks the certificate is issued and not revoked, checks the new
--      name, and stores a reissue token + the pending name. Returns the data the server needs to render the PDF.
--   2. The server renders the PDF with the new name (same code, same completion date, same date of issue), stores it
--      under a NEW key (the old PDF is kept), then service_finalize_study_certificate_reissue (service role) swaps
--      the name and file on the record and writes a history row and an audit entry.
--   On failure, service_release_study_certificate_reissue clears the pending reissue.
--
-- study_certificates_guard still blocks every change to an issued certificate, except that the finalize function may
-- change name_on_certificate / storage_key / file_sha256 / file_bytes for that one row (transaction-local setting).
-- Code, completion, learner, title, hours, completed_at and issued_at never change.
-- Additive and re-runnable.
-- =====================================================================

alter table public.study_certificates add column if not exists reissue_token uuid;
alter table public.study_certificates add column if not exists reissue_name text;
alter table public.study_certificates add column if not exists reissue_claimed_at timestamptz;
alter table public.study_certificates add column if not exists reissue_reason text;
alter table public.study_certificates add column if not exists reissue_by uuid references public.profiles (id) on delete set null;
alter table public.study_certificates add column if not exists reissued_at timestamptz;
alter table public.study_certificates add column if not exists reissue_count int not null default 0;

create table if not exists public.study_certificate_reissues (
  id uuid primary key default gen_random_uuid(),
  certificate_id uuid not null references public.study_certificates (id) on delete cascade,
  certificate_code text not null,
  old_name text not null,
  new_name text not null,
  old_storage_key text,
  old_sha256 text,
  new_storage_key text not null,
  new_sha256 text not null,
  reason text not null,
  reissued_by uuid references public.profiles (id) on delete set null,
  reissued_at timestamptz not null default now()
);
create index if not exists study_certificate_reissues_cert_idx on public.study_certificate_reissues (certificate_id, reissued_at);
alter table public.study_certificate_reissues enable row level security;
revoke all on public.study_certificate_reissues from anon, authenticated;

-- ---------- guard: allow the reissue finalize to change the name and file of one row ----------
create or replace function public.study_certificates_guard() returns trigger
language plpgsql set search_path = public as $$
declare v_reissue boolean;
begin
  if tg_op = 'DELETE' then
    -- A cascade from deleting the learner's profile (account erasure) runs at trigger depth > 1 and is allowed.
    if old.status = 'issued' and pg_trigger_depth() = 1 then
      raise exception 'issued certificates cannot be deleted';
    end if;
    return old;
  end if;
  v_reissue := coalesce(current_setting('ipl.cert_reissue', true), '') = old.id::text;
  if old.status = 'issued' then
    if new.status is distinct from old.status
       or new.certificate_code is distinct from old.certificate_code or new.issued_at is distinct from old.issued_at
       or new.completed_at is distinct from old.completed_at or new.user_id is distinct from old.user_id
       or new.certificate_title is distinct from old.certificate_title or new.hours is distinct from old.hours
       or (not v_reissue and (new.name_on_certificate is distinct from old.name_on_certificate
             or new.storage_key is distinct from old.storage_key or new.file_sha256 is distinct from old.file_sha256)) then
      raise exception 'issued certificates are immutable';
    end if;
  end if;
  if new.certificate_code is distinct from old.certificate_code or new.completion_id is distinct from old.completion_id
     or new.user_id is distinct from old.user_id then
    raise exception 'certificate identity is immutable';
  end if;
  return new;
end $$;

-- ---------- step 1: admin claim ----------
create or replace function public.admin_study_reissue_claim(p_code text, p_name text, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c study_certificates; pr study_certificate_programs;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_token uuid := gen_random_uuid();
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if coalesce(btrim(p_reason), '') = '' then return jsonb_build_object('ok', false, 'error', 'reason_required'); end if;
  select * into c from study_certificates where certificate_code = upper(btrim(p_code)) for update;
  if c.id is null or c.status <> 'issued' then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if c.revoked_at is not null then return jsonb_build_object('ok', false, 'error', 'certificate_revoked'); end if;
  if not public.study_certificate_name_ok(v_name) then return jsonb_build_object('ok', false, 'error', 'invalid_name'); end if;
  if v_name = c.name_on_certificate then return jsonb_build_object('ok', false, 'error', 'same_name'); end if;
  if c.reissue_token is not null and c.reissue_claimed_at > now() - interval '2 minutes' then
    return jsonb_build_object('ok', false, 'error', 'in_progress');
  end if;
  select * into pr from study_certificate_programs where course_code = c.course_code;
  update study_certificates set reissue_token = v_token, reissue_name = v_name, reissue_claimed_at = now(),
         reissue_reason = btrim(p_reason), reissue_by = auth.uid()
   where id = c.id returning * into c;
  perform public.write_audit('study_certificate_reissue_claimed', 'study_certificate', c.certificate_code,
                             jsonb_build_object('reason', btrim(p_reason)));
  return jsonb_build_object('ok', true, 'state', 'claimed', 'claim_token', v_token, 'reissue', c.reissue_count + 1,
    'certificate', public.study_certificate_json(c) || jsonb_build_object(
      'name_on_certificate', v_name, 'previous_name', c.name_on_certificate,
      'id', c.id, 'user_id', c.user_id, 'short_title', c.short_title, 'categories', c.categories, 'wording', c.wording,
      'template', c.template, 'issuer', pr.issuer, 'signatory_name', pr.signatory_name, 'signatory_title', pr.signatory_title,
      'statement', pr.statement));
end $$;

-- ---------- step 2: service finalize ----------
create or replace function public.service_finalize_study_certificate_reissue(p_certificate uuid, p_token uuid,
  p_storage_key text, p_sha256 text, p_bytes int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c study_certificates; v_old study_certificates;
begin
  select * into v_old from study_certificates where id = p_certificate for update;
  if v_old.id is null or v_old.status <> 'issued' then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_old.reissue_token is distinct from p_token or p_token is null then
    return jsonb_build_object('ok', false, 'error', 'claim_lost');
  end if;
  if v_old.revoked_at is not null then return jsonb_build_object('ok', false, 'error', 'certificate_revoked'); end if;
  perform set_config('ipl.cert_reissue', v_old.id::text, true);
  update study_certificates set name_on_certificate = v_old.reissue_name, storage_key = p_storage_key,
         file_sha256 = p_sha256, file_bytes = p_bytes, reissued_at = now(), reissue_count = reissue_count + 1,
         reissue_token = null, reissue_name = null, reissue_claimed_at = null, reissue_reason = null, reissue_by = null
   where id = v_old.id returning * into c;
  perform set_config('ipl.cert_reissue', '', true);
  insert into study_certificate_reissues (certificate_id, certificate_code, old_name, new_name, old_storage_key, old_sha256,
                                          new_storage_key, new_sha256, reason, reissued_by)
  values (c.id, c.certificate_code, v_old.name_on_certificate, c.name_on_certificate, v_old.storage_key, v_old.file_sha256,
          p_storage_key, p_sha256, v_old.reissue_reason, v_old.reissue_by);
  insert into audit_logs (actor_id, action, entity, entity_id, details)
  values (v_old.reissue_by, 'study_certificate_reissued', 'study_certificate', c.certificate_code,
          jsonb_build_object('old_name', v_old.name_on_certificate, 'new_name', c.name_on_certificate,
                             'reason', v_old.reissue_reason, 'reissue', c.reissue_count, 'sha256', p_sha256, 'bytes', p_bytes));
  -- The learner's address, for the reissue email (service role only, so it never reaches the admin page).
  return jsonb_build_object('ok', true, 'state', 'reissued', 'certificate', public.study_certificate_json(c),
    'email', (select u.email from auth.users u where u.id = c.user_id));
end $$;

-- Failure path (service role only).
create or replace function public.service_release_study_certificate_reissue(p_certificate uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update study_certificates set reissue_token = null, reissue_name = null, reissue_claimed_at = null,
         reissue_reason = null, reissue_by = null
   where id = p_certificate and reissue_token = p_token;
  return jsonb_build_object('ok', found);
end $$;

-- ---------- admin list: add the reissue count and history ----------
create or replace function public.admin_study_certificates(p_course_code text, p_user uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.is_admin() then jsonb_build_object('ok', false, 'error', 'forbidden') else
    jsonb_build_object('ok', true, 'certificates', coalesce((
      select jsonb_agg(jsonb_build_object('certificate_code', c.certificate_code, 'user_id', c.user_id,
               'name', c.name_on_certificate, 'course_code', c.course_code, 'issued_at', c.issued_at,
               'revoked_at', c.revoked_at, 'revoked_reason', c.revoked_reason,
               'reissue_count', c.reissue_count, 'reissued_at', c.reissued_at,
               'reissues', coalesce((select jsonb_agg(jsonb_build_object('old_name', r.old_name, 'new_name', r.new_name,
                                        'reason', r.reason, 'reissued_at', r.reissued_at) order by r.reissued_at)
                                       from study_certificate_reissues r where r.certificate_id = c.id), '[]'::jsonb))
             order by c.issued_at desc)
        from study_certificates c
       where c.status = 'issued' and (p_course_code is null or c.course_code = upper(p_course_code))
         and (p_user is null or c.user_id = p_user)), '[]'::jsonb)) end;
$$;

-- ---------- grants ----------
revoke all on function public.admin_study_reissue_claim(text, text, text),
  public.service_finalize_study_certificate_reissue(uuid, uuid, text, text, int),
  public.service_release_study_certificate_reissue(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_study_reissue_claim(text, text, text) to authenticated;
grant execute on function public.service_finalize_study_certificate_reissue(uuid, uuid, text, text, int),
  public.service_release_study_certificate_reissue(uuid, uuid) to service_role;
