import { article } from './tokens.mjs';
import { inCountry } from './contrast.mjs';
export { article };
// The one-paragraph answer at the top of a country page, computed from the state's foreign-license rules.
const ALIAS = { UK: 'GB', EL: 'GR' };
// One page covers the three freely associated states.
const CODES = { 'freely-associated-states': ['FM', 'MH', 'PW'] };
// Waivers that only some holders get (by immigration status and the like) are never shown as a plain "waived".
const RESTRICTED = /^only\b|\bonly for\b|H-2[AB]|green.?card holders[^.]*\bonly\b|citizens? or permanent residents?|active-duty/i;
const joined = (a, word = 'and') => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ${word} ${a.at(-1)}`);
const WORST = ['unconfirmed', 'partial', 'listed', 'firm'];
// The agreement that covers this country's drivers, or null. status: firm (an ordinary holder with the paperwork gets it), listed (the
// state names the country but says the tests "may" be waived), partial (only some holders), unconfirmed (the state does not plainly say so). Only firm ones are ever shown as "Waived".
export function reciprocityFor(state, country) {
  const want = CODES[country.slug] || [country.iso2]; const dec = state.decisions?.rows;
  const hits = state.foreign.reciprocity.filter((r) => want.includes(ALIAS[r.iso2] || r.iso2));
  if (!hits.length) return null;
  const status = (r) => { const d = dec?.[r.iso2] || dec?.['*']; return d ? d.status : RESTRICTED.test(r.conditions || '') || /\(.*\)/.test(r.country) ? 'partial' : 'firm'; };
  const all = hits.length === want.length && hits.every((x) => x.waives.join() === hits[0].waives.join());
  const only = !all && hits.every((r) => status(r) === 'firm') ? `${joined(hits.map((x) => x.country))} licenses` : null;
  const worst = WORST[Math.min(...hits.map((r) => WORST.indexOf(status(r))), all ? 3 : 1)];
  const conditions = want.length > 1 ? `${hits.map((x) => x.country).join(', ')}: ${hits[0].conditions || ''}`.trim() : hits[0].conditions;
  return { ...hits[0], conditions, status: worst, who: only || (dec?.[hits[0].iso2] || dec?.['*'])?.who || null };
}
// { knowledge, road } each 'required' | 'waived' | 'conditional' | 'unknown'
export function testsFor(state, country) {
  const r = reciprocityFor(state, country); const base = state.decisions?.others || { knowledge: state.foreign.knowledgeTest, road: state.foreign.roadTest };
  const set = state.decisions?.countries?.[country.iso2];
  const out = { knowledge: base.knowledge, road: base.road, ...(set || {}), agreement: r };
  if (!r || !r.waives.length) return out;
  for (const k of ['knowledge', 'road']) {
    if (out[k] === 'waived') continue; // every foreign license already gets this
    if (r.waives.includes(k)) out[k] = r.status === 'firm' ? 'waived' : r.status === 'unconfirmed' ? 'unknown' : 'conditional';
    else if (out[k] === 'conditional' || out[k] === 'unknown') out[k] = 'required'; // an agreement that names one test leaves the other in place
  }
  return out;
}
// What someone moving with a U.S. license takes, by the kind of license. null where one answer would mislead.
const CASES = { 'new-resident-license-transfer': (s) => s.newResident, 'expired-out-of-state-license': (s) => s.decisions?.expired, 'puerto-rico-license': (s) => s.decisions?.puertoRico, 'us-territory-license': (s) => s.decisions?.territory };
export const isCase = (page) => page.def.slug in CASES;
export function situationTests(page) {
  if (page.country) return testsFor(page.state, page.country);
  const t = CASES[page.def.slug]?.(page.state);
  return t ? { knowledge: t.knowledge ?? t.knowledgeTest, road: t.road ?? t.roadTest } : null;
}
export function countryVerdict(state, country) {
  const t = testsFor(state, country); const S = state.name; const kt = state.terms.knowledgeTest; const rt = state.terms.roadTest; const A = state.agency.short[0].toUpperCase() + state.agency.short.slice(1);
  const lic = `${article(country.demonym)} ${country.demonym} license`;
  const r = t.agreement; const cond = r?.conditions ? ` ${r.conditions}` : ''; const named = r ? r.waives.filter((w) => r.status === 'firm' || state.decisions?.others[w] !== 'waived').map((w) => (w === 'road' ? rt : kt)).join(' and the ') : '';
  const noRoad = t.road === 'waived' && !r?.waives.includes('road');
  const rest = `expect the vision screening, the ${kt}${t.road === 'waived' ? '' : ` and the ${rt}`}`;
  if (r?.waives.length && r.status === 'partial') return `${S} drops the ${named} only for ${r.who || 'some holders'}, not for everyone with ${lic}.${cond} If that is not you, ${rest}.`;
  if (r?.waives.length && r.status === 'listed') return `${A} lists ${country.name} among the countries whose drivers may skip the ${named}, but it is not automatic${r.who ? `: ${r.who}` : ''}. Ask before you skip studying.${cond}`;
  if (r?.waives.length && r.status === 'unconfirmed') return `${S} may drop the ${named} for ${lic}, but this is not settled${r.who ? `: ${r.who}` : ''}. Prepare for the tests until ${A} confirms it.${cond}`;
  if (r && !r.waives.length && state.slug !== 'mississippi') return `Plan to pass the vision screening, the ${kt} and the ${rt}.${cond}`;
  if (r?.waives.length && t.knowledge === 'waived' && t.road === 'waived') return `${S} will exchange ${lic} without the ${kt} or the ${rt}.${cond}`;
  if (r?.waives.includes('road') && t.road === 'waived') return `${S} waives the ${rt} for ${lic}, but you still take the ${kt}.${cond}`;
  if (r?.waives.includes('knowledge') && t.knowledge === 'waived') return `${S} waives the ${kt} for ${lic}, but you still take the ${rt}.${cond}`;
  if (!r && country.iso2 === 'CA' && state.foreign.canada) return state.foreign.canada;
  if (state.slug === 'mississippi') return `You take the ${kt} and an eye exam. Mississippi gives no road test for a regular car license, and it does not exchange foreign licenses. ${state.foreign.residentDeadline || ''}`.trim();
  const shaky = state.unverified.some((u) => /^foreign\.(reciprocity|knowledgeTest|roadTest|note)/.test(u)); const note = state.foreign.note ? ` ${state.foreign.note}` : '';
  if (t.knowledge === 'required' && t.road === 'required') return `We found no published exchange agreement between ${S} and ${inCountry(country)}, so plan to pass the vision screening, the ${kt} and the ${rt} like a new driver.${shaky ? ` ${A} does not publish a full list, so ask before you book.` : ''}`;
  if (t.knowledge === 'required' && noRoad) return `You take the ${kt} and vision screening, but ${S} normally waives the ${rt} for holders of a valid foreign license.${note}`;
  if (t.knowledge === 'required' && t.road === 'conditional') return `You take the ${kt} and vision screening. Whether you also take the ${rt} depends on your license and documents.${note}`;
  return state.foreign.note || `${S} decides test waivers for ${country.demonym} drivers case by case, so prepare for the ${kt} and the ${rt}.`;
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
  const { yes, no } = languageFacts(state, def); const S = state.name; const k = state.knowledgeTest; const T = state.terms.knowledgeTest; const A = state.agency.short[0].toUpperCase() + state.agency.short.slice(1);
  const full = state.decisions ? state.decisions.languageList === 'complete' : !state.unverified.some((u) => /knowledgeTest\.(languages|englishOnly)/.test(u));
  const interp = state.accessibility.interpreter ? `Interpreters: ${state.accessibility.interpreter}` : '';
  const help = interp || k.audioNote || `Ask ${A} what help is available before you book.`; const rule = k.languageNote ? ` ${k.languageNote}` : '';
  if (full && k.englishOnly) return `${S} gives the ${T} in English only, so there is no ${joined(def.languages.map((n) => n[0]), 'or')} version.${rule || ` ${help}`}`;
  if (!full) {
    const known = k.languages.length ? ` We could confirm ${joined(k.languages)}.` : '';
    if (yes.length && !no.length) return `${joined(yes)} ${yes.length > 1 ? 'are' : 'is'} reported for the ${T}, but ${A} does not publish a complete, current list, so confirm when you book.${rule || ` ${help}`}`;
    if (yes.length) return `${joined(yes)} ${yes.length > 1 ? 'are' : 'is'} reported for the ${T}. We could not confirm ${joined(no, 'or')}, and ${A} does not publish a complete, current list, so ask before you book.${rule || ` ${help}`}`;
    return `We could not confirm ${article(no[0])} ${joined(no, 'or')} ${T}. ${A} does not publish a complete, current list, so ask before you book.${known}${rule || ` ${help}`}`;
  }
  if (!k.languages.length) return k.languageNote || `${S} does not publish a list of test languages. ${help}`;
  if (yes.length && !no.length) return `Yes. ${S} gives the ${T} in ${joined(yes)}. ${interp}`.trim();
  if (yes.length) return `${S} gives the ${T} in ${joined(yes)}, but ${joined(no)} ${no.length > 1 ? 'are' : 'is'} not on its list. ${help}`;
  return `${joined(no)} ${no.length > 1 ? 'are' : 'is'} not on ${S}’s list of written-test languages (${joined(k.languages)}). ${help}`;
}
