# State overlay brief

You are writing the part of each guide that exists nowhere else: what a specific kind of driver needs to know in one specific state.
File: a part file you are given; parts are merged into `content/overlays/<state>.json`. Schema: `schema/overlay.schema.json`.

Read `content/states/<state>.json` (the verified rules) and `lib/registry.mjs` (the segments). For each assigned segment write:

- `verdict` (30-60 words): the direct answer to "what do I have to do in <State>?" with the deciding facts. This is shown publicly and is the search snippet.
- `intro` (60-110 words): what is different about this state *for this person*. No filler, no restating the verdict.
- `watch` (3): the state rules most likely to catch this person, each with the rule, the number, and the wrong assumption they bring. `topic` from the taxonomy.
- `faqs` (2-3): state-specific questions this person would search. Answer in 30-80 words.
- `questions` (4): multiple choice, answerable only by knowing this state's rule for this person. Distractors are what they would assume (their old state's rule, the adult rule, last year's rule).
- For `traits` (driving-culture traits of foreign drivers): `watch` (2) and `questions` (3) on how this state's rules and roads catch people with that habit.

Hard rules:
1. **Every number, name, age, fee, deadline and waiver must come from the state dossier.** If the dossier has `null`, do not state it; say to confirm with the agency or leave it out. Do not look things up or fill from memory. A checker compares every number in your text with the dossier.
2. No two segments may share sentences. If two segments are close, find what truly differs.
3. If the honest answer is "you do not have to take the written test", say so plainly. We would rather lose a sale.
4. Questions: exactly one defensible answer; options shuffled at run time, so no letters, positions, "both", "all/none of the above"; spread the answer index; the correct option must usually not be the longest. `id` = `<segment-slug>-1`...; `topic` from `schema/taxonomy.mjs`; `traits` `[]`.
5. American spelling, plain words, second person, no exclamation marks, no marketing. Never use the em dash.

## Part file

`{"state":"<slug>","segments":{"<slug>":{"verdict":"","intro":"","watch":[],"faqs":[],"questions":[]}},"traits":{"<trait>":{"watch":[],"questions":[]}}}`

Check it with `node scripts/overlays.mjs check <state> <file>` from the repo and fix every problem. If a number is flagged and you are sure of it, it still has to come from the dossier: remove it.
Write in several chunks and assemble with a script; do not stop early. Use 3 `watch`, 2 `faqs` and 3 questions per segment unless told otherwise (4 questions for `general`).
Skip a segment only if its `applies(state)` in `lib/registry.mjs` is false for this state.
