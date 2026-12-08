import { beforeAll, describe, expect, it } from "vitest";
import { DB, courseId, createDb, createUser, currentBlueprint, domainId, enableExams, grant, rpc, seedCourse } from "./harness";

const ASP = { D1: 24, D2: 38, D3: 24, D4: 24, D5: 24, D6: 24, D7: 24, D8: 24, D9: 24 };

let db: DB;
let admin: string, dana: string, eli: string;
let asp: string, bp: string, d1: string, d2: string;

/** Start an ASP domain exam, answer the first `right` correctly and the rest wrongly, then submit. */
async function takeDomainExam(uid: string, domain: string, right: number) {
  const r = await rpc(db, uid, "start_attempt", [asp, bp, "domain", domain, null], ["uuid", "uuid", "exam_mode", "uuid", "text"]);
  expect(r.ok).toBe(true);
  const att = await rpc(db, uid, "get_attempt", [r.attempt_id], ["uuid"]);
  for (const q of att.questions) {
    const pick = q.options.find((o: { body: string }) => o.body === (q.position <= right ? "Correct B" : "Distractor A"));
    await rpc(db, uid, "save_answer", [r.attempt_id, q.question_id, pick.id, 1], ["uuid", "uuid", "uuid", "bigint"]);
  }
  await rpc(db, uid, "submit_attempt", [r.attempt_id], ["uuid"]);
  return r.attempt_id as string;
}

beforeAll(async () => {
  db = await createDb();
  admin = await createUser(db, { username: "admin", role: "admin" });
  dana = await createUser(db, { username: "dana" });
  eli = await createUser(db, { username: "eli" });
  asp = await courseId(db, "ASP");
  bp = await currentBlueprint(db, "ASP");
  d1 = await domainId(db, "ASP", "D1");
  d2 = await domainId(db, "ASP", "D2");
  await seedCourse(db, admin, "ASP", ASP);
  await enableExams(db, "ASP");
  await grant(db, dana, "ASP");
  await grant(db, eli, "ASP");
  await takeDomainExam(dana, d1, 10);
  await takeDomainExam(dana, d1, 16);
  await takeDomainExam(dana, d2, 18);
  await takeDomainExam(eli, d1, 5);
}, 180_000);

describe("get_dashboard_overview", () => {
  it("returns the learner's own attempts, newest first, with questions, duration and score", async () => {
    const o = await rpc(db, dana, "get_dashboard_overview", [10, 12], ["int", "int"]);
    expect(o.ok).toBe(true);
    expect(o.recent).toHaveLength(3);
    expect(o.exams_completed).toBe(3);
    expect(o.recent.every((a: { course_code: string }) => a.course_code === "ASP")).toBe(true);
    const started = o.recent.map((a: { started_at: string }) => a.started_at);
    expect([...started].sort().reverse()).toEqual(started);
    const latest = o.recent[0];
    expect(latest.question_count).toBe(20);
    expect(latest.correct).toBe(18);
    expect(Number(latest.score_pct)).toBe(90);
    expect(latest.time_used_seconds).not.toBeNull();
    expect(o.exams_by_course.ASP).toEqual({ completed: 3, questions: 60 });
  });

  it("buckets this week's activity and returns one row per week", async () => {
    const o = await rpc(db, dana, "get_dashboard_overview", [10, 4], ["int", "int"]);
    expect(o.weekly).toHaveLength(4);
    const thisWeek = o.weekly[o.weekly.length - 1];
    expect(thisWeek.exams).toBe(3);
    expect(thisWeek.questions).toBe(60);
    expect(o.weekly.slice(0, 3).every((w: { exams: number }) => w.exams === 0)).toBe(true);
  });

  it("never shows another learner's attempts", async () => {
    const o = await rpc(db, eli, "get_dashboard_overview", [10, 12], ["int", "int"]);
    expect(o.recent).toHaveLength(1);
    expect(o.exams_completed).toBe(1);
  });

  it("is denied to anonymous callers", async () => {
    await expect(rpc(db, null, "get_dashboard_overview", [10, 12], ["int", "int"])).rejects.toThrow(/permission denied/);
  });
});

describe("get_domain_history", () => {
  it("returns per-attempt accuracy for one domain, oldest first", async () => {
    const h = await rpc(db, dana, "get_domain_history", [asp, d1], ["uuid", "uuid"]);
    expect(h.ok).toBe(true);
    expect(h.points.map((p: { pct: number }) => Number(p.pct))).toEqual([50, 80]);
    expect(h.points.every((p: { total: number }) => p.total === 20)).toBe(true);
  });

  it("is scoped to the caller", async () => {
    const h = await rpc(db, eli, "get_domain_history", [asp, d1], ["uuid", "uuid"]);
    expect(h.points.map((p: { pct: number }) => Number(p.pct))).toEqual([25]);
    expect((await rpc(db, eli, "get_domain_history", [asp, d2], ["uuid", "uuid"])).points).toEqual([]);
  });

  it("rejects a domain from another course", async () => {
    const cihDomain = await domainId(db, "CIH", "I");
    expect((await rpc(db, dana, "get_domain_history", [asp, cihDomain], ["uuid", "uuid"])).error).toBe("INVALID_DOMAIN");
  });
});
