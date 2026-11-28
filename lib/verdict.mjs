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
  const lic = `${/^[aeiou]/i.test(country.demonym) ? 'an' : 'a'} ${country.demonym} license`;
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
