# Country profile brief

Each file powers 51 pages ("British driver getting a Texas license", and so on), a side-by-side table against each state, and a free practice test whose missed questions drive a paid, personalized guide.
File: `content/countries/<slug>.json`; schema: `schema/country.schema.json`. Validate with `node scripts/validate.mjs country <slug>`.

**The one hard rule: everything here must be true in every US state.** State numbers are added automatically from verified state dossiers.
If a US rule varies (right-on-red exceptions, hydrant distance, helmet law, speed, phone law, BAC in Utah, roundabout signals, waivers, deadlines,
translations), describe it generically or use a token. Never write "the US limit is .08", "you must stop 20 feet from a school bus", "you have 30 days".
Tokens allowed in `intro, homeTest, habits, paperwork, myths, faqs, questions`: {State} {agency} {office} {permit} {intermediate} {knowledgeTest} {roadTest} {questions} {pass} {passPercent} {learnerAge} {handbook}.

- `facts`: home-country facts with sources (government, WHO Global Status Report on Road Safety, Vienna/Geneva convention status lists on UN Treaty
  Collection, embassy pages). `bacGeneral` in g/dL (0.05 = 0.5 g/l). Speeds in `speedUnit`. `speedMotorway` null if there is no general limit (explain in
  `speedNote`). `headlightFlash`/`horn`: what it means or how it is used at home, one sentence, or null. `signals`: e.g. "Red and amber together before green".
- `traits`: from the driving-culture traits in `schema/taxonomy.mjs` only (left-side-driver, metric, kmh, roundabout-native, priority-right, no-turn-on-red,
  manual-transmission, low-bac-home, no-school-bus-law, no-all-way-stop, two-wheeler-native, informal-lanes, horn-culture, camera-enforcement, vienna-signs,
  flashing-green, rear-amber, esl). Only ones that truly apply; 4-9 of them.
- `demonym` is an adjective ("British", "Dutch"); `plural` is the people as drivers ("British drivers"). `licenceName` is the document.
- `intro`: who these drivers are in the US and what makes this conversion different (no state numbers). `homeTest`: how their home theory/practical tests work and
  what will feel different in a US test (length, multiple choice, English wording, examiner style, parking lot vs street, automatic car).
- `habits`: 12-16 specific habits, each with what they do, what US law or examiners expect, and the fix. Be concrete and respectful: describe rules and road
  conditions, not national character. Include at least 4 that cost people the *road* test, and 4 that cost *written* questions.
- `vocabulary`: for English-speaking countries, home term to US term (give way/yield, dual carriageway/divided highway). For others, the home-language term
  for key test words with the US English word (in the original script).
- `paperwork`: licence translation, IDP treaty status, driving-record letter for insurance discounts, name order, date formats, etc.
- `questions`: 26-32 original multiple-choice questions aimed at this driver's wrong instincts. Universal answers only. Distractors are the home-country rule.
  `id` = `<iso2 lowercase>-01`... Options are shuffled at run time; never refer to letters/positions; no "all/none of the above"; spread the answer index;
  the correct option must usually not be the longest. `why` names the home rule and the US rule. No `sign` unless the picture is what is being asked about.
- `faqs`: 4-6 that people actually search, answered generically with tokens ("Can I use my ... licence in {State}?").
- Spelling: American, except home terms.

**Blocked sites.** Do not get around a block. If a site refuses automated access (403, bot wall, robots.txt, rate limit), do not change the user agent, use an archive, mirror or
proxy, or probe undocumented APIs. Use another official source you may read, or leave the field null and list it in `unverified`. If a tool call is denied, do not retry it another way.
