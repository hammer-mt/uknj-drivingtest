// Assembles the question pool, the exam rules and the free form for one (state, segment) page.
import * as content from './content.mjs';
import { contrastQuestions } from './contrast.mjs';
import { fill, useSpec } from './tokens.mjs';
import { signAlt } from './signs.mjs';

// Endorsement tests follow the AAMVA model: these counts are the same almost everywhere, but few states publish them.
const CDL_EXAMS = {
  'cdl-general': { name: 'General Knowledge', n: 50 }, 'cdl-airbrakes': { name: 'Air Brakes', n: 25 }, 'cdl-combination': { name: 'Combination Vehicles', n: 20 },
  'cdl-hazmat': { name: 'Hazardous Materials', n: 30 }, 'cdl-tanker': { name: 'Tank Vehicles', n: 20 }, 'cdl-passenger': { name: 'Passenger Transport', n: 20 },
  'cdl-schoolbus': { name: 'School Bus', n: 20 }, 'cdl-doubles': { name: 'Doubles and Triples', n: 20 },
};
const CORE_FOR = { car: ['signs', 'driving'], motorcycle: ['motorcycle'], moped: ['moped', 'signs'], rv: ['rv-heavy', 'signs', 'driving'], 'for-hire': ['for-hire', 'driving', 'signs'] };
const VEHICLE_TOPICS = /^(motorcycle|moped|cdl-|rv-heavy|for-hire)/;

export const hash32 = (str) => { let x = 2166136261; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); } x ^= x >>> 15; x = Math.imul(x, 0x735a2d97); x ^= x >>> 15; return x >>> 0; };
const unit = (str) => (hash32(str) + 0.5) / 4294967296;
const unverified = (state, re) => state.unverified.some((u) => re.test(u));
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

// The page says "you need N of M" in the state's name only for numbers the state publishes. decisions is the reviewed reading of
// each dossier (docs/authoring/decisions.md); without it the list of open points is searched instead.
const openPoint = (state, vehicle, field) => state.unverified.some((u) => { const head = u.split('(')[0]; return head.includes(`${vehicle}.`) && head.includes(field); });
const share = (p) => `${Math.round(p)}%`;
// People who hold or have held a license somewhere, for states that give them a different version. On MIXED pages some have and some have
// not, so those pages name both.
const HOLDERS = new Set(['new-resident-license-transfer', 'puerto-rico-license', 'us-territory-license', 'foreign-license-holders', 'college-students-out-of-state', 'expired-license', 'returning-after-years-without-a-license', 'suspended-license', 'revoked-license', 'habitual-traffic-offender', 'dui-reinstatement', 'repeat-dui-reinstatement', 'points-and-ordered-reexam', 'license-after-prison', 'suspended-in-another-state', 'active-duty-military', 'military-spouses', 'nato-and-foreign-military', 'teen-moving-to-a-new-state', 'teen-after-gdl-violation', 'senior-license-renewal', 'senior-reexamination', 'memory-loss-and-driving-evaluation', 'full-license-after-probation']);
const MIXED = new Set(['expired-out-of-state-license', 'us-citizens-returning-from-abroad', 'us-citizens-raised-abroad']); const MIXED_FAMILIES = new Set(['immigration', 'foreign', 'language', 'medical', 'accessibility', 'retake']);

// official: the state publishes both the number of questions and the pass mark, so pages may call it the real format.
// sections: separately scored parts, each { name, kind: 'signs' | 'rest', questions, pass | null }. signTopics: what counts as a sign question.
export function examSpec(page) {
  const { state, def } = page; const kind = def.exam || 'car'; const S = state.name; const A = state.agency.short[0].toUpperCase() + state.agency.short.slice(1); const dec = state.decisions || {};
  const pct = (n, p = 0.8) => Math.ceil(n * p - 1e-9);
  if (kind === 'cdl') {
    const bank = def.banks[0];
    if (bank === 'cdl-pretrip') return { kind, name: 'Practice test', questions: 25, pass: 20, minutes: null, official: false, note: 'There is no written pre-trip test. This checks what you need to know before an examiner watches you do it.' };
    if (def.banks.length > 1) {
      const joint = def.banks.includes('cdl-combination') && dec.cdl?.joint; // one test for both
      const parts = def.banks.filter((b) => CDL_EXAMS[b] && !(joint && b === 'cdl-general')).map((b) => { if (joint && b === 'cdl-combination') return joint; const set = dec.cdl?.[b]; if (set) return `${CDL_EXAMS[b].name} (${set.questions} questions)`; const n = b === 'cdl-general' && state.cdl.generalQuestions; return `${CDL_EXAMS[b].name} (${n ? `${n} questions` : `usually ${CDL_EXAMS[b].n}`})`; });
      const note = parts.length > 1 ? `The real thing is separate tests: ${list(parts)}. You need 80% on each. This mixes them.` : `The written test is ${parts[0]}, and you need 80%. This practice test adds the pre-trip knowledge an examiner checks in person.`;
      return { kind, name: 'Mixed CDL practice test', own: true, questions: 50, pass: 40, minutes: null, official: false, note };
    }
    const e = CDL_EXAMS[bank]; const general = bank === 'cdl-general';
    const set = dec.cdl?.[bank]; if (set) return { kind, name: e.name, questions: set.questions, pass: set.pass ?? pct(set.questions), minutes: null, official: false, note: set.note };
    const n = (general && state.cdl.generalQuestions) || e.n; const pass = (general && state.cdl.generalPass) || pct(n);
    const official = general && state.cdl.generalQuestions != null && state.cdl.generalPass != null && !unverified(state, /^cdl\.general/);
    return { kind, name: e.name, questions: n, pass, minutes: null, official, note: official ? `${S} asks ${n} questions and you need ${pass}.` : `The ${e.name} test is usually ${n} questions. The pass mark is 80%, which is ${pass}.` };
  }
  if (kind === 'motorcycle') {
    const m = state.motorcycle; const p = dec.motorcyclePercent ?? state.knowledgeTest.passPercent ?? 80;
    const n = m.knowledgeQuestions ?? (m.knowledgePass ? Math.round(m.knowledgePass / (p / 100)) : 25); const pass = m.knowledgePass ?? pct(n, p / 100);
    const hasN = m.knowledgeQuestions != null && !openPoint(state, 'motorcycle', 'knowledgeQuestions'); const hasPass = m.knowledgePass != null && !openPoint(state, 'motorcycle', 'knowledgePass');
    const official = hasN && hasPass;
    const note = official ? `${S} asks ${n} questions and you need ${pass}.`
      : hasN ? `${S} asks ${n} questions. ${A} does not publish the pass mark${dec.motorcyclePercent ? ` as a number; ${share(p)} is ${pass}` : `, so we use ${pass}`}.`
        : hasPass ? `You need ${pass} right. ${A} does not publish how many questions are asked; at ${share(p)} that is about ${n}.`
          : `${A} does not publish the exact format. We use ${n} questions with ${pass} to pass${dec.motorcyclePercent ? ` (${share(p)})` : ''}.`;
    return { kind, name: 'Motorcycle knowledge test', own: m.knowledgeQuestions == null && m.knowledgePass == null, questions: n, pass, minutes: null, official, note };
  }
  if (kind === 'moped' || kind === 'rv' || kind === 'for-hire') return { kind, name: 'Practice test', questions: 25, pass: 20, minutes: null, official: false, note: 'Practice format: 25 questions, 20 to pass.' };

  const k = state.knowledgeTest; const name = state.terms.knowledgeTest;
  const hasN = dec.countPublished ?? !unverified(state, /^knowledgeTest\.questions/); const hasPass = dec.passPublished ?? !unverified(state, /^knowledgeTest\.pass/);
  const published = hasN && hasPass; const usual = ` ${A} does not publish these numbers; they are the ones usually reported.`;
  const inOffice = k.timeLimitMinutes && (dec.minutes ? dec.minutes === 'office' : !unverified(state, /^knowledgeTest\.timeLimit/)); const minutes = inOffice ? k.timeLimitMinutes : null;
  const within = (m) => (m ? ` within ${m} minutes` : ''); const online = k.timeLimitMinutes && !inOffice ? ` The ${k.timeLimitMinutes}-minute limit is for the online version.` : '';

  // Versions for younger drivers and for people already licensed somewhere.
  const y = dec.young || (k.teenFormat && !state.decisions ? { maxAge: 17, questions: k.teenFormat.questions, pass: k.teenFormat.passCorrect, minutes: null, where: 'office', published } : null);
  if (y && (def.teen || (def.age && def.age <= y.maxAge))) {
    const who = y.maxAge === 17 ? 'under-18s' : `drivers aged ${y.maxAge} and under`;
    return { kind, name, questions: y.questions, pass: y.pass, minutes: y.minutes || null, official: y.published, note: `${y.where === 'driver-ed' ? `In ${S}, ${who} take this test in driver education` : `${S} gives ${who} a different test`}: ${y.questions} questions, ${y.pass} to pass${within(y.minutes)}.${y.published ? '' : usual}` };
  }
  const x = dec.experienced; const mixed = x && !page.country && !HOLDERS.has(def.slug) && (MIXED.has(def.slug) || MIXED_FAMILIES.has(def.family));
  const alt = mixed ? ` ${x.note || `${S} gives ${x.who} a shorter test`}: ${x.questions} questions, ${x.pass} to pass.` : '';
  if (x && (page.country || HOLDERS.has(def.slug))) return { kind, name, questions: x.questions, pass: x.pass, minutes: x.minutes || null, official: Boolean(x.published), note: `${x.note || `${S} gives ${x.who} a shorter test`}: ${x.questions} questions, ${x.pass} to pass${within(x.minutes)}.${x.published ? '' : usual} A first license is ${k.questions} questions with ${k.passCorrect} to pass.` };

  const counted = k.sections.filter((s) => s.questions != null).map((s) => ({ name: s.name.replace(/\s*\(.*\)$/, ''), kind: /sign/i.test(s.name) ? 'signs' : 'rest', questions: s.questions, pass: s.passCorrect }));
  const rest = counted.filter((s) => s.kind === 'rest');
  if (counted.length) {
    const total = rest.length ? counted.reduce((t, s) => t + s.questions, 0) : k.questions;
    const pass = rest.length ? counted.reduce((t, s) => t + (s.pass ?? pct(s.questions)), 0) : k.passCorrect;
    const note = rest.length ? `${S} scores parts separately. ${list(counted.map((s) => `${s.name}: ${s.pass ?? '?'} of ${s.questions}`))}. You must pass every part.`
      : `${S} asks ${total} questions and you need ${pass}, including at least ${list(counted.map((s) => `${s.pass} of the ${s.questions} on ${s.name.toLowerCase()}`))}.`;
    return { kind, name, questions: total, pass, minutes, official: published, sections: counted, signTopics: dec.signPart === 'signs-and-signals' ? ['signs', 'signals-markings'] : ['signs'], note: `${note}${published ? '' : usual}${online}` };
  }
  const parts = k.sections.length ? ` It is scored in separate parts (${list(k.sections.map((s) => s.name.replace(/\s*\(.*\)$/, '')))}), which this test combines.` : '';
  const note = published ? `${S} asks ${k.questions} questions and you need ${k.passCorrect}${within(minutes)}.`
    : hasPass ? `${A} publishes the pass mark (${share(dec.passPercent ?? k.passPercent)}) but not the number of questions. ${k.questions} questions with ${k.passCorrect} to pass is the usual figure.`
      : hasN ? `${S} asks ${k.questions} questions${within(minutes)}. ${A} does not print the pass mark as a number; ${k.passCorrect} is the usual figure.`
        : `${A} does not publish an exact count. ${k.questions} questions with ${k.passCorrect} to pass is the figure usually reported.`;
  return { kind, name, questions: k.questions, pass: k.passCorrect, minutes, official: published && !k.sections.length && !mixed, note: note + online + parts + alt };
}
useSpec(examSpec);

// g is why the question is here: you = written for this kind of driver, law = this state's rules, core = national rules.
// f marks the share of shared questions that free forms may use. The same split applies on every page, so free forms never
// add up to the paid pool.
// The last pool is kept because one page view needs it several times.
let lastPage; let lastPool;
export function buildPool(page) { if (lastPage !== page) { lastPool = makePool(page); lastPage = page; } return lastPool; }
function makePool(page) {
  const { state, def, segment, country } = page;
  const kind = def.exam || 'car';
  const out = []; const seen = new Set(); const ids = new Set();
  const add = (list_, g, w = () => 1, ns = '', share = 0.45) => {
    for (const q of list_) {
      const key = q.q.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (q.except?.includes(state.abbr)) continue; // true everywhere else
      const id = `${ns}${q.id}`;
      if (seen.has(key) || ids.has(id)) continue;
      const weight = w(q);
      if (weight <= 0) continue;
      seen.add(key); ids.add(id);
      const text = fill(q.q, page, { plain: true }); const options = q.options.map((o) => fill(o, page, { plain: true }));
      out.push({ id, g, w: Math.round(weight * 100) / 100, f: unit(`free:${id}`) < share ? 1 : 0, h: hash32(`${text}|${options.join('|')}|${q.answer}`).toString(36), topic: q.topic, q: text, options, answer: q.answer, why: fill(q.why, page, { plain: true }), ...(q.sign ? { sign: q.sign, alt: signAlt(q.sign) } : {}) });
    }
  };
  const ov = content.overlay(state.slug);
  const traits = new Set([...(segment.traits || []), ...(country?.traits || [])]);

  // 1. Written for exactly this driver.
  add(ov.segments?.[segment.slug]?.questions || [], 'you', () => 3, 'o-', 0.67);
  add(content.extraBank(state.slug, segment.slug), 'you', () => 1.5, 'e-');
  if (country) {
    add(contrastQuestions(country, state), 'you', () => 2.5, '', 0.6);
    add(country.questions, 'you', () => 1.6, 'c-');
    for (const t of country.traits) add(ov.traits?.[t]?.questions || [], 'you', () => 2, `t-${t}-`);
  } else add(segment.questions, 'you', () => 1.6, 's-');

  // 2. This state's law, weighted toward what this driver gets wrong.
  const tw = def.topicWeights || segment.topicWeights || {};
  const hit = (q) => (q.traits || []).some((t) => traits.has(t));
  add(content.stateBank(state.slug), 'law', (q) => {
    if (kind === 'car') { if (VEHICLE_TOPICS.test(q.topic)) return 0; }
    else if (kind === 'motorcycle') { if (/^(moped|cdl-|rv-|for-)/.test(q.topic) || q.topic === 'gdl') return 0; return (q.topic === 'motorcycle' ? 4 : 0.5) * (tw[q.topic] ?? 1); }
    else if (kind === 'moped') { if (/^(cdl-|rv-|for-|motorcycle)/.test(q.topic)) return 0; return (q.topic === 'moped' ? 4 : 0.6) * (tw[q.topic] ?? 1); }
    else if (kind === 'cdl') { return q.topic.startsWith('cdl-') ? 3 : /^(alcohol-drugs|school-emergency|speed)$/.test(q.topic) ? 0.3 : 0; }
    else if (VEHICLE_TOPICS.test(q.topic) && q.topic !== def.banks?.[0]) return 0;
    return (tw[q.topic] ?? 1) * (hit(q) ? 1.8 : 1);
  }, 'l-');

  // 3. National rules. When a page covers several tests, each bank gets the same total weight, with the first one doubled.
  const banks = def.banks || CORE_FOR[kind];
  for (const [i, b] of banks.entries()) {
    const qs = content.coreBank(b); const even = kind === 'cdl' && banks.length > 1 ? (i === 0 ? 2 : 1) * (100 / Math.max(1, qs.length)) : 1;
    add(qs, 'core', (q) => (tw[q.topic] ?? 1) * (hit(q) ? 1.5 : 1) * (kind === 'car' ? 0.8 : 1) * even, 'n-');
  }
  const mix = page.general ? { you: 0.2, law: 0.55, core: 0.25 } : kind === 'car' ? { you: 0.35, law: 0.45, core: 0.2 } : kind === 'cdl' ? { you: 0.25, law: 0.1, core: 0.65 } : { you: 0.3, law: 0.25, core: 0.45 };
  return { state: state.slug, segment: segment.slug, title: page.testName, exam: examSpec(page), mix, questions: out };
}

export const isSign = (q, exam) => (exam.signTopics || ['signs']).includes(q.topic);

// One fixed form per page, in the length of the real test, drawn by the same weights the paid exam uses. Each question's draw key
// depends only on the page and the question, so a content edit moves as few questions as possible.
export function freeForm(page) {
  const pool = buildPool(page); const e = pool.exam; const pk = `${page.state.slug}/${page.segment.slug}`;
  const ranked = pool.questions.filter((q) => q.f).map((q) => [Math.pow(unit(`${pk}:${q.id}`), 1 / Math.max(0.01, q.w)), q]).sort((a, b) => b[0] - a[0] || (a[1].id < b[1].id ? -1 : 1)).map((x) => x[1]);
  const picked = []; const have = new Set();
  const take = (filter, n) => { for (const q of ranked) { if (n <= 0) break; if (!have.has(q.id) && filter(q)) { have.add(q.id); picked.push(q); n--; } } return n; };
  const fillMix = (n, filter) => {
    let left = n;
    for (const g of ['you', 'law']) { const want = Math.round(n * pool.mix[g]); left -= want - take((q) => q.g === g && filter(q), want); }
    left = take((q) => q.g === 'core' && filter(q), left);
    return take(filter, left);
  };
  if (e.sections) {
    const signs = e.sections.filter((s) => s.kind === 'signs').reduce((t, s) => t + s.questions, 0);
    // The real sign part shows signs and asks what they mean, so pictures come first and the usual mix does not apply.
    const short = take((q) => isSign(q, e), take((q) => isSign(q, e) && q.sign, signs));
    fillMix(e.questions - signs + Math.max(0, short), (q) => !isSign(q, e));
  } else fillMix(Math.min(e.questions, pool.questions.length), () => true);
  const order = e.sections ? (a, b) => Number(isSign(b, e)) - Number(isSign(a, e)) || unit(`o:${pk}:${a.id}`) - unit(`o:${pk}:${b.id}`) : (a, b) => unit(`o:${pk}:${a.id}`) - unit(`o:${pk}:${b.id}`);
  picked.sort(order);
  // Explanations shown for free come from this fixed handful, so retaking the form cannot reveal the rest.
  const free = new Set([...picked].sort((a, b) => unit(`w:${a.id}`) - unit(`w:${b.id}`)).slice(0, Math.ceil(picked.length * 0.2)).map((q) => q.id));
  return { exam: e, title: pool.title, poolSize: pool.questions.length, version: hash32(picked.map((q) => q.id + q.h).join('|')).toString(36), questions: picked, freeWhy: free };
}

// answers: { questionId: optionIndex }. Unanswered counts as wrong. Every separately scored part has to be passed.
export function grade(questions, answers, exam) {
  const rows = questions.map((q) => { const a = answers[q.id]; const pick = Number.isInteger(a) && a >= 0 && a < q.options.length ? a : null; return [q.id, pick, pick === q.answer ? 1 : 0, q.h]; });
  const total = rows.length; const score = rows.reduce((t, x) => t + x[2], 0);
  const need = Math.min(total, Math.ceil((exam.pass * total) / exam.questions));
  let sections = null;
  if (exam.sections && total >= exam.questions * 0.9) {
    sections = exam.sections.map((s) => {
      const idx = questions.map((q, i) => [q, i]).filter(([q]) => (s.kind === 'signs') === isSign(q, exam)).map(([, i]) => i);
      const c = idx.reduce((t, i) => t + rows[i][2], 0); const n = idx.length;
      const sn = s.pass == null ? 0 : Math.min(n, Math.ceil((s.pass * n) / s.questions));
      return { name: s.name, score: c, total: n, need: sn, pass: c >= sn };
    });
  }
  const pass = score >= need && (!sections || sections.every((s) => s.pass));
  return { total, score, need, pass, ...(sections ? { sections } : {}), rows };
}
