// Assembles the question pool and exam rules for one (state, segment) page.
import * as content from './content.mjs';
import { contrastQuestions } from './contrast.mjs';
import { fill } from './tokens.mjs';

// Endorsement and class tests follow the AAMVA model: these counts are the same almost everywhere.
const CDL_EXAMS = {
  'cdl-general': { name: 'General Knowledge', n: 50 }, 'cdl-airbrakes': { name: 'Air Brakes', n: 25 }, 'cdl-combination': { name: 'Combination Vehicles', n: 20 },
  'cdl-hazmat': { name: 'Hazardous Materials', n: 30 }, 'cdl-tanker': { name: 'Tank Vehicles', n: 20 }, 'cdl-passenger': { name: 'Passenger Transport', n: 20 },
  'cdl-schoolbus': { name: 'School Bus', n: 20 }, 'cdl-doubles': { name: 'Doubles and Triples', n: 20 }, 'cdl-pretrip': { name: 'Pre-trip and Skills', n: 20 },
};
const CORE_FOR = { car: ['signs', 'driving'], motorcycle: ['motorcycle'], moped: ['moped', 'signs'], rv: ['rv-heavy', 'signs', 'driving'], 'for-hire': ['for-hire', 'driving', 'signs'] };
const VEHICLE_TOPICS = /^(motorcycle|moped|cdl-|rv-heavy|for-hire)/;

export function examSpec(page) {
  const { state, def } = page; const k = state.knowledgeTest;
  const kind = def.exam || 'car';
  const pct = (n, p = 0.8) => Math.ceil(n * p);
  if (kind === 'cdl') {
    const first = def.banks[0]; const e = CDL_EXAMS[first];
    const n = first === 'cdl-general' ? state.cdl.generalQuestions || 50 : e.n;
    const pass = first === 'cdl-general' ? state.cdl.generalPass || pct(n) : pct(n);
    return { kind, name: e.name, questions: n, pass, minutes: null, official: true, note: `The ${e.name} test is normally ${n} questions with ${pass} correct to pass.` };
  }
  if (kind === 'motorcycle') {
    const n = state.motorcycle.knowledgeQuestions || 25; const official = state.motorcycle.knowledgeQuestions != null;
    const pass = state.motorcycle.knowledgePass || pct(n);
    return { kind, name: 'Motorcycle knowledge test', questions: n, pass, minutes: null, official, note: official ? `${state.name} asks ${n} questions and you need ${pass}.` : `Practice format: ${n} questions, ${pass} to pass.` };
  }
  if (kind === 'moped' || kind === 'rv' || kind === 'for-hire') return { kind, name: 'Practice test', questions: 25, pass: 20, minutes: null, official: false, note: 'Practice format: 25 questions, 20 to pass.' };
  const teen = def.teen && k.teenFormat;
  const n = teen ? k.teenFormat.questions : k.questions; const pass = teen ? k.teenFormat.passCorrect : k.passCorrect;
  const published = !state.unverified.some((u) => /^knowledgeTest\.(questions|passCorrect)\b/.test(u));
  return { kind, name: state.terms.knowledgeTest, questions: n, pass, minutes: k.timeLimitMinutes, official: published, sections: k.sections?.length ? k.sections : null, note: !published ? `${state.agency.short} does not publish an exact count. ${n} questions with ${pass} to pass is the figure usually reported.` : `${state.name} asks ${n} questions and you need ${pass}${k.timeLimitMinutes ? ` within ${k.timeLimitMinutes} minutes` : ''}.` };
}

// Pool order within a group does not matter; the browser draws from it. `g` is why the question is here:
//   you = written for this kind of driver, law = this state's rules, core = national rules
export function buildPool(page) {
  const { state, def, segment, country } = page;
  const kind = def.exam || 'car';
  const out = []; const seen = new Set();
  const add = (list, g, w = () => 1, ns = '') => {
    for (const q of list) {
      const key = q.q.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (seen.has(key)) continue;
      const weight = w(q);
      if (weight <= 0) continue;
      seen.add(key);
      out.push({ id: `${ns}${q.id}`, g, w: Math.round(weight * 100) / 100, topic: q.topic, q: fill(q.q, page), options: q.options.map((o) => fill(o, page)), answer: q.answer, why: fill(q.why, page), ...(q.sign ? { sign: q.sign } : {}) });
    }
  };
  const ov = content.overlay(state.slug);
  const traits = new Set([...(segment.traits || []), ...(country?.traits || [])]);

  // 1. Written for exactly this driver.
  add(ov.segments?.[segment.slug]?.questions || [], 'you', () => 3, 'o-');
  add(content.extraBank(state.slug, segment.slug), 'you', () => 1.5, 'e-');
  if (country) {
    add(contrastQuestions(country, state), 'you', () => 2.5);
    add(country.questions, 'you', () => 1.6, 'c-');
    for (const t of country.traits) add(ov.traits?.[t]?.questions || [], 'you', () => 2, `t-${t}-`);
  } else {
    add(segment.questions, 'you', () => 1.6, 's-');
  }

  // 2. This state's law, weighted toward what this driver gets wrong.
  const tw = def.topicWeights || segment.topicWeights || {};
  const hit = (q) => (q.traits || []).some((t) => traits.has(t));
  add(content.stateBank(state.slug), 'law', (q) => {
    if (kind === 'car') { if (VEHICLE_TOPICS.test(q.topic)) return 0; }
    else if (kind === 'motorcycle') { if (/^(moped|cdl-|rv-|for-)/.test(q.topic) || q.topic === 'gdl') return 0; return q.topic === 'motorcycle' ? 4 : 0.5; }
    else if (kind === 'moped') { if (/^(cdl-|rv-|for-|motorcycle)/.test(q.topic)) return 0; return q.topic === 'moped' ? 4 : 0.6; }
    else if (kind === 'cdl') { return q.topic.startsWith('cdl-') ? 3 : /^(alcohol-drugs|school-emergency|speed)$/.test(q.topic) ? 0.3 : 0; }
    else if (VEHICLE_TOPICS.test(q.topic) && q.topic !== def.banks?.[0]) return 0;
    return (tw[q.topic] ?? 1) * (hit(q) ? 1.8 : 1);
  }, 'l-');

  // 3. National rules.
  const banks = def.banks || CORE_FOR[kind];
  for (const b of banks) add(content.coreBank(b), 'core', (q) => (tw[q.topic] ?? 1) * (hit(q) ? 1.5 : 1) * (kind === 'car' ? 0.8 : 1), 'n-');

  return { state: state.slug, segment: segment.slug, title: page.testName, exam: examSpec(page), mix: page.general ? { you: 0.2, law: 0.55, core: 0.25 } : kind === 'car' ? { you: 0.35, law: 0.45, core: 0.2 } : kind === 'cdl' ? { you: 0.25, law: 0.1, core: 0.65 } : { you: 0.3, law: 0.25, core: 0.45 }, questions: out };
}

// ---- the free test -------------------------------------------------------------------------
const hash32 = (str) => { let x = 2166136261; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
function rng(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// One fixed form per page, in the official length, drawn by the same weights the paid exam uses.
// It is fixed so that a free visitor cannot harvest the whole pool by reloading.
export function freeForm(page) {
  const pool = buildPool(page); const n = Math.min(pool.exam.questions, pool.questions.length);
  const r = rng(hash32(`${page.state.slug}/${page.segment.slug}`));
  const draw = (list, k) => list.map((q) => [Math.pow(r(), 1 / Math.max(0.01, q.w)), q]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, k)).map((x) => x[1]);
  const g = (k) => pool.questions.filter((q) => q.g === k);
  const you = Math.round(n * pool.mix.you); const law = Math.round(n * pool.mix.law);
  const picked = [...draw(g('you'), you), ...draw(g('law'), law), ...draw(g('core'), n - you - law)];
  if (picked.length < n) { const have = new Set(picked.map((q) => q.id)); picked.push(...draw(pool.questions.filter((q) => !have.has(q.id)), n - picked.length)); }
  for (let i = picked.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [picked[i], picked[j]] = [picked[j], picked[i]]; }
  return { exam: pool.exam, title: pool.title, poolSize: pool.questions.length, version: hash32(picked.map((q) => q.id + q.answer + q.options.join()).join('|')).toString(36), questions: picked };
}

// answers: { questionId: optionIndex }. Unanswered counts as wrong.
export function grade(questions, answers, exam) {
  const rows = questions.map((q) => { const a = answers[q.id]; const pick = Number.isInteger(a) && a >= 0 && a < q.options.length ? a : null; return [q.id, pick, pick === q.answer ? 1 : 0]; });
  const total = rows.length; const score = rows.reduce((t, x) => t + x[2], 0);
  const need = Math.min(total, Math.ceil((exam.pass * total) / exam.questions));
  return { total, score, need, pass: score >= need, rows };
}
