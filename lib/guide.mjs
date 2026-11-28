// The full guide. Only served to buyers; never written to dist/. With stats it is rearranged around what the reader missed.
import { h, layout, crumbs, list } from './html.mjs';
import { SECTIONS, lawGroups, table } from './sections.mjs';
import { contrasts, inCountry } from './contrast.mjs';
import { countryVerdict, languageVerdict, testsFor } from './verdict.mjs';
import { fill, article } from './tokens.mjs';
import * as content from './content.mjs';
import { sourceList, mistakeItem, versusTable } from './blocks.mjs';
import { TOPIC_NAMES } from './stats.mjs';
import { buildPool, examSpec } from './mocktest.mjs';
import { signAlt } from './signs.mjs';

// Where each scored topic is taught, in order of preference. The first place that exists wins; the digest covers every topic.
const READ = { gdl: ['intermediate', 'learner'], 'licensing-law': ['law-licensing-law'], 'points-penalties': ['law-points-penalties'], 'state-quirks': ['quirks'], 'seniors-medical': ['senior', 'medical', 'vision'], 'documents-process': ['documents', 'knowledge-test'] };

const stopped = (s) => (/[.?!](["”’)])?$/.test(s) ? s : `${s}.`);
// Rules by topic: what the questions test, stated as rules. Weak topics come first and get more of them.
function digest(page, stats, pool) {
  const weak = new Map((stats?.weak || []).map((w, i) => [w.topic, i])); const by = new Map();
  for (const q of pool.questions) { if (!by.has(q.topic)) by.set(q.topic, []); by.get(q.topic).push(q); }
  const missed = new Set((stats?.missed || []).map((m) => m.q.id));
  const order = [...by.keys()].sort((a, b) => (weak.get(a) ?? 99) - (weak.get(b) ?? 99) || by.get(b).length - by.get(a).length);
  return order.map((t) => {
    const unmissed = by.get(t).filter((q) => !missed.has(q.id)); // missed ones are explained in full further up, unless they are all there is
    const qs = (unmissed.length ? unmissed : by.get(t)).sort((a, b) => b.w - a.w).slice(0, weak.has(t) ? 14 : 8);
    const signs = t === 'signs';
    return h`<h3 id="rules-${t}">${TOPIC_NAMES[t] || t}${weak.has(t) ? h` <span class="tag hot">weak spot</span>` : ''}</h3><ul class="${signs ? 'signlist' : 'rules'}">${qs.map((q) => h`<li>${q.sign ? h`<img src="/images/signs/${q.sign}" alt="${signAlt(q.sign)}" width="64" height="64" loading="lazy">` : ''}<span><strong>${stopped(q.options[q.answer])}</strong> ${q.why}<span class="small muted"> ${q.q}</span></span></li>`)}</ul>`;
  });
}

function personalParts(page, stats, parts, mistakes, f) {
  const ids = new Set(parts.map((p) => p.id));
  const pool = buildPool(page); const topics = new Set(pool.questions.map((q) => q.topic));
  const law = new Set(lawGroups(page.state).filter((g) => g.rows.some(([, v]) => v != null && v !== '')).map((g) => `law-${g.topic}`));
  const where = (t) => [...(READ[t] || []), `law-${t}`].find((id) => ids.has(id) || law.has(id)) || (topics.has(t) ? `rules-${t}` : 'mistakes');
  const drill = (t) => `/test/${page.state.slug}/${page.segment.slug}/?topic=${t}`;
  const l = stats.last; const gap = l.need - l.score; const failed = (l.sections || []).filter((x) => !x.pass);
  const weak = stats.weak; const days = weak.slice(0, 4);
  const trend = stats.history.length > 1 ? h`<p>Your attempts: ${stats.history.slice(-8).map((x, i) => h`${i ? ', ' : ''}<span class="num">${x.score}/${x.total}</span>`)}.</p>` : '';
  const hot = mistakes.filter((m) => weak.some((w) => w.topic === m.topic));
  return { id: 'you', title: 'Where you stand', body: h`
<p class="answer">You scored <strong>${l.score} of ${l.total}</strong>${l.pass ? h`. You need ${l.need}, so that is a pass.` : gap > 0 ? h`, ${gap} short of the ${l.need} you need.` : h`, enough in total, but ${list(failed.map((x) => `${x.name.toLowerCase()} was ${x.score} of ${x.total} and needs ${x.need}`))}.`} ${weak.length ? h`Start with ${weak.slice(0, 3).map((w, i) => h`${i ? ', then ' : ''}<a href="#${where(w.topic)}">${w.name.toLowerCase()}</a>`)}.` : 'Nothing is marked wrong right now, so take a new test to find the next gap.'}</p>${trend}
${weak.length ? h`<div class="scroll"><table><thead><tr><th>Topic</th><th>Missed</th><th>Read</th></tr></thead><tbody>${weak.map((w) => h`<tr><th scope="row">${w.name}</th><td class="num">${w.n - w.c} of ${w.n}</td><td><a href="#${where(w.topic)}">Go to the rules</a></td></tr>`)}</tbody></table></div>` : ''}
${stats.strong.length ? h`<p class="muted">Solid so far: ${stats.strong.map((t) => t.name.toLowerCase()).join(', ')}. Skim those.</p>` : ''}
${hot.length ? h`<h3>Habits behind your misses</h3><ul>${hot.map((m) => h`<li><a href="#mistakes">${f(m.title)}</a></li>`)}</ul>` : ''}
${stats.missed.length ? h`<h3>Every question you missed, explained</h3>${stats.missed.map((m) => h`<details class="q"><summary>${m.q.q}</summary><p><strong>You said:</strong> ${m.pick == null ? 'left blank' : m.q.options[m.pick]}</p><p><strong>Correct:</strong> ${m.q.options[m.q.answer]}</p><div class="why"><p>${m.q.why}</p></div><p class="small"><a href="#${where(m.q.topic)}">${TOPIC_NAMES[m.q.topic] || m.q.topic} rules</a></p></details>`)}` : ''}
<h3>Your plan</h3><ol>${days.map((w, i) => h`<li><strong>Session ${i + 1}:</strong> read <a href="#${where(w.topic)}">${w.name.toLowerCase()}</a>, then <a href="${drill(w.topic)}">drill it</a> until you stop missing it.</li>`)}<li><strong>Then:</strong> take a new full test. Book the real one after three passes in a row${l.total >= 20 ? ` with at least ${Math.min(l.total, l.need + Math.ceil(l.total * 0.06))} correct` : ''}.</li></ol>
<p><a class="btn yellow" href="/test/${page.state.slug}/${page.segment.slug}/">Take a new test</a></p>` };
}

// The state's own answer comes first, so it wins over a general one to the same question, however that one is worded.
const FILLER = new Set('a an the do does did is are was be can could will would may must should i you my your me it its in on at to of for from with by and or if this that there have has had get need still any some when what how which who about here'.split(' '));
const keyWords = (q, state) => new Set(q.toLowerCase().replaceAll(state.toLowerCase(), ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter((w) => w && !FILLER.has(w)).map((w) => w.replace(/(?<=\w{3})(ies|es|s|ing|ed)$/, '')));
export function oneEach(faqs, state) {
  const kept = [];
  return faqs.filter((x) => {
    const k = keyWords(x.q, state); const kind = x.q.toLowerCase().match(/^(how many|how long|how much|how old|how|when|where|which|who|why|what)/)?.[0] || '';
    const same = kept.some((o) => { const both = [...k].filter((w) => o.k.has(w)).length; const all = new Set([...k, ...o.k]).size; return all > 0 && both / all >= 0.8 && (kind === o.kind || both === all); });
    if (!same) kept.push({ k, kind });
    return !same;
  });
}
// Where the state gives no road test at all, questions, steps and checklists about one are left out.
const ROAD = /\{roadTest\}|\broad test|driving test|skills test|behind-the-wheel test|\bexaminer/i;
const noRoadTest = (page) => Boolean(page.state.decisions?.noRoadTest) && (!page.def.exam || page.def.exam === 'car');
// Someone the state may call in for a driving evaluation does face an examiner.
const EVALUATED = new Set(['medical', 'senior', 'accessibility']); const mayBeEvaluated = (page) => EVALUATED.has(page.def.family) || page.def.slug === 'points-and-ordered-reexam';
const noRoadAtAll = (page) => noRoadTest(page) && !mayBeEvaluated(page);
const aboutRoad = (t) => ROAD.test(t) && !/\{knowledgeTest\}|\bexam\b|written test|vision/i.test(t);
export const forTest = (faqs, page) => (noRoadAtAll(page) ? faqs.filter((x) => !ROAD.test(x.q + x.a)) : faqs);
export const noRoadLead = (page) => (noRoadTest(page) && mayBeEvaluated(page) ? h`<p class="answer">${page.state.name} gives no road test to get a regular car license, but ${page.state.agency.short} can order a driving evaluation with an examiner. Where this mentions a road test, it is preparation for that drive.</p>` : noRoadAtAll(page) ? h`<p class="answer">${page.state.name} gives no road test for a regular car license. Skip anything about one; it applies in other states.</p>` : '');
export function homeTestLead(page) {
  if (!page.country) return '';
  const S = page.state.name; const t = testsFor(page.state, page.country);
  return noRoadAtAll(page) ? h`<p class="prose">${S} gives no road test for a regular car license, so only the written side of this comparison applies to you.</p>` : t.road === 'waived' && t.knowledge === 'waived' ? h`<p class="prose">With your license both tests are normally waived in ${S}. Read what follows only if you are asked to take one.</p>` : t.road === 'waived' ? h`<p class="prose">With your license the road test is normally waived in ${S}. Read what follows about it only if you are asked to take one.</p>` : '';
}

export function guideModel(page, stats = null) {
  const { state, segment, country, def } = page; const exam = examSpec(page); const t = country ? testsFor(state, country) : null;
  const noWritten = t?.knowledge === 'waived'; const noRoad = t?.road === 'waived';
  const f = (t) => fill(t, page);
  const ov = content.overlay(state.slug);
  const own = ov.segments?.[segment.slug];
  const parts = [];
  const push = (id, title, ...body) => { const b = body.filter((x) => x != null && x !== '' && x !== false); if (b.length) parts.push({ id, title, body: b }); };
  const addSec = (k) => { const s = SECTIONS[k]?.(state, page, stats); if (s) parts.push(s); };
  const weakTopics = new Map((stats?.weak || []).map((w, i) => [w.topic, i]));
  const byWeak = (list) => (stats ? [...list].sort((a, b) => (weakTopics.get(a.topic) ?? 99) - (weakTopics.get(b.topic) ?? 99)) : list);

  push('answer', 'The short answer', h`<div class="answer"><p>${country ? countryVerdict(state, country) : def.languages ? languageVerdict(state, def) : f(own?.verdict || segment.intro)}</p></div>`, own?.intro ? h`<p>${f(own.intro)}</p>` : null, country || own?.verdict || def.languages ? h`<p>${f(country ? country.intro : segment.intro)}</p>` : null,
    !country ? h`<h3>This guide is for you if</h3><ul class="ticks">${segment.whoFor.map((x) => h`<li>${f(x)}</li>`)}</ul><h3>It is not for</h3><ul>${segment.notFor.map((x) => h`<li>${f(x)}</li>`)}</ul>` : null);

  if (segment.steps) push('steps', `Step by step in ${state.name}`, noRoadLead(page), h`<ol class="steps">${segment.steps.filter((x) => !noRoadAtAll(page) || !aboutRoad(x.title)).map((x) => h`<li><h3>${f(x.title)}</h3><p>${f(x.body)}</p></li>`)}</ol>`);
  if (country) push('steps', `From your ${country.demonym} license to ${article(state.name)} ${state.name} one`, h`<ol class="steps">
    <li><h3>Find your deadline</h3><p>${state.foreign.residentDeadline || `Ask ${state.agency.short} how long you may drive on your ${country.demonym} license after you move.`} ${state.foreign.visitorRule || ''}</p></li>
    <li><h3>Get the paperwork right</h3><p>${[country.facts.licenceInEnglish ? null : state.foreign.translation, state.foreign.idpNote, state.documents.identity].filter(Boolean).join(' ')}</p></li>
    ${noWritten ? h`<li><h3>Vision screening</h3><p>With your license the ${state.terms.knowledgeTest} is normally waived. ${state.visionTest.standard || ''}</p></li>` : h`<li><h3>Vision screening and ${state.terms.knowledgeTest}</h3><p>${exam.note} ${state.knowledgeTest.languageNote || ''} ${state.visionTest.standard || ''}</p></li>`}
    ${noRoad ? (noWritten || state.decisions?.noRoadTest ? '' : h`<li><h3>No ${state.terms.roadTest}</h3><p>With your license it is normally waived. Ask before you book one.</p></li>`) : h`<li><h3>${state.terms.roadTest[0].toUpperCase() + state.terms.roadTest.slice(1)}</h3><p>${[state.roadTest.appointment, state.roadTest.vehicleRules.slice(0, 2).join(' ')].filter(Boolean).join(' ')}</p></li>`}
    <li><h3>Hand over or keep your license</h3><p>${state.foreign.surrender || `Ask ${state.agency.short} whether you must surrender it.`}</p></li></ol>`,
  country.homeTest ? h`<h3>How this differs from the test you passed at home</h3>${homeTestLead(page)}<p>${f(country.homeTest)}</p>` : null);

  const early = def.sections || [];
  for (const k of early) addSec(k);

  const watch = byWeak([...(own?.watch || []), ...(country ? country.traits.flatMap((t) => ov.traits?.[t]?.watch || []) : [])]);
  if (watch.length) push('here', `What catches ${segment.plural || country.plural} in ${state.name}`, h`<ul class="watch">${watch.map((w) => h`<li><span aria-hidden="true"></span><div><h3>${f(w.title)}</h3><p>${f(w.detail)}</p></div></li>`)}</ul>`);
  if (country) { const c = byWeak(contrasts(country, state)); push('contrast', `${inCountry(country).replace(/^t/, 'T')} and ${state.name}, side by side`, versusTable(c, country, state)); }
  const mistakes = byWeak(country ? country.habits : segment.mistakes);
  push('mistakes', `${mistakes.length} mistakes to unlearn`, h`<ul class="watch">${mistakes.map((m) => mistakeItem(m, f, weakTopics.has(m.topic)))}</ul>`);

  addSec('quirks');
  addSec('law');
  push('rules', 'What the questions test, by topic', digest(page, stats, buildPool(page)));
  if (def.exam === 'motorcycle') addSec('motorcycle');
  if (def.exam === 'cdl') addSec('cdl');
  if (!early.includes('knowledge') && (!def.exam || def.exam === 'car')) addSec('knowledge');
  if (stats) { /* the personal plan in the first section replaces the generic one */ }
  else if (segment.studyPlan) push('plan', 'Study plan', table(segment.studyPlan.filter((x) => !noRoadAtAll(page) || !aboutRoad(x.when + x.what)).map((x) => [f(x.when), f(x.what)])));
  else if (country) push('plan', 'Study plan', table([
    ['First evening', `Read the side-by-side table and the mistakes above. Write down every ${state.name} number that differs from what you know.`],
    ['Days 2 to 4', `Read ${state.handbook.title} once, straight through. Do the “Your traps” drill each day until you stop missing the same ones.`],
    ['Days 5 to 7', noWritten ? 'You normally skip the written test. Sit one full exam anyway: the questions you miss are the rules that will catch you on the road.' : `Sit full ${exam.questions}-question exams. Book the real one when you pass three in a row with ${Math.min(exam.questions, exam.pass + Math.ceil(exam.questions * 0.08))} or more correct${exam.sections ? ' and every part passed' : ''}.`],
    ['Before the road test', noRoad ? null : `Drive at least three hours in ${state.name} traffic with someone licensed here, covering every maneuver listed below.`]]));
  if (!early.includes('road') && (!def.exam || def.exam === 'car' || def.exam === 'moped')) addSec('road');
  if (segment.roadTest) push('behind-wheel', 'Behind the wheel: what to practice', noRoadLead(page), h`${segment.roadTest.map((x) => h`<h3>${f(x.title)}</h3><p>${f(x.body)}</p>`)}`);
  addSec('fails');
  for (const k of ['vision', 'documents', 'fees']) if (!early.includes(k)) addSec(k);
  const paperwork = segment.paperwork || country?.paperwork;
  if (paperwork) push('paperwork', 'Paperwork that trips people up', h`<ul class="ticks">${paperwork.map((x) => h`<li>${f(x)}</li>`)}</ul>`);
  if (segment.testDay) push('test-day', 'Test-day checklist', h`<ul class="ticks">${segment.testDay.filter((x) => !noRoadAtAll(page) || !aboutRoad(x)).map((x) => h`<li>${f(x)}</li>`)}</ul>`);
  const myths = country ? country.myths : segment.myths;
  if (myths?.length) push('myths', 'Myths', table(myths.map((m) => [f(m.myth), f(m.fact)])));
  if (country) push('words', 'Words that change', table(country.vocabulary.map((v) => [v.home, v.us])));
  else if (segment.vocabulary?.length) push('words', 'Words to know', table(segment.vocabulary.map((v) => [f(v.term), f(v.meaning)])));
  const faqs = oneEach([...(own?.faqs || []), ...forTest((country || segment).faqs, page)].map((q) => ({ q: f(q.q), a: f(q.a) })), state.name);
  if (faqs.length) push('faq', 'Questions people ask', h`<div class="faq">${faqs.map((q) => h`<details><summary>${q.q}</summary><p>${q.a}</p></details>`)}</div>`);
  addSec('changes');
  push('sources', 'Sources', sourceList(page));
  // Section ids must be unique even if a dossier section and a guide section collide.
  const seen = new Set();
  const out = parts.filter((p) => !seen.has(p.id) && seen.add(p.id));
  if (stats) out.unshift(personalParts(page, stats, out, mistakes, f));
  return out;
}

export function renderGuidePage(page, { stats = null, welcome = false } = {}) {
  const parts = guideModel(page, stats); const key = `${page.state.slug}/${page.segment.slug}`;
  const trail = [{ label: 'Home', href: '/' }, { label: page.state.name, href: `/${page.state.slug}/` }, ...(page.general ? [] : [{ label: page.label, href: page.path }]), { label: 'Guide' }];
  const body = h`<div class="wrap">${crumbs(trail)}
<h1 class="g-title">${page.guideName}</h1>
${welcome ? h`<p class="answer" role="status">Thanks, your guide is open. Bookmark this page; your Stripe receipt is your proof of purchase.</p>` : ''}
<p class="muted">Rules checked ${page.state.verification.secondPass || page.state.verification.researched}. ${page.state.agency.name} has the final word.</p>
${stats ? '' : h`<div class="gate"><h2>Let the guide fit you</h2><p>Take a test first and this guide will start with what you missed.</p><p><a class="btn yellow" href="/test/${key}/">Take a test</a></p></div>`}
<div class="cols"><div>${parts.map((p) => h`<section id="${p.id}"><h2>${p.title}</h2>${p.body}</section>`)}</div>
<aside class="side"><nav class="panel toc" aria-label="In this guide"><h3>In this guide</h3><ol>${parts.map((p) => h`<li><a href="#${p.id}">${p.title}</a></li>`)}</ol></nav><div class="gate"><h3>Retakes</h3><p>Unlimited tests with new questions. This guide updates after each one.</p><p><a class="btn yellow" href="/test/${key}/">Take a new test</a></p></div></aside></div></div>`;
  return layout({ title: page.guideName, noindex: true, body });
}
