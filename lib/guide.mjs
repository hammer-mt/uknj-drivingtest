// The full guide. Only served after the email gate; never written to dist/.
import { h, layout, crumbs } from './html.mjs';
import { SECTIONS, table } from './sections.mjs';
import { contrasts } from './contrast.mjs';
import { countryVerdict } from './verdict.mjs';
import { fill } from './tokens.mjs';
import { examSpec } from './mocktest.mjs';
import * as content from './content.mjs';
import { payBox, sourceList, mistakeItem, versusTable } from './blocks.mjs';

export function guideModel(page) {
  const { state, segment, country, def } = page;
  const f = (t) => fill(t, page);
  const ov = content.overlay(state.slug);
  const own = ov.segments?.[segment.slug];
  const parts = [];
  const push = (id, title, ...body) => { const b = body.filter((x) => x != null && x !== '' && x !== false); if (b.length) parts.push({ id, title, body: b }); };
  const addSec = (k) => { const s = SECTIONS[k]?.(state, page); if (s) parts.push(s); };

  push('answer', 'The short answer', h`<div class="answer"><p>${country ? countryVerdict(state, country) : f(own?.verdict || segment.intro)}</p></div>`, own?.intro ? h`<p>${f(own.intro)}</p>` : null, country || own?.verdict ? h`<p>${f(segment.intro)}</p>` : null,
    !country ? h`<h3>This guide is for you if</h3><ul class="ticks">${segment.whoFor.map((x) => h`<li>${f(x)}</li>`)}</ul><h3>It is not for</h3><ul>${segment.notFor.map((x) => h`<li>${f(x)}</li>`)}</ul>` : null);

  if (segment.steps) push('steps', `Step by step in ${state.name}`, h`<ol class="steps">${segment.steps.map((x) => h`<li><h3>${f(x.title)}</h3><p>${f(x.body)}</p></li>`)}</ol>`);
  if (country) push('steps', `From your ${country.demonym} license to a ${state.name} one`, h`<ol class="steps">
    <li><h3>Find your deadline</h3><p>${state.foreign.residentDeadline || `Ask ${state.agency.short} how long you may drive on your ${country.demonym} license after you move.`} ${state.foreign.visitorRule || ''}</p></li>
    <li><h3>Get the paperwork right</h3><p>${[country.facts.licenceInEnglish ? null : state.foreign.translation, state.foreign.idpNote, state.documents.identity].filter(Boolean).join(' ')}</p></li>
    <li><h3>Vision screening and ${state.terms.knowledgeTest}</h3><p>${state.knowledgeTest.questions} questions, ${state.knowledgeTest.passCorrect} to pass. ${state.knowledgeTest.languageNote || ''} ${state.visionTest.standard || ''}</p></li>
    <li><h3>${state.terms.roadTest[0].toUpperCase() + state.terms.roadTest.slice(1)}</h3><p>${[state.roadTest.appointment, state.roadTest.vehicleRules.slice(0, 2).join(' ')].filter(Boolean).join(' ')}</p></li>
    <li><h3>Hand over or keep your license</h3><p>${state.foreign.surrender || `Ask ${state.agency.short} whether you must surrender it.`}</p></li></ol>`,
  country.homeTest ? h`<h3>How this differs from the test you passed at home</h3><p>${f(country.homeTest)}</p>` : null);

  const early = def.sections || [];
  for (const k of early) addSec(k);

  const watch = [...(own?.watch || []), ...(country ? country.traits.flatMap((t) => ov.traits?.[t]?.watch || []) : [])];
  if (watch.length) push('here', `What catches ${segment.plural || country.plural} in ${state.name}`, h`<ul class="watch">${watch.map((w) => h`<li><span aria-hidden="true"></span><div><h3>${f(w.title)}</h3><p>${f(w.detail)}</p></div></li>`)}</ul>`);
  if (country) { const c = contrasts(country, state); push('contrast', `${country.name} and ${state.name}, side by side`, versusTable(c, country, state)); }
  const mistakes = country ? country.habits : segment.mistakes;
  push('mistakes', `${mistakes.length} mistakes to unlearn`, h`<ul class="watch">${mistakes.map((m) => mistakeItem(m, f))}</ul>`);

  addSec('quirks');
  addSec('law');
  if (def.exam === 'motorcycle') addSec('motorcycle');
  if (def.exam === 'cdl') addSec('cdl');
  if (!early.includes('knowledge') && (!def.exam || def.exam === 'car')) addSec('knowledge');
  if (segment.studyPlan) push('plan', 'Study plan', table(segment.studyPlan.map((x) => [f(x.when), f(x.what)])));
  if (country) push('plan', 'Study plan', table([
    ['First evening', `Read the side-by-side table and the mistakes above. Write down every ${state.name} number that differs from what you know.`],
    ['Days 2 to 4', `Read ${state.handbook.title} once, straight through. Do the “Your traps” drill each day until you stop missing the same ones.`],
    ['Days 5 to 7', `Sit full ${state.knowledgeTest.questions}-question exams. Book the real one when you pass three in a row with ${Math.min(state.knowledgeTest.questions, state.knowledgeTest.passCorrect + Math.ceil(state.knowledgeTest.questions * 0.08))} or more correct.`],
    ['Before the road test', `Drive at least three hours in ${state.name} traffic with someone licensed here, covering every maneuver listed below.`]]));
  if (!early.includes('road') && (!def.exam || def.exam === 'car' || def.exam === 'moped')) addSec('road');
  if (segment.roadTest) push('behind-wheel', 'Behind the wheel: what to practice', h`${segment.roadTest.map((x) => h`<h3>${f(x.title)}</h3><p>${f(x.body)}</p>`)}`);
  addSec('fails');
  for (const k of ['vision', 'documents', 'fees']) if (!early.includes(k)) addSec(k);
  const paperwork = segment.paperwork || country?.paperwork;
  if (paperwork) push('paperwork', 'Paperwork that trips people up', h`<ul class="ticks">${paperwork.map((x) => h`<li>${f(x)}</li>`)}</ul>`);
  if (segment.testDay) push('test-day', 'Test-day checklist', h`<ul class="ticks">${segment.testDay.map((x) => h`<li>${f(x)}</li>`)}</ul>`);
  const myths = country ? country.myths : segment.myths;
  if (myths?.length) push('myths', 'Myths', table(myths.map((m) => [f(m.myth), f(m.fact)])));
  if (country) push('words', 'Words that change', table(country.vocabulary.map((v) => [v.home, v.us])));
  else if (segment.vocabulary?.length) push('words', 'Words to know', table(segment.vocabulary.map((v) => [f(v.term), f(v.meaning)])));
  const faqs = [...(own?.faqs || []), ...(country ? country.faqs : segment.faqs)];
  if (faqs.length) push('faq', 'Questions people ask', h`<div class="faq">${faqs.map((q) => h`<details><summary>${f(q.q)}</summary><p>${f(q.a)}</p></details>`)}</div>`);
  addSec('changes');
  push('sources', 'Sources', sourceList(page));
  // Section ids must be unique even if a dossier section and a guide section collide.
  const seen = new Set();
  return parts.filter((p) => !seen.has(p.id) && seen.add(p.id));
}

export function renderGuidePage(page) {
  const parts = guideModel(page); const e = examSpec(page);
  const trail = [{ label: 'Home', href: '/' }, { label: page.state.name, href: `/${page.state.slug}/` }, { label: page.label, href: page.path }, { label: 'Full guide' }];
  const body = h`<div class="wrap">${crumbs(trail)}
<h1 class="g-title">${page.h1}</h1>
<p class="muted">Rules checked ${page.state.verification.secondPass || page.state.verification.researched}. ${page.state.agency.name} has the final word.</p>
<div class="cols"><div>${parts.map((p) => h`<section id="${p.id}"><h2>${p.title}</h2>${p.body}</section>`)}</div>
<aside class="side"><nav class="panel toc" aria-label="In this guide"><h3>In this guide</h3><ol>${parts.map((p) => h`<li><a href="#${p.id}">${p.title}</a></li>`)}</ol></nav>${payBox(page, e, { compact: true })}</aside></div></div>`;
  return layout({ title: `${page.h1}: full guide`, path: page.path, description: page.meta, noindex: true, body });
}
