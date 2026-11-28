# The `decisions` block

A dossier records what sources say, with caveats in prose. Pages need yes or no: may this tile say "Waived"? May this page say a language is not offered? Working that out from the prose with text patterns produced wrong answers, so each state carries the reviewed reading. Two readers decide independently from the dossier alone, and differences are settled by a third look.

| Field | Meaning |
|---|---|
| `others` | `knowledge` and `road` for a valid foreign license from a country with no row in `foreign.reciprocity`. `required` when the state says everyone else tests, `waived` only when it normally drops the test for any valid foreign license, `conditional` when it depends on the case. |
| `rows` | One entry per `iso2` in `foreign.reciprocity` (`*` for a large group on identical terms). `firm`: a 30-year-old with a valid ordinary license, lawfully resident on any status, who does the paperwork, surely skips the tests. `listed`: the agency names the country but says the tests "may" be waived. `partial`: only some do (one province, one nationality, one immigration status, years of experience). `unconfirmed`: the state itself does not plainly grant it. `who` finishes "only for ..." or gives the reason. Only `firm` is shown as "Waived". |
| `countries` | Optional. Tests for one country, by `iso2`, where neither `others` nor `rows` fits. |
| `noRoadTest` | Optional. `true` where the state gives no road test for an ordinary car license (Mississippi). |
| `cdl` | Optional. Written CDL tests whose size differs from the national one, by question bank, each with a `note`. `joint` is the wording where general knowledge and combination vehicles are one test. |
| `languageList` | `complete`: the state publishes its whole list, so a page may say a language is not on it. `partial` or `none` otherwise. |
| `minutes` | What `timeLimitMinutes` limits: the `office` test, only the `online` one, or `none`. |
| `expired`, `puertoRico`, `territory` | Tests for an expired out-of-state license, a Puerto Rico license, and one from another territory. |
| `experienced`, `young` | A different version of the car test for people already licensed, or up to `maxAge`. `published` means the agency prints both numbers. |
| `signPart` | `signs`, or `signs-and-signals` where the separately scored sign test covers signals and markings too. |
| `motorcyclePercent` | The pass percentage for the motorcycle test, if the state gives one. |
| `countPublished`, `passPublished` | Whether the agency, statute or rule gives the number of questions, and the pass mark, of the ordinary car test. `passPercent` is the published percentage where it differs from the usual count. |

When a rule changes, change the field it rests on and then read this block again.
