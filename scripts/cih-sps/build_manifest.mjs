#!/usr/bin/env node
/**
 * CIH-SPS manifest, content register and blueprint coverage (public structure; no lesson text).
 *
 *   node scripts/cih-sps/build_manifest.mjs
 *
 * Reads imports/cih-sps/structure.json (from convert.mjs) and imports/cih-sps/pages.json (from pagemap.py)
 * and writes content/cih-sps/{manifest.json, content-register.csv, coverage.csv}. Validates the counts the
 * course brief fixes: 17 modules, 190 sections, 112 worked examples, 17 applied cases, 40.0 hours.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const S = JSON.parse(readFileSync(join(ROOT, "imports/cih-sps/structure.json"), "utf8"));
const P = JSON.parse(readFileSync(join(ROOT, "imports/cih-sps/pages.json"), "utf8"));
const CH = join(ROOT, "imports/cih-sps/chapters");
const OUT = join(ROOT, "content/cih-sps");

/** Blueprint tags as printed on each chapter opener, expanded (D1T1–D1T4 → D1T1, D1T2, D1T3, D1T4). */
function tasks(line) {
  const out = [];
  for (const raw of line.split("·").map((s) => s.trim()).filter(Boolean)) {
    const r = /^D(\d)T(\d)[–-]D\1T(\d)$/.exec(raw);
    if (r) for (let t = Number(r[2]); t <= Number(r[3]); t++) out.push(`D${r[1]}T${t}`);
    else if (/^D\dT\d$/.test(raw)) out.push(raw);
    else out.push(raw); // e.g. "Basic math & sciences (D1, D2)"
  }
  return out;
}

const TASK_NAMES = {
  D1T1: "Domain I Task 1", D1T2: "Domain I Task 2", D1T3: "Domain I Task 3", D1T4: "Domain I Task 4",
  D2T1: "Domain II Task 1", D2T2: "Domain II Task 2", D2T3: "Domain II Task 3",
  D3T1: "Domain III Task 1", D3T2: "Domain III Task 2",
};

const mods = Object.entries(S.modules).map(([n, m]) => ({ n: Number(n), ...m })).sort((a, b) => a.n - b.n);
const issues = [];
const expect = (ok, msg) => { if (!ok) issues.push(msg); };

const domains = [];
const chapters = [];
const register = [["chapter", "module", "title", "kind", "required", "pdf_pages", "est_minutes", "worked_examples", "kc_items", "case_questions", "review_status", "subject_review", "conversion_check"]];
const coverage = new Map();

for (const m of mods) {
  const tags = tasks(m.blueprint);
  domains.push({
    domain: m.n, title: m.title, weight: m.hours, chapter_count: m.sections.length + 3,
    hours: m.hours, bgc_subject_area: m.bgc_subject_area, blueprint_tasks: tags,
    intro: m.lead, applied_case: m.applied_case, prerequisites: m.prerequisites, prerequisite_codes: m.prerequisite_codes,
  });
  const add = (c, kind, extra = {}) => {
    const file = join(CH, `${c.id}.json`);
    const authored = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
    const acts = authored ? authored.sections.flatMap((s) => s.activities) : [];
    chapters.push({ id: c.id, domain: m.n, title: c.title, objectives: tags, prerequisite: false, pages: P[c.id] ?? null, required: c.required ?? true, kind, ...extra });
    register.push([c.id, m.n, c.title, kind, String(c.required ?? true), P[c.id] ? P[c.id].join("–") : "", authored?.est_minutes ?? "",
      (authored?.meta?.worked_examples ?? []).join(" "), acts.filter((a) => a.kind === "single_choice").length, acts.filter((a) => a.kind === "self_check").length,
      authored?.review_status ?? "not built", "pending", "pending"]);
    for (const t of tags) { if (!coverage.has(t)) coverage.set(t, new Set()); coverage.get(t).add(m.n); }
  };
  add({ id: `${m.n}.0`, title: "Module overview", required: false }, "opener");
  for (const s of m.sections) add({ id: s.code, title: s.title }, "section");
  add({ id: `${m.n}.90`, title: `Applied case and review: ${m.applied_case}` }, "case_review");
  add({ id: `${m.n}.99`, title: "Chapter quiz" }, "quiz", { quiz: { items: 10, pool_min: 20, pass_percent: 70 } });
}

const nSections = mods.reduce((a, m) => a + m.sections.length, 0);
const nExamples = mods.reduce((a, m) => a + m.examples, 0);
const hours = mods.reduce((a, m) => a + m.hours, 0);
expect(mods.length === 17, `modules ${mods.length} ≠ 17`);
expect(nSections === 190, `sections ${nSections} ≠ 190`);
expect(nExamples === 112, `worked examples ${nExamples} ≠ 112`);
expect(mods.every((m) => m.applied_case), "a module has no applied case");
expect(Math.abs(hours - 40) < 1e-9, `hours ${hours} ≠ 40`);
for (const m of mods) {
  const mins = m.sections.reduce((a, s) => a + s.minutes, 0) + m.case_minutes;
  expect(mins === m.hours * 60, `module ${m.n}: ${mins} min ≠ ${m.hours * 60}`);
}
expect(chapters.every((c) => c.kind === "quiz" || c.pages), "a chapter has no PDF page range");

const manifest = {
  schema: "iparkar-study-manifest/1",
  course: {
    code: "CIH-SPS", title: "CIH Self Paced Study Course", short_title: "CIH Course", product: "iParkar Learning",
    version: "1.0.0-draft", slug: "cih-sps", hours: 40, ceu: 4.0, tone: "coral",
  },
  source: {
    title: "iParkar CIH® Exam Study Guide", edition: "Edition 1 (December 2026)", pages: 638,
    stated_blueprint: "BGC CIH Exam Blueprint (1 April 2022)",
    blueprint_note: "Chapter-to-task mappings are editorial, as the guide states. Chapter length does not imply exam weighting: Domain I Exposure Assessment Principles and Practice 50% · Domain II Control Selection, Recommendation/Implementation and Validation 35% · Domain III Risk Management 15%.",
    blueprint_domains: [
      { code: "D1", title: "Exposure Assessment Principles and Practice", weight: 50 },
      { code: "D2", title: "Control Selection, Recommendation/Implementation and Validation", weight: 35 },
      { code: "D3", title: "Risk Management", weight: 15 },
    ],
    equation_sheet: "BGC Equation Sheets (1 August 2024)",
    edition_note: "TLVs and BEIs are quoted from the 2025 ACGIH book; check them against the current edition before use in practice.",
    recommended_path: ["3", "16", "1", "2", "5", "9"],
  },
  structure_note: "Study domain = module = guide chapter. Study chapter N.M = guide section N.M; N.0 = module overview (optional); N.90 = applied case, review and references; N.99 = chapter quiz (10 items from a pool of at least 20, pass mark 70%).",
  domains,
  chapters,
  validation: { modules: mods.length, sections: nSections, worked_examples: nExamples, applied_cases: mods.length, hours, issues },
};

writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
const csv = (rows) => rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(",")).join("\n") + "\n";
writeFileSync(join(OUT, "content-register.csv"), csv(register));
writeFileSync(join(OUT, "coverage.csv"), csv([["blueprint_task", "label", "modules"], ...[...coverage.entries()].sort().map(([t, s]) => [t, TASK_NAMES[t] ?? "basic math and sciences", [...s].sort((a, b) => a - b).join(" ")])]));
console.log(`manifest: ${mods.length} modules · ${chapters.length} study chapters (${nSections} sections) · ${nExamples} worked examples · ${hours} h`);
if (issues.length) { console.error("ISSUES:\n  " + issues.join("\n  ")); process.exit(1); }
