# CIH Self Paced Study Course (CIH-SPS) — build, policy and handoff

Status on 2 Dec 2026: **pilot build on branch `feat/cih-sps-course`, not imported, not published.** All 17 modules are converted from the guide's own source files and validate (`import:study --dry-run`). Chapters 1–3 are the pilot for owner review. Chapters 1–3 have their knowledge checks (72), quiz pools (3 × 20) and applied-case guidance, awaiting the author's review. The chapter quiz engine (section 5a) and the certificate (section 5b) are built and tested. The iparkar.com page is still to build (section 8). The course runs on the shared study engine (`docs/STUDY-COURSE.md`); this file covers what is specific to CIH.

## 1. Owner decisions (confirmed 2 Dec 2026)

| # | Decision | Value |
|---|---|---|
| D1 | Designed study time | **40 contact hours = 4.0 CEU** (1 CEU = 10 contact hours); per-module hours in section 3 |
| D2 | Price and trial | **US$120 / 365 days**, **7-day free trial**, shared `sps` regional price row |
| D3 | Certificate signatory | **Imran Parkar, CIH, CSP — Course director** |
| D4 | Section knowledge checks | **2 items per section (380 items)** |
| D5 | Chapter quiz | **10 items per chapter**, drawn from a pool of ≥20, **pass mark 70% (7 of 10)**, unlimited retakes, new items and order each attempt; required for the certificate |
| D6 | Launch state | **"Coming soon"** on iparkar.com until the acceptance checklist passes, then open |
| D7 | Admin-granted access | Counts as **trial** unless the admin ticks **"Certificate eligible"** |

## 2. Course structure in the study engine

The engine's hierarchy is domain → chapter → section (page). CIH-SPS maps onto it so that every course address matches the guide's numbering:

| Engine level | CIH course | Codes | Required |
|---|---|---|---|
| Domain (`unit: "Module"`, weight = hours) | Module = guide chapter | 1 … 17 | — |
| Chapter `N.0` | Module overview: lead, objectives, blueprint tasks, prerequisites (linked), the guide's Overview text | 17 | **No** (optional) |
| Chapter `N.M` | Guide section N.M: one lesson page with its worked examples and its 2-item knowledge check | 190 | Yes |
| Chapter `N.90` | Applied case (write-then-compare), Review (summary, trap flip cards, related sections, key terms), References | 17 | Yes (References page optional) |
| Chapter `N.99` | Chapter quiz: 10 items drawn from the chapter pool, pass mark 70% | 17 | Yes — **in preparation** until its pool (≥ 20 items) is loaded; 1.99–3.99 are loaded |

So `/study/cih-sps/1.11` is guide section 1.11, and related-section and prerequisite links go straight to the section. 241 engine chapters, 224 required. The engine allowed 12 domains; the manifest schema now allows 20 (the database already allowed 20).

**Worked examples.** The guide prints each chapter's examples together after the last section. The course places each one inline after the section it belongs to: (1) the section that cites it ("Worked example 1.3"), else (2) the section holding the first formula box it uses, else (3) the section that shares most words with its title. 23 were placed by citation, 55 by formula, 34 by topic. The placement is editorial: check it in `imports/cih-sps/structure.json` → `example_placement` (author query Q1).

## 3. Module map

| Mod | Chapter | Sections | Worked examples | Hours |
|---|---|---|---|---|
| 1 | Air Sampling and Instrumentation | 12 | 6 | 2.0 |
| 2 | Analytical Chemistry | 12 | 6 | 2.0 |
| 3 | Basic Science | 12 | 8 | 2.5 |
| 4 | Biohazards | 11 | 4 | 2.5 |
| 5 | Biostatistics & Epidemiology | 11 | 8 | 2.5 |
| 6 | Community Exposure | 10 | 6 | 2.5 |
| 7 | Engineering Controls/Ventilation | 13 | 7 | 2.0 |
| 8 | Ergonomics | 9 | 6 | 2.0 |
| 9 | Health Risk Analysis and Hazard Communication | 12 | 7 | 2.5 |
| 10 | IH Program Management | 11 | 7 | 2.5 |
| 11 | Noise | 11 | 8 | 2.0 |
| 12 | Non-Engineering Controls | 11 | 6 | 2.0 |
| 13 | Radiation/Ionizing | 11 | 7 | 2.0 |
| 14 | Radiation/Nonionizing | 10 | 6 | 1.5 |
| 15 | Thermal Stressors | 10 | 7 | 2.5 |
| 16 | Toxicology | 12 | 7 | 3.0 |
| 17 | Work Environments and Industrial Processes | 12 | 6 | 4.0 |
| | **Total** | **190** | **112** | **40.0** |

Module minutes are shared across its sections and the case/review chapter by word count (worked examples weighted ×1.6), and add up exactly to the module hours (checked by `build_manifest.mjs`). Recommended path, shown not enforced: 3 → 16 → 1 → 2 → 5 → 9 → the rest.

## 4. Sources and pipeline

| Input | Where |
|---|---|
| Guide source (Markdown + figures + calc scripts), the files the Edition 1 PDF is built from | OneDrive `CIH Exam Writing/CIH/References/CIH_Study_Guide/chapters/`, copied to `imports/cih-sps/source/` (git-ignored) |
| Edition 1 PDF (corrected metadata) | `Documents/iParkar/Study Guides/iParkar-CIH-Exam-Study-Guide-Edition-1.pdf`; used only for page ranges |

| Step | Command |
|---|---|
| Convert all chapters (lesson JSON + WebP figures) | `node scripts/cih-sps/convert.mjs [--chapters 1,2,3] [--no-figures]` |
| PDF page ranges | `python3 scripts/cih-sps/pagemap.py <guide.pdf> imports/cih-sps/structure.json > imports/cih-sps/pages.json` (needs `pypdf`) |
| Manifest, register, coverage (public) | `node scripts/cih-sps/build_manifest.mjs` → `content/cih-sps/{manifest.json, content-register.csv, coverage.csv}` |
| Validate | `npm run import:study -- --course cih-sps --dry-run` |
| Items and case guidance | `imports/cih-sps/authoring/chNN.json` (merged by `convert.mjs`), with `calc_chNN_items.py` re-running every calculation item |
| Local preview | `MOCK_COURSE=cih-sps npx tsx tests/e2e/mock-supabase.ts`, then `next dev` with the mock env vars (docs/STUDY-COURSE.md §8) |

Conversion only changes markup: `$tex$` → KaTeX with MathML; `<sub>/<sup>` → Unicode or TeX; `::: blocks` → engine blocks. No number or sentence is edited. Every source block carries `ref` (its guide section) instead of PDF pages; each chapter carries its PDF page range, shown as "Guide pp. x–y". Figures (93, of which 9 are two- or three-panel composites) are WebP in the private bucket under `lms-assets/cih-sps/`, served only through `/api/study/asset`, with alt text from the source and the credit line under each figure (Wikimedia credits for 3.2–3.4 and 4.3–4.5 included).

## 5. Shared engine additions (usable by ASP/CSP)

- **Callouts**: `key_concept` (Midnight, white text, key icon), `remember` (Sky tint, Action-blue rule, bookmark), `field` (Forest-green band, hard hat), `regulation` (Paper, graphite rule, serif title, scales). Exam tip (Marigold band, target) and Common mistake (Coral band, warning triangle) use the banded style for guide-sourced callouts (`ref` set); ASP/CSP callouts look as before. Every callout shows an icon and a text label. Optional `md_after` keeps text that follows a list.
- **Formula box** (`formula` block): one or more equations, a pill — "On BGC equation sheet (1 Aug 2024)", "Not on the sheet — learn it", or "Partly on the BGC sheet" for the 11 boxes whose status line is mixed — the full status line and source, a variable/unit table and "Formula in words".
- **Step-reveal worked examples** (`worked_example.reveal`): "Try it first" shows Given/Find; steps open one at a time; the answer is in a green strip; a Calculator button opens the TI-30XS emulator (desktop).
- **Trap flip cards** (`traps` block): keyboard buttons with `aria-pressed`.
- Figure `credit` line; step labels accept inline maths; optional chapters (`required: false` in the manifest); domain `intro` passed through the import.
- Tailwind token `coral-tint #fee7e3` (the only new colour).

## 5a. Chapter quiz engine (shared)

Migration `20261202000100_study_quizzes.sql`; tests `tests/db/study-quiz.test.ts`; UI `src/components/study/Quiz.tsx`.

- **Content.** A quiz chapter has one optional section holding a `{type:"quiz"}` block, and its chapter JSON carries `quiz: {items_per_attempt, pass_percent, items[]}` (`QuizSchema`). The import loads the chapters first, then each pool through `admin_study_import_quiz`, so answer keys never travel with the chapter content. `convert.mjs` emits `N.99` only when `authoring/chNN.json` has a `quiz_pool` of at least 20 items. Each item's `review_chapter` is its section (`tags.section`), and its `objective` is the chapter objective.
- **Draw** (`study_quiz_start`, server-side). It first takes items not shown in the learner's previous attempt, then works round-robin across objectives (random within each), then shuffles. An open attempt is reused, so reloading never redraws. Drafted answers are kept in the browser (sessionStorage) until submission.
- **Score** (`study_quiz_submit`). The server scores the attempt; unanswered items score zero; resubmitting returns the stored result. Pass means score × 100 ≥ pass_percent × total, so 7 of 10 passes. The best score is kept, retakes are unlimited, and every submission is audited.
- **Results** show the score, pass/fail, and a review of every item: the learner's answer, the key, the rationale, feedback on the chosen distractor, and a "Review section N.M" link.
- **Completion.** `study_chapter_missing` lists `chapter-quiz / quiz_not_passed` until a passing attempt exists, so `study_finish_chapter` for `N.99` needs a pass. Publication now counts a loaded pool as content (`study_chapter_has_content`).
- **Security.** Learners have no direct access to the quiz tables. Keys are returned only in the review of a submitted attempt, and only to its owner. Lapsed access cannot start an attempt.
- Verified in Chrome on the mock: start, fail (3/10) with review links, retake with new items, pass at exactly 70%, finish chapter 1.99.

## 5b. Certificate (brief §9)

Migration `20261202000200_cih_certificate.sql`; tests `tests/db/cih-certificates.test.ts` (the brief's §11.7 cases plus the 50-word rule, expiry, revocation and verification); PDF `src/lib/certificates/{courseText,nordic-pdf}.ts`; screen `src/app/(app)/learn/[course]/completion` + `src/components/certificates/Checklist.tsx`; admin `src/app/(app)/admin/students`.

- **Programme row `CIH-SPS`:** the shared nordic template, 40 h (printed as 4.0 CEU), "Imran Parkar, CIH, CSP" / "Course director", and code prefix `CIHS`, giving `IPL-CIHS-XXXX-XXXX`.
- **Programme options.** Four new columns, which other programmes leave off:
  - `code_prefix`;
  - `admin_grant_needs_flag` (D7);
  - `require_active_access` (a new certificate needs access that is still active; an issued one stays downloadable after expiry);
  - `min_written_words` (50: every applied-case answer needs more than 50 words, and the latest answer counts).
- **Eligibility is checked on the server, in `study_claim_certificate`.** The claim needs:
  - purchased access, or an admin grant marked "Certificate eligible";
  - access that is still active;
  - the course completion record, which already requires every section studied and every chapter quiz passed;
  - the written-answer rule.

  Trial and pilot learners never get a certificate row, code or verify record.
- **Certificate screen.** It shows the four conditions with live counts: access, sections studied (x of 224), quizzes passed, and case answers over 50 words.
  - A trial learner who has met conditions 2–4 sees "You've completed the course. Buy access to generate your certificate." and a Buy button.
  - Expired access shows Renew.
  - An admin grant without the flag is told to contact support.
  - Case answers show a live word count.
- **Admin, in Students & access:**
  - a "Certificate eligible" tick on study grants;
  - a per-grant Make eligible / Remove control that needs a reason;
  - each learner's certificates, with Revoke / Reinstate (reason required, audited).

  Verification of a revoked certificate returns `valid: false, revoked: true`, and iparkar.com/verify shows "No longer valid". The learner can't download a revoked certificate, but the PDF is kept. For certificates in good standing the public verify fields are unchanged.
- **Email.** When a certificate is first issued, the learner gets an email with a dashboard link and no attachment.

## 6. Where the brief and the existing code differ (code followed — owner to confirm)

1. **"Mark as read"**: the brief says sections are marked read automatically at the end of the screen. The engine requires an explicit, server-verified **Mark as studied** (docs/STUDY-COURSE.md §1a: "Next never marks a section as studied"). Kept.
2. **Calculator on phones**: the brief asks for a bottom sheet; the engine never mounts the calculator below 1024 px (ASP decision). Kept.
3. **Figures**: the brief asks for SVG where the source is vector. The engine serves figures as protected images; inline SVG must pass a strict allow-list and 80 KB limit that the guide's matplotlib SVGs exceed. All figures are WebP at 2× from the source files.
4. **Course home grid / module tiles, quiz status, "Continue where you left off"**: the existing overview and module pages are used for the pilot; the 3-column module grid with progress rings is a later UI task.
5. **Admin grant**: other courses still treat any admin grant as purchased (PMP-SPS rule of 22 Nov 2026). CIH-SPS uses the D7 flag (section 5b).
6. **Email provider**: the brief says Resend; the LMS sends email through the Cloudflare Email Service binding (`EMAIL`, as invoices do), so the certificate email uses that. The sender address is `CERTIFICATE_FROM_EMAIL`, falling back to `INVOICE_FROM_EMAIL`.
7. **Certificate date and fonts**: the shared nordic template prints the **date of completion** (the brief says date of issue; the verify page shows both) and uses Inter with Fraunces for the serif (the brief says Source Serif 4). Kept, so CIH matches the other certificates.
8. **Shared template changes**:
   - The CEU line now always shows one decimal, so new ASP/CSP/SAT certificates read "5.0 CEU" / "6.3 CEU" / "0.2 CEU". Issued PDFs are unchanged.
   - Long course titles wrap onto two lines.
   - Long footers use 5.8 pt below the signature.
   - A course can set an accent colour (CIH: coral).
9. **Reissue for a name correction** (brief §9.3) is built: Admin → Students & access → Certificates → *Correct name and reissue* (new name typed twice, and a reason). Migration `20261202000300_certificate_reissue.sql`:
   - `admin_study_reissue_claim` (admin): the certificate must be issued and not revoked; the name is checked as at first issue.
   - The server (`reissueCertificate` in `src/lib/certificates/issue.ts`) renders the PDF with the **same code, completion date and date of issue**, and stores it as `certificates/<user>/<code>-r<n>.pdf`. The previous PDF is kept.
   - `service_finalize_study_certificate_reissue` (service role) swaps the name and file, writes a row to `study_certificate_reissues` (old/new name, old/new file, reason, admin, time) and an audit entry `study_certificate_reissued`.
   - `study_certificates_guard` still blocks every other change to an issued certificate. Only that finalize function can change the name and file, and only for that one row.
   - The learner is emailed (`sendCertificateReissueEmail`, the same Cloudflare Email Service binding as the issue email; subject "Your … certificate has been reissued"; corrected name, unchanged number and dates, dashboard link, no attachment). The admin notice says whether the email went; if it didn't, tell the learner yourself. The address comes from the service-role finalize step, not the admin page.
   - Verify: `iparkar.com/verify` shows the corrected name. Old printed copies with the previous name still verify against the same code.

## 7. Queries for the author

- **Q1** Worked-example placement (section 2) — confirm or move.
- **Q2** The brief says the guide gives no answer key for the applied cases, but chapters 1–16 print a **Discussion** after the questions (chapter 17 does not). The course does not show the Discussion on the case page; it is used as source material for "What a strong answer covers". Confirm, or show the Discussion after submission instead.
- **Q3** Chapter 1's applied case has **6** questions; the brief says five. Kept as printed.
- **Q4** Formula status lines that are neither "On" nor "Not on" the sheet (3.3, 5.9, 6.3, 7.6, 7.9, 7.10, 8.3, 9.5, 11.3, 14.1, 17.1) are shown as "Partly on the BGC sheet" with the full line beneath. Formula 5.9's line begins "t on the BGC equation sheet" — possibly a truncated "Student's t …"; please check.
- **Q5** The PDF in `Documents/iParkar/CIH SPS Course/` still has the old metadata ("Reader edition"); the corrected file is in `Study Guides/`. Use the corrected one.
- **Q6** Chapter 3's opener blueprint line lists D-tasks; the brief's table says "Basic math & sciences (D1, D2)". The course uses the opener, as the brief instructs.
- **Q8** Section 2.11: "Read it from top to bottom from top to bottom." repeats itself (editorial).
- **Q9** Section 3.2 gives methyl isobutyl ketone's boiling point as 128 °C; it is usually listed at about 116–117 °C (127–128 °C matches methyl n-butyl ketone). Please check against Plog and Quinlan, p. 151. Text left unchanged; no item uses it.
- **Q10** Section 3.8 gives hydrazine's flammable range as 4.7–100%; the NIOSH Pocket Guide lists 2.9–98%. Please confirm the source. Text left unchanged; no item uses it.
- **Q11** Applied-case guidance for chapters 1 and 2 adds "respirators only as an interim or supplementary measure" to the controls answers. The guide's Discussion does not say this; please confirm at sign-off.
- **Q7** Chapter 17's case question 5 asks about a 12% lead paint result — fine; noted only because chapter 17 has no Discussion, so its guidance is wholly new author text.

## 8. Still to build (rollout order)

1. ~~Pilot items for chapters 1–3~~ — written (`imports/cih-sps/authoring/ch01–03.json`; keys balanced A–D; calculation items re-run by `calc_ch0N_items.py`; highest stem similarity to the CIH practice bank 0.56). **Author review pending.**
2. ~~Chapter quiz engine~~ — done (section 5a).
3. ~~Applied-case rule~~: done (`min_written_words = 50`).
4. ~~Certificate~~: done (section 5b), including the admin name-correction reissue (section 6 item 9).
5. Chapters 4–17 items (340 KC + 280 pool items) and case guidance.
6. iparkar.com page (brief §12) as "Coming soon"; then the acceptance checklist (brief §14).
7. Import as `1.0.0-draft`, upload figures (`scripts/upload-study-assets.sh cih-sps`), pilot-enrol the owner.
