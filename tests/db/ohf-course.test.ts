import { beforeAll, describe, expect, it } from "vitest";
import { DB, createDb, createUser, rpc } from "./harness";

/** Migration 20261206000100: free course "Foundations of Occupational Hygiene" (ohf), its certificate and the larger suspend_data. */
let db: DB;
let ana: string, ben: string;
const SHA = "b".repeat(64);

async function asService(sql: string, params: unknown[] = []): Promise<Record<string, unknown>> {
  await db.exec("set role service_role");
  try { return (await db.query<{ r: Record<string, unknown> }>(sql, params)).rows[0].r; } finally { await db.exec("reset role"); }
}
const launch = (uid: string) => rpc(db, uid, "scorm_launch", ["ohf", "course"], ["text", "text"]);
const commit = (uid: string, data: Record<string, unknown>, finish = false) =>
  rpc(db, uid, "scorm_commit", ["ohf", "course", JSON.stringify(data), finish], ["text", "text", "jsonb", "boolean"]);
const err = async (p: Promise<unknown>) => { try { await p; return ""; } catch (e) { return String((e as Error).message); } };

beforeAll(async () => {
  db = await createDb();
  ana = await createUser(db, { username: "ana" });
  ben = await createUser(db, { username: "ben" });
  await db.query(`update public.profiles set full_name = 'Heena Parkar' where id = $1`, [ana]);
}, 120_000);

describe("Foundations of Occupational Hygiene", () => {
  it("is a published free course with one module, mastery 60", async () => {
    const c = await rpc(db, ana, "scorm_get_course", ["ohf"], ["text"]);
    expect(c).toMatchObject({ code: "ohf", title: "Foundations of Occupational Hygiene", status: "published" });
    expect((c.modules as unknown[]).length).toBe(1);
    expect((await launch(ana)).cmi).toMatchObject({ student_name: "Heena Parkar", mastery_score: "60", entry: "ab-initio" });
  });

  it("keeps long progress data (up to 64000 characters) and refuses more", async () => {
    const big = JSON.stringify({ reflect: "x".repeat(30_000) });
    await commit(ana, { lesson_status: "incomplete", lesson_location: "#unit-3", suspend_data: big });
    expect((await launch(ana)).cmi).toMatchObject({ lesson_status: "incomplete", suspend_data: big, entry: "resume" });
    expect(await err(commit(ana, { suspend_data: "x".repeat(64_001) }))).toMatch(/suspend_data_too_long/);
  });

  it("offers the OHF certificate only after the course is passed", async () => {
    const s0 = await rpc(db, ana, "scorm_certificate_status", ["ohf"], ["text"]);
    expect(s0).toMatchObject({ ok: true, offered: true, course_code: "OHF", completed: false, certificate: null });
    expect(Number(s0.hours)).toBe(30);
    expect(await rpc(db, ana, "scorm_claim_certificate", ["OHF", "Heena Parkar"], ["text", "text"])).toMatchObject({ ok: false, error: "course_incomplete" });

    await commit(ana, { lesson_status: "passed", score_raw: "85" }, true);
    expect(await rpc(db, ana, "scorm_certificate_status", ["ohf"], ["text"])).toMatchObject({ completed: true });
    const r = await rpc(db, ana, "scorm_claim_certificate", ["OHF", "Heena Parkar"], ["text", "text"]);
    expect(r).toMatchObject({ ok: true, state: "claimed" });
    const cert = r.certificate as { id: string; certificate_code: string };
    expect(cert.certificate_code).toMatch(/^IPL-OHF-[0-9A-F]{4}-[0-9A-F]{4}$/);
    const f = await asService(`select public.service_finalize_study_certificate($1::uuid, $2::uuid, $3, $4, 1234) as r`,
      [cert.id, r.claim_token, `certificates/${cert.id}.pdf`, SHA]);
    expect(f).toMatchObject({ ok: true });
    const row = (await db.query<{ hours: number; signatory: string | null; title: string }>(
      `select c.hours, p.signatory_name as signatory, c.certificate_title as title
         from study_certificates c join study_certificate_programs p on p.course_code = c.course_code
        where c.certificate_code = $1`, [cert.certificate_code])).rows[0];
    expect(Number(row.hours)).toBe(30);
    expect(row.signatory).toBe("Imran Parkar, CIH, CIT");
    expect(row.title).toBe("Foundations of Occupational Hygiene");
  });

  it("keeps each learner's progress separate", async () => {
    expect((await launch(ben)).cmi).toMatchObject({ lesson_status: "not attempted", suspend_data: "", entry: "ab-initio" });
    expect(await rpc(db, ben, "scorm_certificate_status", ["ohf"], ["text"])).toMatchObject({ completed: false });
  });
});
