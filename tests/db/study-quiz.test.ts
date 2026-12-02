/* eslint-disable @typescript-eslint/no-explicit-any -- test fixtures read untyped JSON */
import { beforeAll, describe, expect, it } from "vitest";
import { DB, as, createDb, createUser, rpc } from "./harness";

/**
 * Chapter quizzes (migration 20261202000100_study_quizzes.sql), on a small synthetic course shaped like
 * CIH-SPS: a lesson chapter 1.1 and a quiz chapter 1.99 with a 20-item pool, 10 per attempt, pass mark 70%.
 */
const OBJ = [1, 2, 3, 4];
function pool(n = 20, key = "b") {
  return Array.from({ length: n }, (_, i) => ({
    code: `q-${String(i + 1).padStart(2, "0")}`, objective: OBJ[i % OBJ.length], review_chapter: "1.1",
    spec: { prompt: `[TEST] Item ${i + 1}: pick B`, options: ["a", "b", "c", "d"].map((id) => ({ id, text: id.toUpperCase() })) },
    answer_key: { correct: key }, feedback: { explanation: "B is right." }, tags: { section: "1.1" },
  }));
}
const pkg = {
  course: { code: "CIH-SPS", title: "CIH Self Paced Study Course", version: "9.9.9-test" },
  source: { title: "[TEST]", edition: "test", stated_blueprint: "test", blueprint_note: "test" },
  domains: [{ domain: 1, title: "Module 1", weight: 2 }],
  chapters: [
    { id: "1.1", domain: 1, sort_order: 1, title: "Lesson", objectives: [], prerequisite: false,
      sections: [{ code: "lesson", sort_order: 1, title: "[TEST] Lesson", blocks: [{ type: "text", md: "Synthetic." }], activities: [] }] },
    { id: "1.99", domain: 1, sort_order: 2, title: "Chapter quiz", objectives: [], prerequisite: false,
      sections: [{ code: "quiz", sort_order: 1, title: "Chapter quiz", required: false, blocks: [{ type: "quiz" }], activities: [] }] },
  ],
};

let db: DB;
let admin: string, ana: string, ben: string;
let versionId: string, quizChapter: string, lessonChapter: string;

const quizImport = (items = pool()) => JSON.stringify({ course: "CIH-SPS", version: "9.9.9-test", chapter: "1.99", items_per_attempt: 10, pass_percent: 70, items });
const start = (uid: string) => rpc(db, uid, "study_quiz_start", [quizChapter], ["uuid"]);
const submit = (uid: string, attempt: string, answers: Record<string, string>) =>
  rpc(db, uid, "study_quiz_submit", [attempt, JSON.stringify(answers)], ["uuid", "jsonb"]);
const finish = (uid: string, ch = quizChapter) => rpc(db, uid, "study_finish_chapter", [ch], ["uuid"]);
/** Answers with exactly `right` correct. */
const answer = (items: { id: string }[], right: number) => Object.fromEntries(items.map((it, i) => [it.id, i < right ? "b" : "a"]));

beforeAll(async () => {
  db = await createDb();
  admin = await createUser(db, { username: "admin", role: "admin" });
  ana = await createUser(db, { username: "ana" });
  ben = await createUser(db, { username: "ben" });
  const res = await rpc(db, admin, "admin_study_import", [JSON.stringify(pkg)], ["jsonb"]);
  expect(res.ok).toBe(true);
  versionId = res.version_id;
  for (const u of [ana, ben]) await rpc(db, admin, "admin_study_enroll", [u, versionId, true], ["uuid", "uuid", "boolean"]);
  const ids = (await db.query<{ id: string; code: string }>(`select id, code from study_chapters where version_id = $1`, [versionId])).rows;
  quizChapter = ids.find((r) => r.code === "1.99")!.id;
  lessonChapter = ids.find((r) => r.code === "1.1")!.id;
}, 120_000);

describe("chapter quiz", () => {
  it("is in preparation until a pool is loaded, so the chapter cannot be finished", async () => {
    expect((await rpc(db, ana, "study_quiz_status", [quizChapter], ["uuid"])).error).toBe("quiz_in_preparation");
    expect((await start(ana)).error).toBe("quiz_in_preparation");
    expect((await finish(ana)).error).toBe("chapter_in_preparation");
  });

  it("admin import validates the pool; learners cannot import", async () => {
    expect((await rpc(db, ana, "admin_study_import_quiz", [quizImport()], ["jsonb"])).error).toBe("forbidden");
    expect((await rpc(db, admin, "admin_study_import_quiz", [quizImport(pool(9))], ["jsonb"])).error).toBe("pool_too_small");
    const bad = pool(); bad[3].answer_key = { correct: "z" };
    expect((await rpc(db, admin, "admin_study_import_quiz", [quizImport(bad)], ["jsonb"])).error).toBe("bad_item");
    expect(await rpc(db, admin, "admin_study_import_quiz", [quizImport()], ["jsonb"])).toMatchObject({ ok: true, items: 20 });
  });

  it("draws 10 items spread across objectives, never sends keys, and reuses the open attempt", async () => {
    const s = await start(ana);
    expect(s.ok).toBe(true);
    expect(s.items).toHaveLength(10);
    const text = JSON.stringify(s);
    expect(text).not.toMatch(/answer_key|"correct"|explanation/);
    const objectives = (await db.query<{ objective: number }>(`select objective from study_quiz_items where id = any($1::uuid[])`, [s.items.map((i: any) => i.id)])).rows.map((r) => r.objective);
    for (const o of OBJ) expect(objectives.filter((x) => x === o).length).toBeGreaterThanOrEqual(2);
    expect((await start(ana)).attempt).toBe(s.attempt);
  });

  it("learners cannot read quiz tables directly", async () => {
    for (const t of ["study_quiz_items", "study_quizzes", "study_quiz_attempts"]) {
      await expect(as(db, ana, `select * from ${t}`)).rejects.toThrow();
    }
  });

  it("another learner cannot submit or read someone else's attempt", async () => {
    const s = await start(ana);
    expect((await submit(ben, s.attempt, answer(s.items, 10))).error).toBe("not_found");
    expect((await rpc(db, ben, "study_quiz_attempt", [s.attempt], ["uuid"])).error).toBe("not_found");
  });

  it("6 of 10 fails; the chapter stays incomplete with the quiz on the to-do list", async () => {
    const s = await start(ana);
    const r = await submit(ana, s.attempt, answer(s.items, 6));
    expect(r).toMatchObject({ ok: true, score: 6, total: 10, percent: 60, passed: false, pass_percent: 70, attempts: 1 });
    expect(r.review).toHaveLength(10);
    expect(r.review[0]).toMatchObject({ correct: "b", review_chapter: "1.1" });
    // resubmitting returns the stored result
    expect((await submit(ana, s.attempt, answer(s.items, 10))).score).toBe(6);
    const f = await finish(ana);
    expect(f.error).toBe("requirements_incomplete");
    expect(f.missing.activities).toEqual([expect.objectContaining({ code: "chapter-quiz", state: "quiz_not_passed" })]);
  });

  it("a retake draws new items; 7 of 10 passes and the chapter can be finished", async () => {
    const first = (await db.query<{ item_ids: string[] }>(
      `select a.item_ids from study_quiz_attempts a join study_enrollments e on e.id = a.enrollment_id
        where e.user_id = $1 order by a.started_at limit 1`, [ana])).rows[0].item_ids;
    const s = await start(ana);
    expect(s.items.filter((i: any) => first.includes(i.id))).toHaveLength(0);
    const r = await submit(ana, s.attempt, answer(s.items, 7));
    expect(r).toMatchObject({ score: 7, percent: 70, passed: true, best_percent: 70, attempts: 2 });
    expect(r.missing.activities).toHaveLength(0);
    expect(await finish(ana)).toMatchObject({ ok: true, chapter_newly_completed: true });
  });

  it("best score is kept after a worse retake", async () => {
    const s = await start(ana);
    await submit(ana, s.attempt, answer(s.items, 2));
    const st = await rpc(db, ana, "study_quiz_status", [quizChapter], ["uuid"]);
    expect(st).toMatchObject({ ok: true, passed: true, best_percent: 70, attempts: 3, last: expect.objectContaining({ percent: 20 }) });
  });

  it("a pool change that drops items is refused once attempts exist; edits by code are allowed", async () => {
    expect((await rpc(db, admin, "admin_study_import_quiz", [quizImport(pool(19))], ["jsonb"])).error).toBe("pool_change_with_attempts");
    const edited = pool(); edited[0].spec.prompt = "[TEST] Reworded";
    expect((await rpc(db, admin, "admin_study_import_quiz", [quizImport(edited)], ["jsonb"])).ok).toBe(true);
  });

  it("publication counts a loaded quiz pool as content (only review status blocks it here)", async () => {
    const r = await rpc(db, admin, "admin_study_set_version_status", [versionId, "published", null], ["uuid", "text", "boolean"]);
    expect(r.error).toBe("not_ready");
    expect(r.problems).toEqual(expect.arrayContaining(["1.99: review status draft"]));
    expect(r.problems.join(" ")).not.toMatch(/no lesson content/);
  });

  it("chapters without a quiz are unaffected, and lapsed access is refused", async () => {
    const m = await rpc(db, ben, "get_study_chapter", ["CIH-SPS", "1.1"], ["text", "text"]);
    expect(m.missing.activities).toEqual([]);
    expect(lessonChapter).toBeTruthy();
    await db.query(`update study_enrollments set access_expires_at = now() - interval '1 day' where user_id = $1`, [ben]);
    expect((await start(ben)).error).toBe("not_enrolled");
  });
});
