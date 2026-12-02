# CIH Self Paced Study Course (CIH-SPS) — build, policy and handoff

Status on 2 Dec 2026: **pilot build on branch `feat/cih-sps-course`, not imported, not published.** All 17 modules are converted from the guide's own source files and validate (`import:study --dry-run`). Chapters 1–3 are the pilot for owner review. All 17 chapters now have their knowledge checks (380), quiz pools (17 × 20 = 340) and applied-case guidance, awaiting the author's review. The chapter quiz engine (section 5a) and the certificate (section 5b) are built and tested. The iparkar.com page is still to build (section 8). The course runs on the shared study engine (`docs/STUDY-COURSE.md`); this file covers what is specific to CIH.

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
| Chapter `N.99` | Chapter quiz: 10 items drawn from the chapter pool, pass mark 70% | 17 | Yes — all 17 pools (20 items each) are written |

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

All 64 queries were answered by the author on 2 Dec 2026 (`CIH-SPS-author-queries.xls`); each resolution is noted after the query. Course text now differs from the Edition 1 PDF at Q4, Q8, Q21, Q23, Q25, Q26, Q36, Q45, Q46, Q48, Q59, Q61 and Q64; carry these into the next PDF edition.

- **Q1** Worked-example placement (section 2) — confirm or move. → **Resolved (author, 2 Dec 2026):** Confirmed; placement unchanged.
- **Q2** The brief says the guide gives no answer key for the applied cases, but chapters 1–16 print a **Discussion** after the questions (chapter 17 does not). The course does not show the Discussion on the case page; it is used as source material for "What a strong answer covers". Confirm, or show the Discussion after submission instead. → **Resolved (author, 2 Dec 2026):** Confirmed; Discussion stays out of the case page and is the source for the guidance.
- **Q3** Chapter 1's applied case has **6** questions; the brief says five. Kept as printed. → **Resolved (author, 2 Dec 2026):** Confirmed; six questions kept.
- **Q4** Formula status lines that are neither "On" nor "Not on" the sheet (3.3, 5.9, 6.3, 7.6, 7.9, 7.10, 8.3, 9.5, 11.3, 14.1, 17.1) are shown as "Partly on the BGC sheet" with the full line beneath. Formula 5.9's line begins "t on the BGC equation sheet" — possibly a truncated "Student's t …"; please check. → **Resolved (author, 2 Dec 2026):** Accepted. Formula 5.9's status now reads "t statistic on the BGC equation sheet …".
- **Q5** The PDF in `Documents/iParkar/CIH SPS Course/` still has the old metadata ("Reader edition"); the corrected file is in `Study Guides/`. Use the corrected one. → **Resolved (author, 2 Dec 2026):** Changed by the owner; the corrected Edition 1 PDF is the one in R2 and `Study Guides/`.
- **Q6** Chapter 3's opener blueprint line lists D-tasks; the brief's table says "Basic math & sciences (D1, D2)". The course uses the opener, as the brief instructs. → **Resolved (author, 2 Dec 2026):** Accepted; the course uses the opener.
- **Q8** Section 2.11: "Read it from top to bottom from top to bottom." repeats itself (editorial). → **Resolved (author, 2 Dec 2026):** Changed to "Read it from top to bottom."
- **Q9** Section 3.2 gives methyl isobutyl ketone's boiling point as 128 °C; it is usually listed at about 116–117 °C (127–128 °C matches methyl n-butyl ketone). Please check against Plog and Quinlan, p. 151. Text left unchanged; no item uses it. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q10** Section 3.8 gives hydrazine's flammable range as 4.7–100%; the NIOSH Pocket Guide lists 2.9–98%. Please confirm the source. Text left unchanged; no item uses it. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q11** Applied-case guidance for chapters 1 and 2 adds "respirators only as an interim or supplementary measure" to the controls answers. The guide's Discussion does not say this; please confirm at sign-off. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q7** Chapter 17's case question 5 asks about a 12% lead paint result — fine; noted only because chapter 17 has no Discussion, so its guidance is wholly new author text. → **Resolved (author, 2 Dec 2026):** Accepted.

### Chapters 4–17 (raised while writing the items, 2 Dec 2026)

Each query quotes the guide and says why it looks wrong. The guide text is unchanged, and no item tests a queried value. Queries that begin "Applied-case guidance" list points the item writer added beyond the guide's Discussion; please confirm them at sign-off.

- **Q12** (ch. 4) Figure 4.2: the caption and credit describe the figure as BMBL 2020 Appendix A Figures 2 and 3 (public domain), with source files fig4-2a.png and fig4-2b.png, but FIGURE-CREDITS.md lists Figure 4.2 as 'fig4-2.svg', 'iParkar Learning', 'Original (based on BMBL 2020, App. A)'. Please confirm which credit is correct. No items written on it. → **Resolved (author, 2 Dec 2026):** Keep unchanged (the figure is not yet in the module).
- **Q13** (ch. 4) Figure 4.2: the caption defines D as the supply HEPA filter, but the alt text for panel (a), the Class I cabinet, says the air 'rises through the exhaust plenum D to the exhaust HEPA filter C'. The letter D therefore means different parts in the two panels; consider saying so in the caption. No items written on the letter labels. → **Resolved (author, 2 Dec 2026):** Keep unchanged (the figure is not yet in the module).
- **Q14** (ch. 4) Applied-case guidance, question 5: the bullet saying there is no air-count 'safe' number (Section 4.9) is drawn from the chapter text rather than the Discussion's Communication paragraph; please confirm you want it there. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q15** (ch. 5) Section 5.10 and Table 5.7 text: 'above 10.827 to p < 0.001'. The chi-square critical value for 1 df at p = 0.001 is usually tabulated as 10.828 (10.8276). Please confirm against CDC 2012, Table 6.10, p. 6-43. No items written on the 10.827 value itself (KC 5.10-1 only uses it as a band edge for a χ² of 10.3). → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q16** (ch. 5) Source script calc_ch05.py: its section labels do not match the chapter. It prints '== WE5.6 GSD from plot' (5.0/2.0, a calculation that does not appear in the chapter), then labels the t-test 'WE5.7' and the non-detects example 'WE5.8', whereas the chapter numbers them Worked examples 5.6 and 5.7. The values themselves agree with the chapter (rechecked with stdlib). The script also imports scipy, which is not installed here. Housekeeping only; no items affected. → **Resolved (author, 2 Dec 2026):** Accepted; housekeeping only.
- **Q17** (ch. 5) Applied-case guidance: all points are condensed from the guide's Discussion; no new points added. → **Resolved (author, 2 Dec 2026):** Accepted.
- **Q18** (ch. 6) Applied case, question 5 guidance: the bullet 'Give the reporter the same facts and commitments as residents, with one named spokesperson' is added by the item writer; the guide's Discussion does not mention handling the reporter beyond speaking to residents first. Please confirm or remove. → **Resolved (author, 2 Dec 2026):** Use the guide's Discussion: the reporter bullet is removed.
- **Q19** (ch. 6) Section 6.1 concept box and Related chapters cite 'Section 9.2 explains the authority of each kind of criterion' / '9.2 Exposure criteria and their authority'; the Chapter 9 source heading is '9.2 Occupational exposure limits and their authority'. Please check the cross-reference title. No items written on it. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q20** (ch. 6) Table 6.3 (Pasquill key): the guide itself notes that very light night-wind entries are reconstructed from a scanned copy. No items were written on the night columns for winds below 2 m/s. → **Resolved (author, 2 Dec 2026):** Accepted.
- **Q21** (ch. 7) Worked example 7.4, step 3: 'Q = 3,157 × 3 = 9,470 cfm (about 28 air changes per hour in this room)'. 28 ACH is 60 × 9,470/20,000, i.e. computed from the actual rate Q, whereas Formula 7.3 defines N_changes = 60 Q′/V_r using the effective rate Q′, which gives about 9.5 ACH. Please confirm which is intended, or label the 28 as 'actual (nominal) air changes'. No items written on it. → **Resolved (author, 2 Dec 2026):** Labelled "about 28 actual air changes per hour".
- **Q22** (ch. 7) Table 7.4: 'Flanged duct end (value rounded) | 0.6 | 0.79'. The two values are internally consistent (C_e = 1/√1.6 = 0.79), but other editions of the ACGIH manual list a flanged opening at F_h ≈ 0.49, C_e ≈ 0.82. Please confirm 0.6 against Figure 9-a of the 30th edition (and the 31st-edition plate supplied in the exam). No items written on the flanged-duct value. → **Resolved (author, 2 Dec 2026):** Keep 0.6.
- **Q23** (ch. 7) Section 7.8 Common mistake: 'Speeding up a fan by 17% raises airflow by 17% but power by 60%', while Worked example 7.5 gives 59% for the same 1,400/1,200 change (1.167³ = 1.588). Minor rounding difference; consider aligning. No items written on it. → **Resolved (author, 2 Dec 2026):** Aligned: Section 7.8 now says power rises by 59%.
- **Q24** (ch. 7) Applied-case guidance: the guide's Discussion is the basis for all bullets. Added points not in the Discussion: citing Formula 7.6 (booth form, Q = V_f WH) for the 1,250 cfm per hood figure, averaging the grid face-velocity readings (Section 7.12), comparing the weak hoods' SP_h with any baseline via Formula 7.10, and 'rather than simply raising fan speed' (from Section 7.8/7.13). Please confirm. → **Resolved (author, 2 Dec 2026):** Use the guide: the added points (Formula 7.6 citation, averaging, SP_h baseline via Formula 7.10, "rather than simply raising fan speed") are removed.
- **Q25** (ch. 8) Worked example 8.1, step 4: 'A chair adjusting from about 38 to 52 cm accommodates 90% of each sex at the extremes.' A range from the 5th percentile woman to the 95th percentile man would normally exclude about 5% of women (at the low end) and about 5% of men (at the high end), so it accommodates about 95% of each sex, not 90%. Please confirm the intended figure. No items written on it. → **Resolved (author, 2 Dec 2026):** Changed to 95%.
- **Q26** (ch. 8) References: ACGIH 2025 is listed as 'Lifting, pp. 191–193', but Tables 8.5 and 8.6 cite 'ACGIH 2025, Lifting, Table 2, p. 194' and 'Table 3, p. 194', and Figure 8.5 cites pp. 192–194. Please confirm the page range in the reference list. → **Resolved (author, 2 Dec 2026):** Reference changed to Lifting, pp. 192–194.
- **Q27** (ch. 8) Applied-case guidance: all bullets are condensed from the guide's Discussion; no points have been added beyond it. → **Resolved (author, 2 Dec 2026):** Accepted.
- **Q28** (ch. 9) Front matter: the blueprint: line lists D1T1–D1T4, D2T1–D2T3 and D3T1, while the pills: line (and the course brief's module table) shows D1T4 · D2T1 · D2T2 · D3T1. The Overview explains the pill shows the primary tasks. Items are tagged within the full blueprint: line. Please confirm which set the course should display. (Chapter 10 has the same pattern.) → **Resolved (author, 2 Dec 2026):** As per the guide; display unchanged.
- **Q29** (ch. 9) Table 9.6, Sensitisation row, Band C: 'H317 (Cat. 1B); H335 (Cat. 3)'. H335 is 'May cause respiratory irritation' (STOT single exposure, Category 3), not a sensitisation code. Please check where NIOSH 2019, Table 2-1, p. 12 places H335. No items written on it. → **Resolved (author, 2 Dec 2026):** Accepted as printed.
- **Q30** (ch. 9) Worked example 9.5 gives n-heptane as 'TLV 200 ppm, STEL 400 ppm' (ACGIH 2025, pp. 38–39). Please confirm these values against the 2025 TLV book, since earlier editions listed different values. No items use the heptane limits. → **Resolved (author, 2 Dec 2026):** Accepted as printed.
- **Q31** (ch. 9) Applied-case guidance: all points are condensed from the guide's Discussion; no new points added. → **Resolved (author, 2 Dec 2026):** Accepted.
- **Q32** (ch. 10) Section 10.4: 'the cluster of four angiosarcomas of the liver among polyvinyl chloride workers in Louisville between 1967 and 1973'. The original Creech and Johnson (1974) report described three cases; please confirm 'four' against Polton and Mellendick 2011, p. 1535. No items written on it. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q33** (ch. 10) Front matter: the blueprint line lists D1T1 · D2T2 · D2T3 · D3T1 · D3T2, while the pills line and the course brief (section 3) list only D3T1 · D3T2 · D2T2. Items are tagged within the full blueprint line, as validate.py requires; please confirm which list the course should display. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q34** (ch. 10) Applied case guidance: several section citations (e.g. Section 10.5 for SEG rating, Section 10.9 for presenting in business terms, Section 10.8 for results-focused management review) were added by the item writer to link the Discussion to the chapter; the Discussion itself cites ANSI/ASSP sections. Please confirm. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q35** (ch. 11) Section 11.6: 'ACGIH allows the sum of the daily fractions to exceed 1 provided the 7-day sum is 5 or less and no day exceeds 3 (ACGIH 2025, p. 133).' This weekly-averaging provision is not one I can match to the ACGIH Audible Sound TLV as usually published; please confirm the wording and page against ACGIH 2025. No items written on it. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q36** (ch. 11) Review summary: 'TLV/REL: 85 dBA, 3 dB, 140 dB peak.' Table 11.3 gives the ACGIH TLV as 140 dBC peak and the NIOSH REL as a 140 dBA ceiling, so the summary line merges two different metrics. Please consider aligning the summary with Table 11.3. No items written on the difference. → **Resolved (author, 2 Dec 2026):** Aligned with Table 11.3: "TLV: 85 dBA, 3 dB, 140 dBC peak. REL: 85 dBA, 3 dB, 140 dBA ceiling."
- **Q37** (ch. 11) Applied case guidance, question 2, bullet 2: the point about 8-hour normalisation on the 10-hour shift is drawn from Section 11.6 and Worked example 11.5 rather than from the case Discussion, which only says 'Note the 10-hour shifts'. Please confirm it belongs in the guidance. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q38** (ch. 11) Applied case guidance, question 1, bullet 1 and question 5, bullet 1: the section citations (11.7, 11.10) were added by the item writer; the Discussion cites OSHA paragraphs and Section 11.10. Please confirm. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q39** (ch. 12) Section 12.5: 'NIOSH bench tests for chemical cartridges are run at high humidity (95 ± 3% relative humidity, 25 °C) (Colton 2021, Table 4 notes, p. 234)'. As we understand 42 CFR 84.207, cartridge tests are run on as-received cartridges and on cartridges equilibrated at 25 °C and 85% RH, with a test atmosphere of about 50% RH. Please check the 95 ± 3% figure against Colton Table 4. No items written on it. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q40** (ch. 12) Worked example 12.3: toluene exposure is given as '300 ppm (8-hour TWA)' with an OSHA ceiling of 300 ppm. A full-shift TWA equal to the ceiling implies peaks above the ceiling, but the example does not compute a hazard ratio against the ceiling or peak. Please confirm the example is intended as written. No items written on it. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q41** (ch. 12) Applied-case guidance: the bullets on comparing personal samples with the half-mask MUC and the IDLH, and on repeat sampling to confirm exposures are within the chosen respirator's MUC, are added by the item writer and are not stated in the guide's Discussion. Please confirm. → **Resolved (author, 2 Dec 2026):** Accepted.
- **Q42** (ch. 12) Section 12.10 item (kc-12.10-1): the guide defines the permeation rate as a mass flux in µg/cm²/min but gives no worked mass-through-glove calculation; the item multiplies rate × area × time from that definition. Please confirm this use is acceptable. → **Resolved (author, 2 Dec 2026):** Accepted.
- **Q43** (ch. 13) Section 13.3 gives the cobalt-60 half-life as '5.27 years' (citing Plog and Quinlan 2002, Table 10-B), while the chapter's check script calc_ch13.py uses 'T 5.24' in its 'Plog check Co-60' line. 5.27 y is the usual value; please confirm which value Table 10-B gives so the text and the check script agree. Item kc-13.3-1 uses 5.27 y as printed in the text. → **Resolved (author, 2 Dec 2026):** Use 5.27 y: `calc_ch13.py` now uses T = 5.27 (text unchanged).
- **Q44** (ch. 13) Applied-case guidance: the guide's Discussion is the basis for all bullets. Added points not in the Discussion: 'how close' and 'whether anyone handled the pipe section' (information), 'change the receiving procedure' (verification), and quoting background as 2–3 mSv a year (Section 13.2) in the communication bullet. Please confirm. → **Resolved (author, 2 Dec 2026):** Only Discussion points: "how close", "whether anyone handled the pipe section", "change the receiving procedure" and "2–3 mSv a year" removed.
- **Q45** (ch. 14) Worked example 14.6, step 1: '4Φ/(π MPE) = 1.27 × 20/0.0025 = 10,186 cm²'. With 1.27 the product is 10,160 cm²; 10,186 cm² comes from 4/π = 1.2732. The final NHZ (≈ 1,009 m) is unaffected in practice. Please consider writing '4/π × 20/0.0025' or '10,160'. No items written on it. → **Resolved (author, 2 Dec 2026):** Accepted: step 1 now reads "4/π × 20/0.0025 = 10,186 cm²".
- **Q46** (ch. 14) Section 14.1: 'in air, 1 A/m corresponds to 1.3 µT'. μ₀ × 1 A/m = 1.257 µT, usually quoted as 1.26 µT; 1.3 is a rounding. Please confirm the intended precision. No items written on it. → **Resolved (author, 2 Dec 2026):** Changed to 1.26 µT.
- **Q47** (ch. 14) Applied case, question 1 guidance: the bullet on obtaining operator contacts for arranging power reduction is added by the item writer (the Discussion covers posting contact numbers under Control). Please confirm or remove. → **Resolved (author, 2 Dec 2026):** Bullet removed.
- **Q48** (ch. 14) Prerequisites cite 'Section 9.2 (exposure limits and their authority)'; the Chapter 9 heading is '9.2 Occupational exposure limits and their authority'. Minor title mismatch only. No items written on it. → **Resolved (author, 2 Dec 2026):** Matched: prerequisites now say "Section 9.2 (occupational exposure limits and their authority)" in chapters 11–17, which all used the same wording.
- **Q49** (ch. 15) Section 15.6, text before Figure 15.4 and the figure caption: the unacclimatized RAL curves are described as 'about 2 °C lower throughout'. From Formula 15.4, REL − RAL = (56.7 − 11.5 log M) − (59.9 − 14.1 log M) = 2.6 log M − 3.2, which is about 2.2 °C at 115 W, 3.2 °C at 300 W and 4.0 °C at 600 W, so the gap widens with metabolic rate. Please check the wording against NIOSH 2016, Figures 8-1 and 8-2. No items written on the '2 °C' figure. → **Resolved (author, 2 Dec 2026):** Accepted as printed.
- **Q50** (ch. 15) Table 15.11: the water-temperature bands '16–18' and '18–21' overlap at 18 °C. Please check against ACGIH 2025, Table 3, p. 225. No items written on this table. → **Resolved (author, 2 Dec 2026):** Overlap confirmed as in the source; unchanged.
- **Q51** (ch. 15) Table 15.4 note: 'W = 1.2 × kcal/h'. 1 kcal/h = 1.163 W (consistent with the note's own kcal/h = 0.86 × W), so 1.2 is a rounding. Please confirm this is how Plog and Quinlan print it. No items written on the conversion. → **Resolved (author, 2 Dec 2026):** Confirmed as printed.
- **Q52** (ch. 15) Source script calc_ch15.py also defines CL = 70.0 − 13.5 log M, the NIOSH ceiling limit that the chapter says was withdrawn in 2016 (it is printed but not used in the chapter). Housekeeping only; no items affected. → **Resolved (author, 2 Dec 2026):** Accepted; housekeeping only.
- **Q53** (ch. 15) Applied-case guidance: all points are condensed from the guide's Discussion; no new points added. → **Resolved (author, 2 Dec 2026):** Accepted.
- **Q54** (ch. 16) Section 16.5: 'The nasal airways scrub out larger particles — above roughly 10 µm — by impaction ... and the nasal cavity removes particles greater than about 5 µm'. The two sentences, both cited to Wagner and Millerick-May 2008, pp. 39–40, give different cut sizes for the same region in consecutive clauses, and Figure 16.4 uses 10 µm. Please confirm which figure should stand, or add a word distinguishing the two. No items written on the 5-µm value. → **Resolved (author, 2 Dec 2026):** As per the guide; unchanged.
- **Q55** (ch. 16) Section 16.9, Table 16.6: IARC categories are listed as 'Group 1 ... 2A ... 2B ... 3 not classifiable; 4 probably not'. The source is Wilson and Wilson 2008, but IARC's current preamble no longer uses Group 4 (no agents remain in it). Please confirm whether to keep the 2008 scheme as cited or add a note that Group 4 is no longer in use. No items written on Group 4. → **Resolved (author, 2 Dec 2026):** Keep as cited.
- **Q56** (ch. 16) Sections 16.4 and 16.12: the text says 'ACGIH recommends collecting blood for mercury from workers at the end of the last shift of the week', while Table 16.9 lists only 'Mercury, elemental | Mercury in urine | Prior to shift | 20 µg/g creatinine'. The two determinants are different, but a learner comparing them will read a contradiction. Please confirm whether the blood-mercury determinant and its sampling time should be added to Table 16.9. No items written on mercury sampling time. → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q57** (ch. 16) Applied-case guidance: the bullets condense the chapter's own Discussion. One point is not in the Discussion and is flagged for confirmation — the suggestion in question 1 that the recorded 'possible carpal tunnel' be re-examined, since a symmetrical peripheral neuropathy and a focal entrapment are different findings. It follows from Section 16.12 on recognising the pattern, but the author should confirm the wording. → **Resolved (author, 2 Dec 2026):** Confirmed.
- **Q58** (ch. 17) Applied case: the chapter has no Discussion after its applied case, so the 'What a strong answer covers' guidance was written from the chapter content. Points it adds beyond what the chapter states, for the author to confirm: (Q1) that the paint-chip analysis is the single item that should stop the job; (Q1, Q2) that the residual sludge may release gases or bioaerosols needing assessment; (Q3) sequencing welding before coating; (Q4) continuous gas monitoring with alarms inside the tank; (Q5) checking the terrace dust for lead and the communication content for each audience. → **Resolved (author, 2 Dec 2026):** Accepted.
- **Q59** (ch. 17) Review, Summary: 'A change at any link changes every link to its right.' Figure 17.1 is drawn as a vertical chain, and its panel reads 'a change at any link changes every link below it'. Consider 'below it' or 'after it'. No items written on the wording. → **Resolved (author, 2 Dec 2026):** Changed to "below it".
- **Q60** (ch. 17) Figure 17.6 caption: 'Material flows left to right along the top; the agents released at each step are shown beneath'. The alt text describes 'A vertical process flow of seven steps … read from top to bottom' with agents in a panel to the right. Please check the caption against the artwork. No items written on it. → **Resolved (author, 2 Dec 2026):** Accepted as printed.
- **Q61** (ch. 17) Section 17.6: the text says 'Reducing a cross-draught from 130 to under 50 fpm achieves a 43% emission reduction' and 'Reducing hoist speed from 11 to 3 fpm cuts total solvent losses by 81%', while Table 17.6 gives 'Reduced room draught (100 to 50 fpm) 50%' and 'Hoist 35%'. These may come from different bases in Burgess, but a learner may read them as conflicting; consider a sentence reconciling them. Items use the Table 17.6 values only. → **Resolved (author, 2 Dec 2026):** Accepted: added a reconciling sentence after the hoist-speed bullet (pending author sign-off of the wording).
- **Q62** (ch. 17) Section 17.3: 'gas metal arc welding of the same steel gives a high total chromium content with virtually no hexavalent chromium' (Burgess 1995). More recent data (for example, those used in OSHA's 2006 hexavalent chromium rulemaking) report measurable, though lower, Cr(VI) in GMAW stainless fume. Please confirm whether 'virtually no' should be softened. Items state only that total chromium cannot be used to infer Cr(VI). → **Resolved (author, 2 Dec 2026):** Keep unchanged.
- **Q63** (ch. 17) Formula 17.1 status line and Worked examples 17.2 and 17.6 contain raw HTML subscript tags ('C<sub>supply</sub>', 'G<sub>fume</sub>', 'E<sub>m</sub>'); these need converting in the course text. → **Resolved (author, 2 Dec 2026):** Converted: the formula status line now renders its subscripts as maths (the worked examples already did).
- **Q64** (ch. 17) Table 17.2 says '0% of the LFL is the prudent requirement' for hot work, while the Summary says '0% of the LEL for hot work'. The terms are equivalent, but the chapter otherwise uses LFL in Table 17.2; consider one term throughout. No items written on it. → **Resolved (author, 2 Dec 2026):** Changed the Summary to "0% of the LFL".

## 7a. Reference resources (brief §3 back matter)

`scripts/cih-sps/build_resources.py` writes `imports/cih-sps/resources.json` (git-ignored) from the Edition 1 PDF, because the chapter source has no back matter (brief §4.1). Run it after `convert.mjs`, with pdfplumber installed and `CIH_GUIDE_PDF` set to the Edition 1 PDF.

- **Glossary** (`/learn/cih-sps/resources/glossary`, the reader's Glossary link): PDF pp. 601–614, 269 terms, each with its chapters.
- **Bibliography** (`/learn/cih-sps/resources/bibliography`): pp. 628–638, 160 sources, each with the chapters that cite it.
- **Formula and unit reference** (`/learn/cih-sps/formulas/1` … `17`, one per module, linked from each module tile): pp. 615–627. Each page starts with the BGC equation-sheet conversions, then lists that chapter's formula boxes, taken from the converted chapters with their status and variables (85 in all).

## 8. Still to build (rollout order)

1. ~~Pilot items for chapters 1–3~~ — written (`imports/cih-sps/authoring/ch01–03.json`; keys balanced A–D; calculation items re-run by `calc_ch0N_items.py`; highest stem similarity to the CIH practice bank 0.56). **Author review pending.**
2. ~~Chapter quiz engine~~ — done (section 5a).
3. ~~Applied-case rule~~: done (`min_written_words = 50`).
4. ~~Certificate~~: done (section 5b), including the admin name-correction reissue (section 6 item 9).
5. ~~Chapters 4–17 items and case guidance~~ — written 2 Dec 2026 (`imports/cih-sps/authoring/ch04–17.json`): 308 knowledge-check items, 280 quiz-pool items and guidance for all 70 case questions. Keys are balanced A–D; every calculation item is re-run by `calc_chNN_items.py`; `gen/validate.py` passes for every chapter; the highest stem similarity to the CIH practice bank is 0.61 (course-wide). Author queries Q12 onwards. **Author review pending.**
6. ~~iparkar.com page (brief §12) as "Coming soon"~~ — live 2 Dec 2026. Acceptance checklist run: section 9.
7. ~~Import as `1.0.0-draft`, upload figures, pilot-enrol the owner~~ — done 2 Dec 2026.
8. Before launch: ~~fix the applied-case draft gap (section 9, A2)~~ (done); publish the version and make it the enrolment default (a purchase by a learner who never started the trial needs a published default version); owner sign-offs in section 9; then `open:true` on the site.

## 9. Acceptance checklist (brief §14) — run 2 Dec 2026

Run on the local preview (mock backend, `1.0.0-draft` content), the live database (DB tests) and the live iparkar.com page. ✅ pass · ❌ fail · 👤 owner to do.

**Content**
- ✅ Counts: 17 modules, 190 sections, 112 worked examples, 17 applied cases (241 pages, matches the manifest and the live import).
- ✅ 10 random sections (1.3, 3.10, 4.7, 6.3, 7.10, 7.12, 12.6, 13.5, 15.1, 17.9; seed 20261202) compared word for word with the Edition 1 PDF: coverage 0.92–0.99, no missing figures or tables. Every unmatched run is figure-label/diagram text (held as the figure and its description) or an equation the course renders as maths (e.g. V_bz = R_p·P_z + R_a·A_z in 7.10; Formula 7.10 in 7.12).
- ✅ Calculations: all 17 `calc_chNN_items.py` outputs are byte-identical to the stored `.out.txt`; all 17 worked-example scripts (`source/chNN/calc_chNN.py`) re-run without error (ch02 and ch05 need numpy/scipy).
- ✅ All 85 formula boxes show an equation-sheet status.
- ✅ Figure credits present for 3.2–3.4 and 4.3–4.5 (author, source, licence).
- ✅ No HTML entities, `<sub>` tags, `cid:` codes, soft hyphens or replacement characters in the converted content.

**Assessment**
- ✅ 380 section items + 340 quiz-pool items, each with a rationale, per-option feedback and tags; `gen/validate.py` passes for every chapter.
- ✅ Keys spread across A–D in every chapter (no letter more than 2 above another).
- ✅ Bank overlap: every course stem compared with all 1,000 CIH practice-bank stems (full `SequenceMatcher.ratio` on every pair that could exceed 0.6). Highest 0.79 (`cih7-kc-7.2-2`, "Which set of conditions defines standard air…"), so no pair reaches 0.8. Note: the earlier 0.61 figure came from `gen/sim.py`, which picks the closest bank stem by `quick_ratio` and can miss the true maximum. 👤 Optional: reword `cih7-kc-7.2-2`, which tests the same fact as a bank item.

**Access and certificate**
- ✅ Trial blocked, paid incomplete blocked, paid complete issued, expired paid (download only), admin grant with/without "Certificate eligible": 33 DB tests pass (`cih-certificates`, `study-quiz`, `study-access`).
- ✅ Progress carries over: a purchase updates the same enrolment row that holds the trial progress (`study_section_progress` is keyed by enrolment; `study-access` tests "a verified purchase replaces the trial…" and "restores access … keeping the same enrollment"). Progress is server-side, so it follows the learner across devices.
- ✅ **A2. Idle sign-out and drafts** — failed on the first run, fixed 2 Dec 2026. Notes were already saved to the server as the learner types, but applied-case answers typed and not yet submitted lived only in page memory and were lost on idle sign-out, and an offline note change still queued was discarded at sign-out. Now: (1) written answers are kept as a draft on the device as the learner types (`draftKey` in `useStudySync`, `Activity.tsx`) and cleared on submit; (2) the idle sign-out first drains the save queue (up to 4 s, `BEFORE_SIGNOUT` event) and keeps this learner's buffers, which a different account signing in on that browser discards; the Sign out button still clears everything. Tested on the preview with a 2-minute limit: draft typed → idle sign-out → sign in → draft restored → submitted → draft cleared.
- 👤 Certificate PDF compared with the shared template and QR checked on iparkar.com/verify (needs a paid, completed learner on production).

**Design and accessibility**
- ✅ axe-core 4.10 (WCAG 2.1 A/AA + best practice) on course home, lesson (7.12, 3.2), applied case and review (7.90), quiz (7.99), glossary, formula sheet, search and completion: **no serious or critical issues** after one fix — the worked-example "Try it first" note sat inside the `<dl>` (`Interactive.tsx`; moved after it). The only other serious flag is the "Mark as studied" button in its disabled state during load (exempt from contrast).
- Moderate/minor left: heading order skips a level (glossary, formula sheet, search), two unlabelled `<section>` landmarks on the glossary, an empty row header in some tables, `role="status"` on the search results heading.
- ✅ Phone (375 px) and tablet (768 px): no horizontal page scroll on course home or lessons; sticky Back/Next bar.
- ✅ Keyboard: skip link, logical tab order through header, sidebar and lesson, Midnight focus outline.
- 👤 Full keyboard-only run through one module, including the quiz and calculator, and the desktop/tablet/phone screenshot review.

**Website**
- ✅ `/resources/study-courses/cih/` is live as "Coming soon"; `?country=IN` shows ₹9,999 and `?country=KW` KWD 35 per 365 days; title, meta description, structured data and sitemap entry present.
- ✅ Trial/Buy are hidden while closed; when `open:true` they point to `app.iparkar.com/learn/cih-sps` and `/learn/cih-sps/buy` (`courseHref`).
- ✅ Links to the course from the nav (every page), Resources, the study-courses grid, `/practice-exams/cih/` and the CIH card on `/certification-pathways/industrial-hygiene/`.
