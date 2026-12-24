import { beforeAll, describe, expect, it } from "vitest";
import { DB, as, createDb, createUser, rpc } from "./harness";

/** English tests: order and timing of sections, secrecy of answers, privacy, marking functions. */
let db: DB, admin: string, ana: string, ben: string, a: string;
const keys = (tag: string) => Array.from({ length: 30 }, () => ({ answer: 0, why: tag }));
const test = { code: "t-01", title: "Test", content: { speaking: { q: "S?" }, listening: { q: "L?" }, reading: { q: "R?" }, writing: { q: "W?" } }, answer_key: { listening: keys("SECRET"), reading: keys("SECRET") } };
const err = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as Error).message; } };
const get = (u: string, id = a) => rpc(db, u, "english_get", [id], ["uuid"]);
const begin = (u: string, s: string, id = a) => rpc(db, u, "english_begin_section", [id, s], ["uuid", "text"]);
const finish = (u: string, s: string, id = a) => rpc(db, u, "english_finish_section", [id, s], ["uuid", "text"]);
const save = (u: string, v: object, id = a) => rpc(db, u, "english_save", [id, JSON.stringify(v)], ["uuid", "jsonb"]);
const start = (u: string) => rpc(db, u, "english_start", ["t-01"], ["text"]);
const svc = async (sql: string, p: unknown[]) => { await db.exec("set role service_role"); try { return (await db.query<{ r: any }>(sql, p)).rows[0]?.r; } finally { await db.exec("reset role"); } }; // eslint-disable-line @typescript-eslint/no-explicit-any
const record = (u: string, item: string, key: string | null) => svc(`select public.service_english_save_recording($1, $2, $3, $4) as r`, [u, a, item, key]);

beforeAll(async () => {
  db = await createDb();
  admin = await createUser(db, { username: "admin", role: "admin" });
  ana = await createUser(db, { username: "ana" });
  ben = await createUser(db, { username: "ben" });
}, 120_000);

describe("publishing", () => {
  it("only administrators load and publish; drafts are hidden", async () => {
    expect(await err(rpc(db, ana, "admin_english_import", [JSON.stringify(test)], ["jsonb"]))).toMatch(/FORBIDDEN/);
    expect(await rpc(db, admin, "admin_english_import", [JSON.stringify(test)], ["jsonb"])).toMatchObject({ ok: true, status: "draft" });
    expect(await rpc(db, ana, "english_my_tests")).toEqual([]);
    expect(await err(start(ana))).toMatch(/not_found/);
    await rpc(db, admin, "admin_english_set_status", ["t-01", "published"], ["text", "text"]);
    a = await start(ana);
    expect(await start(ana)).toBe(a); // the open attempt is reused
  });
  it("learners and visitors can't read tables or call marking functions", async () => {
    for (const t of ["english_tests", "english_attempts", "english_responses", "english_sections"]) expect(await err(as(db, ana, `select * from public.${t}`))).toMatch(/permission denied/);
    expect(await err(rpc(db, ana, "service_english_marking", [ana, a], ["uuid", "uuid"]))).toMatch(/permission denied/);
    expect(await err(rpc(db, null, "english_my_tests"))).toMatch(/permission denied/);
  });
});

describe("taking the test", () => {
  it("opens sections in order and shows only the open section, never answers", async () => {
    expect(await err(begin(ana, "reading"))).toMatch(/section_order/);
    const s = await begin(ana, "speaking");
    expect(s.open).toBe("speaking");
    expect(s.content).toEqual({ q: "S?" });
    expect(JSON.stringify(s)).not.toContain("SECRET");
  });
  it("keeps other learners out", async () => {
    expect(await err(get(ben))).toMatch(/not_found/);
    expect(await err(save(ben, { S0: "1" }))).toMatch(/not_found/);
    expect(await record(ben, "S2.1", "k")).toBe(false);
  });
  it("accepts recordings through the server only, while speaking is open", async () => {
    expect(await err(save(ana, { "S2.1": "x" }))).toMatch(/wrong_section/);
    expect(await err(save(ana, { L1: "0" }))).toMatch(/wrong_section/);
    expect(await record(ana, "S2.1", "rec/1")).toBe(true);
    expect((await save(ana, { S0: "4" })).ok).toBe(true);
    await finish(ana, "speaking");
    expect(await record(ana, "S2.2", "rec/2")).toBe(false);
  });
  it("saves and returns answers", async () => {
    await begin(ana, "listening");
    await save(ana, { L1: "0", L30: "website" });
    expect((await get(ana)).answers).toEqual({ L1: "0", L30: "website" });
    expect(await err(save(ana, { L31: "x" }))).toMatch(/check constraint/);
    await finish(ana, "listening");
    expect(await err(begin(ana, "writing"))).toMatch(/section_order/);
  });
  it("closes a section when time runs out and refuses later answers", async () => {
    const s = await begin(ana, "reading");
    expect(Date.parse(s.sections.reading.deadline_at) - Date.parse(s.sections.reading.started_at)).toBe(75 * 60_000);
    await save(ana, { R1: "0" });
    await db.query(`update english_sections set started_at = now() - interval '80 minutes', deadline_at = now() - interval '5 minutes' where section = 'reading'`);
    expect(await save(ana, { R2: "0" })).toEqual({ ok: false, error: "section_closed" });
    const after = await begin(ana, "reading"); // cannot be reopened
    expect(after.open).toBeNull();
    expect(after.sections.reading.finished_at).toBe(after.sections.reading.deadline_at);
  });
  it("moves to marking after the last section and hides answers until marked", async () => {
    await begin(ana, "writing");
    await save(ana, { W1: "Dear Sir" });
    expect((await finish(ana, "writing")).status).toBe("marking");
    expect(await rpc(db, ana, "english_result", [a], ["uuid"])).toEqual({ id: a, status: "marking", own: true });
  });
});

describe("results", () => {
  it("completes through the service functions; only the owner and administrators see the result", async () => {
    const b = await svc(`select public.service_english_marking($1, $2) as r`, [ana, a]);
    expect(b.responses["S2.1"].audio_key).toBe("rec/1");
    expect(await svc(`select public.service_english_marking($1, $2) as r`, [ben, a])).toBeNull();
    await svc(`select public.service_english_save_marks($1, $2::jsonb, $3::jsonb) as r`, [a, JSON.stringify({ reading: { score: 1 } }), JSON.stringify({ grade: "Fail", total: 9 })]);
    const r = await rpc(db, ana, "english_result", [a], ["uuid"]);
    expect(r).toMatchObject({ status: "complete", learner: expect.any(String), result: { grade: "Fail" } });
    expect(r.answer_key.reading).toHaveLength(30);
    expect(r.responses.S0).toBeUndefined();
    expect(await rpc(db, ben, "english_result", [a], ["uuid"])).toBeNull();
    expect((await rpc(db, admin, "english_result", [a], ["uuid"])).own).toBe(false);
    expect(await rpc(db, ana, "english_recording_key", [a, "S2.1"], ["uuid", "text"])).toBe("rec/1");
    expect(await rpc(db, ben, "english_recording_key", [a, "S2.1"], ["uuid", "text"])).toBeNull();
  });
  it("limits learners to three new attempts a day", async () => {
    for (let i = 0; i < 2; i++) { await start(ana); await db.query(`update english_attempts set status = 'complete' where user_id = $1`, [ana]); }
    expect(await err(start(ana))).toMatch(/daily_limit/);
    expect((await rpc(db, admin, "admin_english_overview")).attempts).toHaveLength(3);
  });
});
