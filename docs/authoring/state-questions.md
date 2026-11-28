# Second pass and question bank brief

## Part 1: try to break the dossier

You did not write `content/states/<slug>.json`. Assume it contains mistakes. Go to the primary sources and check, at minimum:
knowledge-test question count and pass mark; retake rules; every GDL number (ages, hold months, hours, curfew, passengers);
adult-first-time rules (courses for 18-20 or under 25); foreign licence rules and **every** reciprocity entry; immigration eligibility;
senior renewal; BAC numbers; handheld-phone law (as of late 2026); seat-belt law; speed defaults; parking distances; high-beam and
signal distances; right/left on red; school-bus rule; motorcycle helmet, permit and course rules; CDL fees and non-domiciled status;
DUI and points numbers; fees. Look hard for changes that took effect in 2025 or 2026.

Fix errors in place, fill nulls you can verify, null out anything you cannot support, add sources, and log each change as one line in
`verification.corrections`. Set `verification.secondPass` to "2026-11-28". Re-run `node scripts/validate.mjs state <slug>`.

## Part 2: write the question bank

Write `content/questions/states/<slug>.json`: `{"bank":"<slug>","questions":[...]}`.
Each question: `id` (`<abbr lowercase>-001`...), `topic` (from `schema/taxonomy.mjs`), `q`, `options` (4, or 3 if only 3 are plausible),
`answer` (0-based index), `why`, `traits` (who tends to miss it; from the taxonomy; `[]` is fine), optional `sign`
(a filename in `public/images/signs/`, only when the picture is what the question is about), and `src` (a key in the state's `sources`).

Counts (minimums): signs 5, signals-markings 5, right-of-way 8, speed 8, parking 8, turns-lanes 8, sharing-road 6, school-emergency 8,
alcohol-drugs 8, phones-belts-kids 6, night-weather 6, highway 4, licensing-law 5, gdl 8, points-penalties 6, vehicle-crash 5,
state-quirks 8, seniors-medical 3, documents-process 4, motorcycle 8, moped 3, cdl-state 5.

Rules:
- Original wording. Never copy questions from the state's sample tests or any practice-test site.
- Exactly one defensible answer in this state today. If the law has exceptions, put them in the stem.
- Test the state's actual rule, not trivia. Prefer scenario stems ("You are driving... what must you do?") for at least half.
- Distractors are the mistakes real people make: the neighbouring state's number, the metric conversion, last year's law, the polite-but-illegal move.
- `why` states the rule and why the tempting wrong answer is wrong. Options are shuffled at run time, so never refer to a letter, a position,
  "both", "all of the above" or "none of the above".
- Vary answer positions and keep the correct option from being the longest most of the time (the validator enforces both).
- Every number must match the corrected dossier or a source you cite.

Run `node scripts/validate.mjs qstate <slug>` and fix until it passes. Do not touch any other file. Keep downloads out of the repo.

**Blocked sites.** Do not get around a block. If a site refuses automated access (403, bot wall, robots.txt, rate limit), do not change the user agent, use an archive, mirror or
proxy, or probe undocumented APIs. Use another official source you may read, or leave the field null and list it in `unverified`. If a tool call is denied, do not retry it another way.
