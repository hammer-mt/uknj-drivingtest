// "a UAE license", "an Indian license"
export const article = (d) => (/^(U(AE|k)|Eu|Uni)/.test(d) ? 'a' : /^[AEIOU]/i.test(d) ? 'an' : 'a');
// The one-paragraph answer at the top of a country page, computed from the state's foreign-license rules.
const ALIAS = { UK: 'GB', EL: 'GR' };
export function reciprocityFor(state, country) {
  return state.foreign.reciprocity.find((r) => (ALIAS[r.iso2] || r.iso2) === country.iso2) || null;
}
// { knowledge, road } each 'required' | 'waived' | 'conditional' | 'unknown'
export function testsFor(state, country) {
  const r = reciprocityFor(state, country); const f = state.foreign;
  const base = (country.iso2 === 'CA' && r) ? { knowledge: 'required', road: 'required' } : { knowledge: f.knowledgeTest, road: f.roadTest };
  const out = { ...base, agreement: r };
  if (r) for (const w of r.waives) out[w] = 'waived';
  return out;
}
export function countryVerdict(state, country) {
  const t = testsFor(state, country); const S = state.name; const kt = state.terms.knowledgeTest; const rt = state.terms.roadTest;
  const lic = `${article(country.demonym)} ${country.demonym} license`;
  const r = t.agreement;
  const cond = r?.conditions ? ` ${r.conditions}` : '';
  if (r && t.knowledge === 'waived' && t.road === 'waived') return `${S} will exchange ${lic} without the ${kt} or the ${rt}.${cond}`;
  if (r && t.road === 'waived') return `${S} waives the ${rt} for ${lic}, but you still take the ${kt}.${cond}`;
  if (r && t.knowledge === 'waived') return `${S} waives the ${kt} for ${lic}, but you still take the ${rt}.${cond}`;
  if (t.knowledge === 'required' && t.road === 'required') return `No exchange: ${S} has no agreement with ${country.name}, so you pass the vision screening, the ${kt} and the ${rt} like a new driver.`;
  if (t.knowledge === 'required' && t.road === 'waived') return `You take the ${kt} and vision screening, but ${S} waives the ${rt} for holders of a valid foreign license.`;
  if (t.knowledge === 'required' && t.road === 'conditional') return `You take the ${kt} and vision screening. Whether you also take the ${rt} depends on your license and documents.${state.foreign.note ? ` ${state.foreign.note}` : ''}`;
  return state.foreign.note ? state.foreign.note : `${S} decides test waivers for ${country.demonym} drivers case by case, so prepare for the ${kt} and the ${rt}.`;
}

// Language pages: is the car knowledge test given in this language here? Computed from the state's published list.
export function languageFacts(state, def) {
  const yes = []; const no = [];
  for (const names of def.languages) {
    const hits = state.knowledgeTest.languages.filter((l) => names.some((n) => new RegExp(`\\b${n}\\b`, 'i').test(l)));
    if (hits.length) yes.push(...hits); else no.push(names[0]);
  }
  return { yes: [...new Set(yes)], no };
}
export function languageVerdict(state, def) {
  const { yes, no } = languageFacts(state, def); const S = state.name; const k = state.knowledgeTest; const T = state.terms.knowledgeTest;
  const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
  const help = state.accessibility.interpreter || k.audioNote || k.languageNote || `Ask ${state.agency.short} what help is available before you book.`;
  if (k.englishOnly) return `${S} gives the ${T} in English only, so there is no ${list(def.languages.map((n) => n[0]))} version. ${k.languageNote || help}`;
  if (!k.languages.length) return k.languageNote || `${S} does not publish a list of test languages. ${help}`;
  if (yes.length && !no.length) return `Yes. ${S} gives the ${T} in ${list(yes)}. ${state.accessibility.interpreter || ''}`.trim();
  if (yes.length) return `${S} gives the ${T} in ${list(yes)}, but ${list(no)} ${no.length > 1 ? 'are' : 'is'} not on its list. ${help}`;
  return `${list(no)} ${no.length > 1 ? 'are' : 'is'} not on ${S}’s list of written-test languages (${list(k.languages)}). ${help}`;
}
