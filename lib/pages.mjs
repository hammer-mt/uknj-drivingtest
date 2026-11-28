// Every (state, segment) page that exists, and the names and links that go with it.
import * as content from './content.mjs';
import { REGISTRY, COUNTRY_DEF, GROUPS } from './registry.mjs';
import { fill } from './tokens.mjs';
import { NEIGHBORS } from './geo.mjs';
import { article } from './verdict.mjs';
import { examSpec } from './mocktest.mjs';

export const slugify = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const countryPageSlug = (c) => `${slugify(c.demonym)}-drivers`;

let byCountrySlug;
function countryByPage(slug) {
  byCountrySlug ??= new Map(content.countrySlugs().map((s) => { const c = content.country(s); return [countryPageSlug(c), c]; }));
  return byCountrySlug.get(slug) || null;
}
const defBySlug = new Map(REGISTRY.map((d) => [d.slug, d]));
export const defFor = (slug) => defBySlug.get(slug) || (countryByPage(slug) ? COUNTRY_DEF : null);

// Registry entries without authored content are not published.
export const GENERAL = 'general';
// The general page is the state hub, so it is listed separately from the specialty segments.
let segCache;
export const segmentList = () => (segCache ??= REGISTRY.filter((d) => d.slug !== GENERAL && content.segmentContent(d.slug) && content.states().some((s) => applies(d, s))));
export const generalPage = (stateSlug) => getPage(stateSlug, GENERAL);
export const countryList = () => content.countrySlugs().map(content.country).sort((a, b) => a.name.localeCompare(b.name));
export const applies = (def, state) => !def.applies || Boolean(def.applies(state));

const pageCache = new Map();
export function getPage(stateSlug, segSlug) {
  const key = `${stateSlug}/${segSlug}`;
  if (pageCache.has(key)) return pageCache.get(key);
  const page = makePage(stateSlug, segSlug);
  if (page) pageCache.set(key, page); // unknown keys are not cached, so junk URLs cannot grow the map
  return page;
}
function makePage(stateSlug, segSlug) {
  const state = content.state(stateSlug);
  if (!state) return null;
  const path = `/${stateSlug}/${segSlug}/`;
  const country = countryByPage(segSlug);
  if (country) {
    const D = country.demonym; const S = state.name;
    return {
      state, country, def: COUNTRY_DEF, path, label: `${D} drivers`,
      segment: { slug: segSlug, plural: country.plural, noun: `${D} driver`, traits: ['everyone'] },
      h1: `Getting ${article(S)} ${S} license as ${article(D)} ${D} driver`,
      title: `${S} License for ${D} Drivers: Guide & Practice Test`,
      sub: `The ${S} rules that decide your case, the ${D} habits that lose marks, and a free practice test built around both.`,
      meta: clip(`Can you swap ${article(D)} ${D} license in ${S}? See which tests you take, the documents ${state.agency.short} wants, the habits that fail ${country.plural}, and a free ${S} practice test.`),
      testName: `${S} practice test for ${country.plural}`, guideName: `${S} guide for ${country.plural}`,
    };
  }
  const def = defBySlug.get(segSlug); const written = content.segmentContent(segSlug);
  if (!def || !written || !applies(def, state)) return null;
  // Titles that promise a road test are replaced where the state gives none.
  const segment = def.noRoad && state.decisions?.noRoadTest ? { ...written, ...def.noRoad } : written;
  const about = { state, def, country: null }; const f = (t) => fill(t, about);
  if (segSlug === GENERAL) {
    const S = state.name; const A = state.agency.short; const e = examSpec({ state, def });
    const real = e.official ? `in the real ${A} format` : 'in the usual format';
    return {
      state, country: null, def, segment, path: `/${stateSlug}/`, general: true, label: `All ${S} drivers`,
      h1: `${S} permit practice test`, title: `${S} Permit Practice Test: Free ${e.questions} Questions (${A})`,
      sub: `Free ${e.questions}-question practice test ${real}: ${e.pass} correct to pass. Then find the version written for your situation.`,
      meta: clip(`Free ${S} permit practice test: ${e.questions} questions ${real}, ${e.pass} to pass. ${S} rules, fees and the guide for your exact situation.`),
      testName: `${S} practice test`, guideName: `${S} driving test guide`,
    };
  }
  return {
    state, country: null, def, segment, path, label: segment.label, h1: f(segment.h1), title: f(segment.title), meta: clip(f(segment.meta)),
    sub: `${def.sub ? f(def.sub) : `A free practice test and guide for ${f(segment.plural)} in ${state.name}, built on ${state.agency.short} rules.`}`,
    testName: `${state.name} practice test: ${segment.label}`, guideName: `${state.name} guide: ${segment.label}`,
  };
}
const clip = (s) => (s.length <= 165 ? s : s.slice(0, 162).replace(/\s+\S*$/, '') + '…');

export function* allPages() {
  for (const s of content.stateSlugs()) {
    const g = generalPage(s); if (g) yield g;
    for (const d of segmentList()) { const p = getPage(s, d.slug); if (p) yield p; }
    for (const c of countryList()) { const p = getPage(s, countryPageSlug(c)); if (p) yield p; }
  }
}
export const pagesIn = (stateSlug) => [...segmentList().map((d) => getPage(stateSlug, d.slug)), ...countryList().map((c) => getPage(stateSlug, countryPageSlug(c)))].filter(Boolean);
export const pagesFor = (segSlug) => content.states().map((s) => getPage(s.slug, segSlug)).filter(Boolean);
export const groups = () => GROUPS;

export function related(page) {
  const out = []; const add = (p, text) => { if (p && p.path !== page.path && !out.some((o) => o.path === p.path)) out.push({ path: p.path, text: text || p.title }); };
  for (const n of (NEIGHBORS[page.state.abbr] || []).slice(0, 5)) {
    const st = content.states().find((s) => s.abbr === n);
    if (st) { const p = getPage(st.slug, page.segment.slug); add(p, page.general ? `${st.name} permit practice test` : `${page.label} in ${st.name}`); }
  }
  if (page.general) return [...out, { path: '/states/', text: 'Every state' }, { path: '/guides/', text: 'Every situation' }];
  if (page.country) {
    for (const s of ['foreign-license-holders', 'international-students', 'h1b-and-work-visa']) { const p = getPage(page.state.slug, s); add(p, p?.h1); }
    for (const c of countryList().filter((c) => c.slug !== page.country.slug && (c.facts.side === page.country.facts.side) && c.traits.filter((t) => page.country.traits.includes(t)).length >= 3).slice(0, 4)) { const p = getPage(page.state.slug, countryPageSlug(c)); add(p, `${p.label} in ${page.state.name}`); }
  } else {
    for (const d of segmentList().filter((d) => d.group === page.def.group)) { const p = getPage(page.state.slug, d.slug); add(p, p?.h1); if (out.length > 11) break; }
  }
  out.unshift({ path: `/${page.state.slug}/`, text: `${page.state.name} permit practice test` });
  out.push( { path: `/guides/${page.segment.slug}/`, text: content.states().length >= 51 ? `${page.label} in every state` : `${page.label} by state` });
  return out.slice(0, 14);
}

// Pages whose topic says something sensitive about the reader. Their email address is not stored next to it.
const PRIVATE_FAMILIES = new Set(['immigration', 'medical', 'accessibility', 'reinstatement']);
const PRIVATE_SLUGS = new Set(['foster-youth', 'minors-without-a-parent-signature', 'teen-after-gdl-violation', 'ticketed-for-driving-without-a-license', 'no-birth-certificate-or-address', 'teens-on-visas-and-exchange-students', 'cdl-for-immigrants', 'cdl-return-after-downgrade', 'deaf-cdl-drivers', 'cdl-vision-diabetes-and-limb-exemptions', 'driving-test-anxiety', 'senior-reexamination', 'suspended-in-another-state']);
export const isPrivateTopic = (page) => !page.country && (PRIVATE_FAMILIES.has(page.def.family) || PRIVATE_SLUGS.has(page.segment.slug));
