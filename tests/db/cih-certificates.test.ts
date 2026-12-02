/* eslint-disable @typescript-eslint/no-explicit-any -- test fixtures read untyped JSON */
import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { DB, createDb, createUser, rpc } from "./harness";

/**
 * CIH-SPS certificate rules (migration 20261202000200_cih_certificate.sql, brief §9 and §11.7), on a small synthetic
 * course shaped like CIH-SPS: a lesson (1.1) with a knowledge check, an applied case (1.90) with one written answer,
 * and a chapter quiz (1.99). Lesson content is synthetic; the real content is not in this public repository.
 */
const SHA = "b".repeat(64);
const pkg = {
  course: { code: "CIH-SPS", title: "CIH Self Paced Study Course", version: "9.9.9-test" },
  source: { title: "[TEST]", edition: "test", stated_blueprint: "test", blueprint_note: "test" },
  domains: [{ domain: 1, title: "Module 1", weight: 2 }],
  chapters: [
    { id: "1.1", domain: 1, sort_order: 1, title: "Lesson", objectives: [], prerequisite: false,
      sections: [{ code: "lesson", sort_order: 1, title: "[TEST] Lesson", blocks: [{ type: "text", md: "Synthetic." }],
        activities: [{ code: "kc-1-1-1", kind: "single_choice", spec: { prompt: "Pick b", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }] },
          answer_key: { correct: "b" }, sample_response: { choice: "b" }, feedback: { explanation: "B." } }] }] },
    { id: "1.90", domain: 1, sort_order: 2, title: "Applied case", objectives: [], prerequisite: false,
      sections: [{ code: "applied-case", sort_order: 1, title: "[TEST] Case", blocks: [{ type: "text", md: "Synthetic case." }],
        activities: [{ code: "case-1-1", kind: "self_check", spec: { prompt: "Discuss." }, answer_key: {},
          sample_response: { text: "Answer." }, feedback: { explanation: "What a strong answer covers." } }] }] },
    { id: "1.99", domain: 1, sort_order: 3, title: "Chapter quiz", objectives: [], prerequisite: false,
      sections: [{ code: "quiz", sort_order: 1, title: "Chapter quiz", required: false, blocks: [{ type: "quiz" }], activities: [] }] },
  ],
};
const pool = Array.from({ length: 20 }, (_, i) => ({
  code: `q-${i + 1}`, objective: (i % 4) + 1, review_chapter: "1.1",
  spec: { prompt: `[TEST] ${i + 1}`, options: ["a", "b", "c", "d"].map((id) => ({ id, text: id })) },
  answer_key: { correct: "b" }, feedback: { explanation: "b" },
}));
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

let db: DB;
let admin: string, versionId: string;
const ids: Record<string, string> = {};

async function chapter(code: string) {
  return (await db.query<{ id: string }>(`select id from study_chapters where version_id = $1 and code = $2`, [versionId, code])).rows[0].id;
}
/** Studies the whole course; the case answer has `caseWords` words. Returns the last finish result. */
async function completeCourse(uid: string, caseWords = 60) {
  for (const code of ["1.1", "1.90"]) {
    const c = await rpc(db, uid, "get_study_chapter", ["CIH-SPS", code], ["text", "text"]);
    for (const s of c.sections) {
      await rpc(db, uid, "study_open_section", [s.id], ["uuid"]);
      await rpc(db, uid, "study_ack_section", [s.id], ["uuid"]);
      for (const a of s.activities) {
        const resp = a.kind === "self_check" ? { text: words(caseWords) } : { choice: "a" };
        const r = await rpc(db, uid, "study_submit_activity", [a.id, JSON.stringify(resp), randomUUID()], ["uuid", "jsonb", "uuid"]);
        await rpc(db, uid, "study_ack_feedback", [r.attempt_id], ["uuid"]);
      }
    }
    expect((await rpc(db, uid, "study_finish_chapter", [await chapter(code)], ["uuid"])).ok).toBe(true);
  }
  const q = await chapter("1.99");
  const s = await rpc(db, uid, "study_quiz_start", [q], ["uuid"]);
  const r = await rpc(db, uid, "study_quiz_submit", [s.attempt, JSON.stringify(Object.fromEntries(s.items.map((i: any) => [i.id, "b"])))], ["uuid", "jsonb"]);
  expect(r.passed).toBe(true);
  return rpc(db, uid, "study_finish_chapter", [q], ["uuid"]);
}
const status = (uid: string) => rpc(db, uid, "study_certificate_status", ["CIH-SPS"], ["text"]);
const claim = (uid: string, name = "Test Learner") => rpc(db, uid, "study_claim_certificate", ["CIH-SPS", name], ["text", "text"]);
async function finalize(id: string, token: string) {
  await db.exec("set role service_role");
  try {
    return (await db.query<{ r: any }>(`select public.service_finalize_study_certificate($1::uuid, $2::uuid, $3, $4, 1234) as r`,
      [id, token, `certificates/x/${id}.pdf`, SHA])).rows[0].r;
  } finally { await db.exec("reset role"); }
}
async function issue(uid: string) {
  const c = await claim(uid);
  expect(c).toMatchObject({ ok: true, state: "claimed" });
  expect((await finalize(c.certificate.id, c.claim_token)).ok).toBe(true);
  return c.certificate.certificate_code as string;
}
async function setAccess(uid: string, source: string, opts: { expired?: boolean; flag?: boolean } = {}) {
  await db.query(`update study_enrollments set is_pilot = false, access_source = $2, certificate_eligible = $3,
                    access_expires_at = case when $4 then now() - interval '1 day' else now() + interval '300 days' end where user_id = $1`,
    [uid, source, !!opts.flag, !!opts.expired]);
}

beforeAll(async () => {
  db = await createDb();
  admin = await createUser(db, { username: "admin", role: "admin" });
  for (const u of ["trial", "paidIncomplete", "paid", "shortCase", "expired", "expiredIssued", "grant", "grantFlag"]) ids[u] = await createUser(db, { username: u.toLowerCase() });
  const res = await rpc(db, admin, "admin_study_import", [JSON.stringify(pkg)], ["jsonb"]);
  expect(res.ok).toBe(true);
  versionId = res.version_id;
  expect((await rpc(db, admin, "admin_study_import_quiz", [JSON.stringify({ course: "CIH-SPS", version: "9.9.9-test", chapter: "1.99", items_per_attempt: 10, pass_percent: 70, items: pool })], ["jsonb"])).ok).toBe(true);
  for (const u of Object.values(ids)) expect((await rpc(db, admin, "admin_study_enroll", [u, versionId, true], ["uuid", "uuid", "boolean"])).ok).toBe(true);
  await setAccess(ids.trial, "trial");
  for (const u of ["paidIncomplete", "paid", "shortCase", "expired", "expiredIssued"]) await setAccess(ids[u], "purchase");
  await setAccess(ids.grant, "admin");
  await setAccess(ids.grantFlag, "admin");
}, 300_000);

describe("CIH-SPS certificate", () => {
  it("seeds the programme: 40 h, CIH signatory, IPL-CIHS prefix, D7 flag rule, 50-word cases", async () => {
    const p = (await db.query<any>(`select * from study_certificate_programs where course_code = 'CIH-SPS'`)).rows[0];
    expect(p).toMatchObject({ template: "nordic-a4-landscape-v1", signatory_name: "Imran Parkar, CIH, CSP", signatory_title: "Course director",
      code_prefix: "CIHS", admin_grant_needs_flag: true, require_active_access: true, min_written_words: 50, completion_rule: "chapters" });
    expect(Number(p.hours)).toBe(40);
    // Other programmes are unchanged.
    const pmp = (await db.query<any>(`select * from study_certificate_programs where course_code = 'PMP-SPS'`)).rows[0];
    expect(pmp).toMatchObject({ code_prefix: null, admin_grant_needs_flag: false, require_active_access: false, min_written_words: null });
  });

  it("trial learner: can finish the course but is never issued a certificate", async () => {
    await completeCourse(ids.trial);
    const s = await status(ids.trial);
    expect(s).toMatchObject({ offered: true, paid: false, completed: true, eligible: false, certificate: null });
    expect(s.conditions).toMatchObject({ sections: { done: 2, total: 2 }, quizzes: { passed: 1, total: 1 }, written: { done: 1, total: 1, min_words: 50 } });
    expect((await claim(ids.trial)).error).toBe("purchase_required");
    expect((await db.query(`select 1 from study_certificates where user_id = $1`, [ids.trial])).rows).toHaveLength(0);
  });

  it("paid learner, course incomplete: blocked", async () => {
    const s = await status(ids.paidIncomplete);
    expect(s).toMatchObject({ paid: true, completed: false, eligible: false });
    expect(s.conditions.quizzes).toEqual({ passed: 0, total: 1 });
    expect((await claim(ids.paidIncomplete)).error).toBe("course_incomplete");
  });

  it("paid learner whose case answer is 50 words or fewer: blocked until it is longer", async () => {
    await completeCourse(ids.shortCase, 50);
    const s = await status(ids.shortCase);
    expect(s).toMatchObject({ completed: true, written_ok: false, eligible: false });
    expect(s.conditions.written).toMatchObject({ done: 0, total: 1 });
    expect((await claim(ids.shortCase)).error).toBe("written_incomplete");
    // A longer resubmission counts (latest answer wins).
    const c = await rpc(db, ids.shortCase, "get_study_chapter", ["CIH-SPS", "1.90"], ["text", "text"]);
    await rpc(db, ids.shortCase, "study_submit_activity", [c.sections[0].activities[0].id, JSON.stringify({ text: words(51) }), randomUUID()], ["uuid", "jsonb", "uuid"]);
    expect((await status(ids.shortCase)).eligible).toBe(true);
  });

  it("paid learner, all four conditions met: issued with an IPL-CIHS code that verifies", async () => {
    await completeCourse(ids.paid);
    expect((await status(ids.paid)).eligible).toBe(true);
    const code = await issue(ids.paid);
    expect(code).toMatch(/^IPL-CIHS-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    // One certificate per learner per course: a second claim returns the same one.
    expect(await claim(ids.paid, "Another Name")).toMatchObject({ ok: true, state: "issued", certificate: { certificate_code: code, name_on_certificate: "Test Learner" } });
    const v = await rpc(db, ids.trial, "study_verify_certificate", [code], ["text"]);
    expect(v).toMatchObject({ found: true, valid: true, hours: 40, issuer: "iParkar Learning", name: "Test Learner" });
    expect(v.course_title).toContain("CIH");
  });

  it("expired paid access, course complete: no new certificate; an issued one stays downloadable", async () => {
    await completeCourse(ids.expired);
    await completeCourse(ids.expiredIssued);
    const code = await issue(ids.expiredIssued);
    await setAccess(ids.expired, "purchase", { expired: true });
    await setAccess(ids.expiredIssued, "purchase", { expired: true });
    expect((await status(ids.expired)).eligible).toBe(false);
    expect((await claim(ids.expired)).error).toBe("access_expired");
    expect(await claim(ids.expiredIssued)).toMatchObject({ ok: true, state: "issued" });
    expect((await rpc(db, ids.expiredIssued, "study_certificate_file", [code], ["text"])).ok).toBe(true);
  });

  it("admin grant without 'Certificate eligible' is blocked; with it the certificate is issued", async () => {
    await completeCourse(ids.grant);
    await completeCourse(ids.grantFlag);
    expect((await status(ids.grant)).paid).toBe(false);
    expect((await claim(ids.grant)).error).toBe("purchase_required");
    // Only admins can set the flag, and a reason is required.
    expect((await rpc(db, ids.grantFlag, "admin_study_set_certificate_eligible", [await enrollment(ids.grantFlag), true, "self"], ["uuid", "boolean", "text"])).error).toBe("forbidden");
    expect((await rpc(db, admin, "admin_study_set_certificate_eligible", [await enrollment(ids.grantFlag), true, " "], ["uuid", "boolean", "text"])).error).toBe("reason_required");
    expect((await rpc(db, admin, "admin_study_set_certificate_eligible", [await enrollment(ids.grantFlag), true, "Scholarship"], ["uuid", "boolean", "text"])).ok).toBe(true);
    expect((await status(ids.grantFlag)).conditions.access).toMatchObject({ eligible_access: true, certificate_eligible_flag: true, source: "admin" });
    expect(await issue(ids.grantFlag)).toMatch(/^IPL-CIHS-/);
  });

  it("admin revocation: verify shows revoked, the learner can no longer download it; reinstating restores it", async () => {
    const code = (await claim(ids.paid)).certificate.certificate_code;
    expect((await rpc(db, ids.paid, "admin_study_revoke_certificate", [code, true, "x"], ["text", "boolean", "text"])).error).toBe("forbidden");
    expect((await rpc(db, admin, "admin_study_revoke_certificate", [code, true, "Chargeback"], ["text", "boolean", "text"])).ok).toBe(true);
    expect(await rpc(db, ids.trial, "study_verify_certificate", [code], ["text"])).toMatchObject({ found: true, valid: false, revoked: true });
    expect((await rpc(db, ids.paid, "study_certificate_file", [code], ["text"])).error).toBe("not_found");
    expect((await claim(ids.paid)).error).toBe("certificate_revoked");
    expect((await rpc(db, admin, "study_certificate_file", [code], ["text"])).ok).toBe(true);
    const list = await rpc(db, admin, "admin_study_certificates", ["CIH-SPS", null], ["text", "uuid"]);
    expect(list.certificates.find((c: any) => c.certificate_code === code)).toMatchObject({ revoked_reason: "Chargeback" });
    expect((await rpc(db, admin, "admin_study_revoke_certificate", [code, false, "Resolved"], ["text", "boolean", "text"])).ok).toBe(true);
    const back = await rpc(db, ids.trial, "study_verify_certificate", [code], ["text"]);
    expect(back.valid).toBe(true);
    expect(back).not.toHaveProperty("revoked");
    expect((await rpc(db, ids.paid, "admin_study_certificates", ["CIH-SPS", null], ["text", "uuid"])).error).toBe("forbidden");
  });

  it("name-correction reissue: same code, completion and issue dates; new file; logged; guard still holds", async () => {
    const code = (await claim(ids.paid)).certificate.certificate_code;
    const row = async () => (await db.query<any>(`select * from study_certificates where certificate_code = $1`, [code])).rows[0];
    const before = await row();
    const rc = (uid: string, name: string, reason = "Learner's request") =>
      rpc(db, uid, "admin_study_reissue_claim", [code, name, reason], ["text", "text", "text"]);
    expect((await rc(ids.paid, "Test M. Learner")).error).toBe("forbidden");
    expect((await rc(admin, "Test M. Learner", " ")).error).toBe("reason_required");
    expect((await rc(admin, "Test Learner")).error).toBe("same_name");
    expect((await rc(admin, "T3st")).error).toBe("invalid_name");
    expect((await rpc(db, admin, "admin_study_reissue_claim", ["IPL-CIHS-0000-0000", "Test M. Learner", "x"], ["text", "text", "text"])).error).toBe("not_found");

    const c = await rc(admin, "Test M. Learner");
    expect(c).toMatchObject({ ok: true, state: "claimed", reissue: 1 });
    expect(c.certificate).toMatchObject({ certificate_code: code, name_on_certificate: "Test M. Learner", previous_name: "Test Learner" });
    expect(new Date(c.certificate.issued_at).getTime()).toBe(new Date(before.issued_at).getTime());
    expect((await rc(admin, "Test X. Learner")).error).toBe("in_progress");

    // Learners and admins cannot call the service functions; a wrong token is refused.
    await expect(rpc(db, admin, "service_finalize_study_certificate_reissue", [before.id, c.claim_token, "k", "c".repeat(64), 1],
      ["uuid", "uuid", "text", "text", "int"])).rejects.toThrow(/permission denied/);
    const svc = async (sql: string, args: unknown[]) => {
      await db.exec("set role service_role");
      try { return (await db.query<{ r: any }>(sql, args)).rows[0].r; } finally { await db.exec("reset role"); }
    };
    const fin = (token: string) => svc(`select public.service_finalize_study_certificate_reissue($1::uuid, $2::uuid, $3, $4, 2345) as r`,
      [before.id, token, `certificates/x/${code}-r1.pdf`, "c".repeat(64)]);
    expect((await fin(randomUUID())).error).toBe("claim_lost");
    const done = await fin(c.claim_token);
    expect(done.ok).toBe(true);
    expect(done.email).toBe((await db.query<any>(`select email from auth.users where id = $1`, [ids.paid])).rows[0].email);
    expect((await fin(c.claim_token)).error).toBe("claim_lost");

    const after = await row();
    expect(after).toMatchObject({ certificate_code: code, name_on_certificate: "Test M. Learner", storage_key: `certificates/x/${code}-r1.pdf`,
      file_sha256: "c".repeat(64), file_bytes: 2345, reissue_count: 1, status: "issued", reissue_token: null });
    expect(after.issued_at.getTime()).toBe(before.issued_at.getTime());
    expect(after.completed_at.getTime()).toBe(before.completed_at.getTime());
    expect(await rpc(db, ids.trial, "study_verify_certificate", [code], ["text"])).toMatchObject({ found: true, valid: true });
    expect((await rpc(db, ids.paid, "study_certificate_file", [code], ["text"])).storage_key).toBe(`certificates/x/${code}-r1.pdf`);

    const hist = (await db.query<any>(`select * from study_certificate_reissues where certificate_code = $1`, [code])).rows;
    expect(hist).toHaveLength(1);
    expect(hist[0]).toMatchObject({ old_name: "Test Learner", new_name: "Test M. Learner", old_storage_key: before.storage_key, reason: "Learner's request", reissued_by: admin });
    const audit = (await db.query<any>(`select actor_id, details from audit_logs where action = 'study_certificate_reissued' and entity_id = $1`, [code])).rows;
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor_id: admin, details: { old_name: "Test Learner", new_name: "Test M. Learner" } });
    const list = await rpc(db, admin, "admin_study_certificates", ["CIH-SPS", ids.paid], ["text", "uuid"]);
    expect(list.certificates[0]).toMatchObject({ reissue_count: 1, reissues: [{ old_name: "Test Learner", new_name: "Test M. Learner" }] });

    // The guard still blocks a direct name change outside the reissue function.
    await expect(db.query(`update study_certificates set name_on_certificate = 'Someone Else' where certificate_code = $1`, [code])).rejects.toThrow(/immutable/);
    await expect(db.query(`update study_certificates set issued_at = now() - interval '9 days' where certificate_code = $1`, [code])).rejects.toThrow(/immutable/);

    // Release clears a pending reissue; a revoked certificate cannot be reissued.
    const c2 = await rc(admin, "Test Learner");
    expect((await svc(`select public.service_release_study_certificate_reissue($1::uuid, $2::uuid) as r`, [before.id, c2.claim_token])).ok).toBe(true);
    expect((await row()).reissue_token).toBeNull();
    expect((await rpc(db, admin, "admin_study_revoke_certificate", [code, true, "Test"], ["text", "boolean", "text"])).ok).toBe(true);
    expect((await rc(admin, "Test Learner")).error).toBe("certificate_revoked");
    expect((await rpc(db, admin, "admin_study_revoke_certificate", [code, false, "Test"], ["text", "boolean", "text"])).ok).toBe(true);
  });
});

async function enrollment(uid: string) {
  return (await db.query<{ id: string }>(`select id from study_enrollments where user_id = $1`, [uid])).rows[0].id;
}
