# National question banks

These questions are used in all 51 jurisdictions, so every one must be true everywhere in the United States.
No state-specific numbers (no "stop within 25 feet of a school bus", no "hydrant distance is 15 feet", no BAC below the federal .04 CDL
number, no speed limits). If the right answer varies by state, the question does not belong here.

- Signs, signals and markings: MUTCD (11th edition) and the pictures in `public/images/signs/`.
- Safe driving: NHTSA, FHWA, the AAMVA Noncommercial Model Commercial Driver guidance and several state handbooks that agree.
- Motorcycle: MSF Motorcycle Operator Manual (the base for nearly every state motorcycle handbook).
- CDL: the AAMVA model CDL Manual (2005 model, as revised; any recent state CDL manual carries the same text) plus 49 CFR Parts 380-399, 383, 392, 395, 396,
  397, 171-180. FMCSA English-proficiency enforcement, ELDT and Clearinghouse rules as of November 2026.
- Moped, RV/heavy non-commercial, for-hire: only what is universal.

File: `content/questions/core/<bank>.json` = `{"bank":"<bank>","questions":[...]}` using the schema in `schema/questions.schema.json`.
`id` = `<bank>-001`... . `src` = a short plain citation, for example "MUTCD 11th ed. 2B.04", "MSF MOM: lane positions", "AAMVA CDL Manual 5.1.6", "49 CFR 392.10".
`traits` = who tends to miss it (from `schema/taxonomy.mjs`).

Rules: original wording; one defensible answer; scenario stems for at least half; distractors are real mistakes; `why` states the rule and why the
tempting wrong answer is wrong; options are shuffled, so never refer to letters or positions, and never use "all/none of the above" or "both";
vary answer positions; the correct option must not usually be the longest. Validate with `node scripts/validate.mjs qcore <bank>`.

**Blocked sites.** Do not get around a block. If a site refuses automated access (403, bot wall, robots.txt, rate limit), do not change the user agent, use an archive, mirror or
proxy, or probe undocumented APIs. Use another official source you may read, or leave the field null and list it in `unverified`. If a tool call is denied, do not retry it another way.
