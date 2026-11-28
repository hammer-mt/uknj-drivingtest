# Segment guide brief

Each file powers up to 51 pages and a paid mock test. File: `content/segments/<slug>.json`; schema: `schema/segment.schema.json`.
Validate with `node scripts/validate.mjs segment <slug>`. The registry entry (slug, family, what exam it uses, which state sections are shown next to your text)
is in `lib/registry.mjs`; write to fit it.

**Everything must be true in every state where the page exists.** State numbers, ages, fees, hours, curfews and waivers are inserted automatically from verified
state dossiers right next to your text, so do not repeat or guess them. If a rule varies, say what decides it and point to "the {State} table in this guide", or use a token.
Tokens allowed in all text: {State} {abbr} {agency} {agencyFull} {office} {permit} {intermediate} {fullLicense} {knowledgeTest} {roadTest} {questions} {pass} {passPercent} {learnerAge} {handbook}.
Tokens insert mid-sentence, lower-case common nouns ("learner permit", "road test"); write "your {permit}", "the {roadTest}".

- `noun` ("British driver"-style singular, lower case except proper nouns, no article: "18-year-old getting a first license"); `plural` ("18-to-20-year-olds getting a first license").
  `label`: short menu label, 2-5 words.
- `title` (at most 60 characters once {State} = "Massachusetts" is inserted if you can; contains {State}), `h1` (contains {State}), `meta` (120-158 characters, contains {State}).
  Write for the query they type. No clickbait, no year.
- `intro`: 60-120 words: their actual situation and why a generic guide fails them.
- `steps`: the process in order for this person. `mistakes`: 12-16, specific to this person, each: what they do, what the law or examiner expects, how to fix it.
  Not generic beginner advice unless this group really does it more. `studyPlan`: realistic for their life. `roadTest`: what to practise (for CDL/motorcycle: skills test).
  `testDay`, `paperwork`, `myths`, `vocabulary`: useful to this person.
- `questions`: 28-40 original multiple-choice questions on what this group gets wrong. Universal answers only. Scenario stems. `id` = `<short-prefix>-01`...
  Options are shuffled at run time: never refer to letters/positions; no "all/none of the above"/"both"; spread the answer index; the correct option must usually not be the
  longest. `why` explains the rule and the tempting error.
- `topicWeights`: map topic (see `schema/taxonomy.mjs`) to weight 0-5 for drawing state-law questions; 1 is neutral. Omit topics that are neutral.
- `faqs`: 5-7 that people actually search. `sources`: at least 3, official where possible (IIHS, NHTSA, FMCSA, USCIS/SSA, MSF, AAMVA, CDC, etc).
- Plain words, short sentences, American spelling, respectful. No fear-mongering, no legal advice beyond the rule ("talk to an immigration lawyer before applying" is fine where it matters).
