import { beforeAll, describe, expect, it } from "vitest";
import { DB, createDb } from "./harness";

/** Migration 20261205000100: the live course OHBP and the live-course engine are gone; shared functions still work. */
let db: DB;
beforeAll(async () => { db = await createDb(); }, 120_000);

const one = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;

describe("live course removed", () => {
  it("has no OHBP course, SCORM courses or certificate programme", async () => {
    expect(await one(`select count(*)::int n from study_courses where code = 'OHBP' or delivery = 'live'`)).toBe(0);
    expect(await one(`select count(*)::int n from scorm_courses where code like 'ohbp%'`)).toBe(0);
    expect(await one(`select count(*)::int n from study_certificate_programs where course_code = 'OHBP' or completion_rule = 'live'`)).toBe(0);
  });
  it("has no live_* tables or live functions", async () => {
    expect(await one(`select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name like 'live\\_%'`)).toBe(0);
    expect(await one(`select count(*)::int n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
                       where s.nspname = 'public' and (p.proname ~ '^(live_|admin_live_|service_live_)' or p.prosrc ~ 'live_[a-z]')`)).toBe(0);
  });
  it("keeps the shared purchase check and Razorpay disputes", async () => {
    expect(await one(`select count(*)::int n from pg_proc where proname in ('study_purchase_verified', 'service_record_payment_dispute')`)).toBe(2);
    expect(await one(`select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name = 'payment_disputes'`)).toBe(1);
  });
});
