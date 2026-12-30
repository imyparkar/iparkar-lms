# English B2 practice tests

`/english` lists published tests; `/english/<attempt>` is the timed test; `/english/result/<attempt>` the marked result; `/admin/english` loads, publishes and reviews.

## Practice modules (one skill at a time)
`/english/practice` lists the practice sets by skill; `/english/practice/<set>/<skill>` starts one module; the module and its result use the same pages as the full tests.
- A set is a test file with `"kind": "practice"` (`b2-p1` to `b2-p5`). It has the same content and answer key as a full test, but it can only be taken as four separate modules, and full tests can't be opened as modules.
- The timer is chosen at the start and can be switched during the module (`english_set_timer`). Off: no deadline, recordings can be paused and replayed, spoken questions are shown as text, and an answer can last up to a minute. On again: the full section time starts from that moment.
- The result covers that skill only, out of 30, with the same marking rules and thresholds.
- Limits in 24 hours: six speaking or writing modules, 30 listening or reading modules. Full tests keep their own limit of three.
- Going live: apply `supabase/migrations/20261230000100_english_practice.sql` first, then deploy, then load the set files in **Admin → English tests** and publish them.

## Format and timing
Follows PSI's Skills for English B2 specification v7.1: speaking (about 15 min), listening (about 40), reading (75), writing (60), 30 marks each. Sections are taken in that order with optional breaks between them. The database sets every deadline (`english_section_minutes`): speaking and listening have limits of 25 and 45 minutes because the player paces them. A closed section can't be reopened.

## Marking
- **Listening, reading**: scored exactly (`src/lib/english/score.ts`). Spelling counts; capitals, hyphens and a leading article don't.
- **Writing, speaking**: Cloudflare Workers AI, binding `AI` in `wrangler.jsonc`, no API key. Whisper large v3 turbo transcribes; gpt-oss-120b marks each criterion against the bands in `mark.ts`, with Llama 3.3 70B as the fallback. If no model gives a valid reply, marking stops and can be retried; marks are never made up.
- **Rules applied in code**: blank = 0; far too short = 1 at most per criterion; almost no Part 3 talk = 2 at most for relevance and coherence.
- **Pronunciation** is only an estimate from recognition confidence. The cut-offs in `pronunciationMark` have not been calibrated against examiner marks.
- **Grades**: 18/30 pass and 24/30 merit are our own thresholds, because PSI doesn't publish its pass marks. All four sections must pass; merit overall needs merit in all four.

## Going live
1. Apply `supabase/migrations/20261224000100_english_tests.sql` (additive).
2. Merge and deploy. The `AI` binding is created by the deploy.
3. **Admin → English tests**: load the test's JSON file. It holds the answers, so keep it out of this public repository (`imports/` is git-ignored).
4. Take the test as an administrator while it is still a draft, check the speaking and writing marks, then **Publish**.

Listening audio and spoken questions are in `public/english/<code>/`. Learners' recordings are private in R2 under `english-recordings/<user>/<attempt>/`.

## Deleting recordings
Recordings are deleted 90 days after upload by an object lifecycle rule on the bucket `iparkar-study-guides`. The rule must have the prefix `english-recordings/`, because the same bucket holds study guides, course drawings and issued certificates. If you change the number of days, also change `RECORDING_DAYS` in `src/lib/english/types.ts` and section 6 of the privacy policy on iparkar.com. Marks, transcripts and written answers stay in the database.

## Adding another test
1. Give the test file a new `code` (`b2-01` to `b2-05` are taken) and put its recordings in `public/english/<code>/`: `l1-01` to `l1-10`, `l2-a`, `l2-b`, `l3`, `s1-1` to `s1-5`, `s2-1-1` to `s2-2-5`, all `.mp3`.
2. Merge and deploy the recordings first, then load the test file in **Admin → English tests**. The file holds the text and answers, not the audio.

## Local run
`MOCK_ENGLISH=imports/english/b2-01.json npx tsx tests/e2e/mock-supabase.ts`, then `ENGLISH_MOCK_AI=1 npm run dev` with the mock's URL and keys. Mock marks are labelled `[mock]` and the switch is ignored in production.
With the `AI` binding present, `next dev` may try to connect to Cloudflare; run `npx wrangler login` first if you want real marking locally.
