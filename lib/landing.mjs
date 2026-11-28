// The public, indexable page for one (state, segment). Enough to answer the question; the full guide and the test are gated.
import { h, layout, crumbs, crumbsLd, jsonLd } from './html.mjs';
import { config } from '../site.config.mjs';
import * as content from './content.mjs';
import { fill } from './tokens.mjs';
import { examSpec, buildPool, freeForm, hash32 } from './mocktest.mjs';
import { signAlt } from './signs.mjs';
import { guideModel } from './guide.mjs';
import { contrasts, inCountry } from './contrast.mjs';
import { countryVerdict, languageVerdict, testsFor } from './verdict.mjs';
import { guideBox, testBox, versusTable, mistakeItem } from './blocks.mjs';
import { table } from './sections.mjs';
import { related, pagesIn, groups } from './pages.mjs';

const REQ = { required: 'Required', waived: 'Waived', conditional: 'Depends', unknown: 'Ask first' };

function exits(page, e) {
  const { state, country, def } = page; const out = [];
  if (country) { const t = testsFor(state, country); out.push(['Written test', REQ[t.knowledge]], ['Road test', REQ[t.road]]); }
  else if (def.family === 'relocation') out.push(['Written test', REQ[state.newResident.knowledgeTest]], ['Road test', REQ[state.newResident.roadTest]]);
  if (e.official) out.push([e.kind === 'cdl' ? e.name : 'Questions', `${e.questions}`], ['To pass', `${e.pass}`]);
  else if (['car', 'cdl', 'motorcycle'].includes(e.kind) && e.name !== 'Practice test') out.push(['Usual length', `${e.questions} questions`], ['To pass', `${e.pass}`]);
  if (e.minutes) out.push(['Time', `${e.minutes} min`]);
  return out.slice(0, 5);
}

export function optionalNote(page) {
  const { state, country, def } = page;
  const t = country ? testsFor(state, country) : def.family === 'relocation' ? { knowledge: state.newResident.knowledgeTest } : null;
  if (t?.knowledge === 'waived') return `${state.name} normally waives the written test in this situation. Take the free test if you want the practice; buy the guide only if you want the detail.`;
  return def.optionalTest ? def.optionalTest(state) : '';
}

export function samples(page, pool, n = 3) {
  const order = page.general ? ['o-', 'l-', 's-', 'n-'] : page.country ? ['c-', 'e-', 'x-', 't-', 'l-', 'n-'] : ['o-', 'x-', 't-', 'e-', 'c-', 's-', 'l-', 'n-'];
  const rank = (q) => { const i = order.findIndex((p) => q.id.startsWith(p)); return i < 0 ? 9 : i; };
  const onTest = new Set(freeForm(page).questions.map((q) => q.id)); // never print an answer that is on this page's own test
  return pool.questions.filter((q) => !onTest.has(q.id)).sort((a, b) => rank(a) - rank(b) || (page.country ? hash32(page.path + a.id) - hash32(page.path + b.id) : b.w - a.w)).slice(0, n);
}

// Hub links: every specialty page in this state. Each of those links back here through its breadcrumb and related list.
function finder(page) {
  const all = pagesIn(page.state.slug);
  const gs = [...groups().map((g) => ({ title: g.title, pages: all.filter((p) => !p.country && p.def.group === g.id) })), { title: 'By country of your current license', pages: all.filter((p) => p.country) }].filter((g) => g.pages.length);
  return h`<section id="find"><h2>Which of these is you?</h2><p>The general test is a good start. These ${all.length} pages have their own ${page.state.name} test and guide for one situation.</p><label for="fh" class="small muted">Filter</label><br><input id="fh" class="filter" data-filter=".fhl" autocomplete="off">${gs.map((g) => h`<div data-group><h3>${g.title}</h3><ul class="grid fhl">${g.pages.map((p) => h`<li><a href="${p.path}">${p.label}</a></li>`)}</ul></div>`)}</section>`;
}

// Each state shows a different few of a country's habits, words and questions, so 51 pages are not the same page.
const pick = (list, n, key, id) => list.map((x, i) => [hash32(`${key}:${id(x)}`), i, x]).sort((a, b) => a[0] - b[0]).slice(0, n).sort((a, b) => a[1] - b[1]).map((x) => x[2]);

export function renderLanding(page) {
  const { state, segment, country, def } = page;
  const f = (t) => fill(t, page);
  const ov = content.overlay(state.slug); const own = ov.segments?.[segment.slug];
  const e = examSpec(page); const pool = buildPool(page); const parts = guideModel(page);
  const verdict = country ? countryVerdict(state, country) : def.languages ? languageVerdict(state, def) : f(own?.verdict || segment.intro);
  const cs = country ? contrasts(country, state) : [];
  const traitWatch = country ? country.traits.flatMap((t) => ov.traits?.[t]?.watch || []) : [];
  const watch = country ? [...cs.filter((c) => c.trap).slice(0, 1).map((c) => ({ title: c.title, detail: `${c.home} ${c.here} ${c.trap}` })), ...traitWatch.slice(0, 1)] : (own?.watch || []).map((w) => ({ title: f(w.title), detail: f(w.detail) }));
  const pk = page.path;
  const shownHabits = country ? pick(country.habits, 4, pk, (m) => m.title) : []; const otherHabits = country ? country.habits.filter((m) => !shownHabits.includes(m)) : [];
  const mistakes = country ? country.habits : segment.mistakes;
  const faqs = [...(own?.faqs || []), ...(country ? pick(country.faqs, 3, pk, (q) => q.q) : segment.faqs)].slice(0, 6).map((q) => ({ q: f(q.q), a: f(q.a) }));
  const sample = samples(page, pool, page.general ? 8 : country ? 4 : 3);
  const who = page.general ? 'drivers' : segment.plural || country.plural;
  const formSize = Math.min(e.questions, pool.questions.length);
  const trail = page.general ? [{ label: 'Home', href: '/' }, { label: 'States', href: '/states/' }, { label: state.name, href: page.path }] : [{ label: 'Home', href: '/' }, { label: `${state.name} practice test`, href: `/${state.slug}/` }, { label: page.label, href: page.path }];
  const opt = optionalNote(page);
  const checked = state.verification.secondPass || state.verification.researched;
  const rel = related(page);
  const facts = def.facts ? table(def.facts(state, page)) : null;

  const body = h`<div class="wrap">${crumbs(trail)}
<div class="sign"><a class="sign-tab" href="/${state.slug}/">${state.name.toUpperCase()}</a><div class="sign-in">
<div><h1>${page.h1}</h1><p class="lede">${page.sub}</p></div>
<dl class="exits">${exits(page, e).map(([k, v]) => h`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
<div class="cta-row"><a class="btn yellow" href="/practice/${state.slug}/${segment.slug}/">Start the free practice test</a><a class="btn ghost" href="#${page.general ? 'find' : 'guide'}">${page.general ? 'Find your situation' : 'See the guide'}</a></div>
</div></div>
<div class="cols"><div>
<section id="answer"><h2>The short answer</h2><div class="answer"><p>${verdict}</p></div>${own?.intro ? h`<p class="prose">${f(own.intro)}</p>` : h`<p class="prose">${f(country ? country.intro : own?.verdict || def.languages ? segment.intro : '')}</p>`}</section>
${facts ? h`<section id="facts"><h2>${def.factsTitle ? def.factsTitle(state, page) : `${state.name} at a glance`}</h2>${facts}</section>` : ''}
${watch.length ? h`<section id="watch"><h2>Where ${who} go wrong in ${state.name}</h2><ul class="watch">${watch.map((w) => h`<li><span aria-hidden="true"></span><div><h3>${w.title}</h3><p>${w.detail}</p></div></li>`)}</ul>
${country ? '' : h`<details><summary>${mistakes.length} more mistakes covered in the guide</summary><ul class="locked">${mistakes.map((m) => h`<li>${f(m.title)}</li>`)}</ul></details>`}</section>` : ''}
${country ? h`<section id="habits"><h2>${country.demonym} habits to unlearn</h2><ul class="watch">${shownHabits.map((m) => mistakeItem(m, f))}</ul><p class="small muted">${otherHabits.length} more in the guide.</p></section><section id="home-test"><h2>If you passed your test at home</h2><p class="prose">${f(country.homeTest)}</p></section>` : ''}${cs.length ? h`<section id="versus"><h2>${inCountry(country).replace(/^t/, 'T')} and ${state.name}, side by side</h2>${versusTable(cs.slice(0, 4), country, state)}<p class="small muted">${cs.length - Math.min(4, cs.length)} more rows in the full guide.</p></section>` : ''}
<section id="samples"><h2>${sample.length} questions like the ones on the test</h2>${sample.map((q) => h`<div class="q"><p class="stem">${q.sign ? h`<img src="/images/signs/${q.sign}" alt="${signAlt(q.sign)}" width="84" height="84" loading="lazy">` : ''}<span>${q.q}</span></p><ol>${q.options.map((o) => h`<li>${o}</li>`)}</ol><details><summary>Show the answer</summary><p><strong>${q.options[q.answer]}</strong></p><p>${q.why}</p></details></div>`)}</section>
${page.general ? '' : h`<section class="panel"><h2>Not quite you?</h2><p>The <a href="/${state.slug}/">general ${state.name} permit practice test</a> covers everyone and links to every other ${state.name} situation.</p></section>`}
${country ? h`<section id="words"><h2>Words that change</h2>${table(pick(country.vocabulary, 6, pk, (v) => v.home).map((v) => [v.home, v.us]))}</section>` : ''}<section id="inside"><h2>What is in the full guide</h2><ul class="locked">${parts.map((p) => h`<li>${p.title}</li>`)}</ul></section>
${faqs.length ? h`<section id="faq" class="faq"><h2>Questions people ask</h2>${faqs.map((q) => h`<details><summary>${q.q}</summary><p>${q.a}</p></details>`)}</section>` : ''}
<section id="sources"><h2>Where this comes from</h2><p>Rules checked ${checked} against ${Object.values(state.sources).filter((s) => s.official).length} official sources, including:</p><ul class="srcs">${Object.values(state.sources).filter((s) => s.official).slice(0, country ? 3 : 6).map((s) => h`<li><a href="${s.url}" rel="nofollow noopener">${s.title}</a></li>`)}${country ? Object.values(country.sources).slice(0, 4).map((s) => h`<li><a href="${s.url}" rel="nofollow noopener">${s.title}</a></li>`) : ''}</ul><p class="small muted">${state.agency.name} has the final word. <a href="/about/">How we research</a>.</p></section>
</div><aside class="side">${testBox(page, e, formSize)}${guideBox(page, { note: opt, parts: parts.length, poolSize: pool.questions.length })}</aside></div>
${page.general ? finder(page) : ''}<section><h2>Related pages</h2><ul class="pills">${rel.map((r) => h`<li><a href="${r.path}">${r.text}</a></li>`)}</ul></section>
</div>`;
  const head = h`${crumbsLd(trail)}${faqs.length ? jsonLd({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map((q) => ({ '@type': 'Question', name: q.q, acceptedAnswer: { '@type': 'Answer', text: q.a } })) }) : ''}${jsonLd({ '@context': 'https://schema.org', '@type': 'WebPage', name: page.title, description: page.meta, url: config.siteUrl + page.path, lastReviewed: checked, about: { '@type': 'Thing', name: `${state.name} driver licensing` }, audience: { '@type': 'Audience', audienceType: segment.plural || country.plural } })}`;
  return layout({ title: page.title, description: page.meta, path: page.path, head, body, scripts: ['/js/site.js'] });
}
