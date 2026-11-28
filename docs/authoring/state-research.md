# State dossier brief

You are building the rule base for a paid product that people use to pass real licensing tests.
A wrong number costs a reader a failed test or a traffic stop. A blank field costs nothing. So:

1. **Primary sources first.** Use the state's own licensing agency site, its driver handbook (usually a PDF:
   `curl -L -o x.pdf URL && pdftotext -layout x.pdf x.txt`, then grep), the motorcycle and CDL handbooks, and the
   state code. Use IIHS (GDL, speed limits, cell phones), GHSA, NCSL, NHTSA, AAA Digest of Motor Laws, AAMVA, FMCSA
   and MSF as cross-checks or fallbacks. Never use other practice-test sites (driving-tests.org, dmv-written-test.com
   and so on) as the only source for anything.
2. **If you cannot verify it, set it to `null`** (or `"unknown"` for enums) and add the dotted path to `unverified`.
   Do not fill from memory. Required non-null fields are few; make sure you really verify those.
3. **It is late November 2026.** Laws changed a lot in 2024-2026. Search specifically for: hands-free laws, English-only
   testing, non-domiciled CDL changes (FMCSA 2025-26 rules), GDL practice-hour changes, lane-filtering laws,
   move-over expansions, licence eligibility by immigration status, reciprocity agreements added, fee changes,
   senior renewal changes, knowledge-test redesigns and online testing. Record what you find in `changes`.
4. **Scope sources.** `sources` is a map of short keys to `{url,title,official,accessed}` (accessed = "2026-11-28").
   Every section has `src` listing keys. Cite the page that actually contains the fact. At least 5 official sources.
5. **Write in plain words**, complete but tight. Text fields are at most 600 characters. No marketing. American spelling.
   Include the number and its unit. Say who the rule applies to and any exception a test-taker would be asked about.

## Field notes

- `knowledgeTest.questions/passCorrect`: the standard adult passenger-car test. If minors get a different test
  (for example California), put it in `teenFormat`. If signs are a separately scored section, list it in `sections`.
- `knowledgeTest.englishOnly`: true only if the state now offers the car knowledge test in English only.
- `foreign.reciprocity`: one entry per foreign country whose licence holders get the knowledge and/or road test waived
  (Germany, France, South Korea, Taiwan, Japan, Canada, Ireland, Spain, Italy, Austria, Switzerland and others, depending
  on the state). Search the agency site, the administrative code, the embassy lists (German missions in the US list which
  states waive which tests; Korean embassy; TECRO; French consulates; Japan consulates) and state news. If the state waives
  for *all* foreign licences, say so in `foreign.note` and set `foreign.knowledgeTest`/`roadTest` to `waived`.
  Put Canadian rules in `canada` as well as `reciprocity`.
- `foreign.territories`: Puerto Rico, Guam, USVI, American Samoa, CNMI licences.
- `immigration.undocumentedEligible`: can a person without lawful presence get a standard or special driving credential today.
- `senior.ageTrigger`: the lowest age at which any renewal rule changes, or null if none.
- `cdl.nonDomiciled`: current state as of late 2026, including any pause.
- `forHire`: true only if the *state licence system* has a distinct chauffeur/for-hire class or endorsement below CDL.
- `nonCommercialHeavy`: does the state require a special non-commercial class or endorsement for heavy RVs or trailers.
- `roadRules.speed.*`: statutory defaults (mph numbers). `roadRules.parking.*`: feet. Null if the state sets none.
- `roadRules.rightOnRed/leftOnRed/uTurn`: the rule, in words, including one-way-to-one-way left on red and any city exception.
- `quirks`: 8-15 things that surprise people who learned to drive elsewhere: state-only manoeuvres (jughandles, Michigan lefts,
  Texas turnarounds), unusual legal limits, odd road-test elements, local signs and signals, unusual penalties. Each with `traits`
  saying who it bites (see `schema/taxonomy.mjs`, use `"everyone"` if broad).
- `commonFails`: what examiners in this state say people fail on. Search for agency statements, pass-rate data and news. If the state
  has published nothing, derive from the road-test scoring sheet and say so in `why`.
- `terrain`: weather, terrain and road network facts that show up on the test or the road test.
- `verification`: `researched` = "2026-11-28", `secondPass` = null, `corrections` = [].

Write `content/states/<slug>.json`, then run `node scripts/validate.mjs state <slug>` and fix until it passes.
Keep downloads in your own scratch directory, never in the repo. Do not touch any other file.

**Blocked sites.** Do not get around a block. If a site refuses automated access (403, bot wall, robots.txt, rate limit), do not change the user agent, use an archive, mirror or
proxy, or probe undocumented APIs. Use another official source you may read, or leave the field null and list it in `unverified`. If a tool call is denied, do not retry it another way.
