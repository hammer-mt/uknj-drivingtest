// Usage: node scripts/validate.mjs all | <kind> <slug...>
// kinds: state, qstate, qcore, country, segment, overlay
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { TOPICS, TRAITS } from '../schema/taxonomy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const exists = (p) => fs.existsSync(path.join(ROOT, p));
const ajv = new Ajv({ allErrors: true, allowUnionTypes: true });
addFormats(ajv);
const schemaCache = {};
const schema = (n) => (schemaCache[n] ??= ajv.compile(read(`schema/${n}.schema.json`)));
const SIGNS = new Set(fs.readdirSync(path.join(ROOT, 'public/images/signs')));

export const DIRS = {
  state: 'content/states', qstate: 'content/questions/states', qcore: 'content/questions/core',
  qextra: 'content/questions/extra', country: 'content/countries', segment: 'content/segments', overlay: 'content/overlays',
};

function ajvErrors(v, data) {
  if (v(data)) return [];
  return v.errors.map((e) => `${e.instancePath || '/'} ${e.message}${e.params?.additionalProperty ? ` (${e.params.additionalProperty})` : ''}${e.params?.allowedValues ? ` [${e.params.allowedValues}]` : ''}`);
}

export function checkQuestions(list, label, { requireSrc } = {}) {
  const errs = []; const ids = new Set(); const texts = new Set(); const pos = [0, 0, 0, 0];
  let longest = 0;
  for (const q of list) {
    const at = `${label}:${q.id}`;
    if (ids.has(q.id)) errs.push(`${at} duplicate id`); ids.add(q.id);
    const norm = q.q.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (texts.has(norm)) errs.push(`${at} duplicate question text`); texts.add(norm);
    if (q.answer >= q.options.length) errs.push(`${at} answer index out of range`);
    const opts = q.options.map((o) => o.trim().toLowerCase());
    if (new Set(opts).size !== opts.length) errs.push(`${at} duplicate options`);
    if (q.topic && !TOPICS.includes(q.topic)) errs.push(`${at} unknown topic "${q.topic}"`);
    for (const t of q.traits || []) if (!TRAITS.includes(t)) errs.push(`${at} unknown trait "${t}"`);
    if (q.sign && !SIGNS.has(q.sign)) errs.push(`${at} unknown sign image "${q.sign}"`);
    if (/all of the above|none of the above|both a and b/i.test(q.options.join('|'))) errs.push(`${at} uses a lazy "all/none of the above" option (options get shuffled)`);
    if (/\boption [a-d]\b|\banswer [a-d]\b/i.test(q.why)) errs.push(`${at} explanation refers to an option letter (options get shuffled)`);
    if (requireSrc && !q.src) errs.push(`${at} missing src`);
    pos[q.answer]++;
    const lens = q.options.map((o) => o.length);
    if (lens[q.answer] === Math.max(...lens) && lens.filter((l) => l === lens[q.answer]).length === 1) longest++;
  }
  if (list.length >= 20) {
    for (let i = 0; i < 3; i++) if (pos[i] / list.length > 0.5) errs.push(`${label} ${Math.round(100 * pos[i] / list.length)}% of answers at index ${i}; spread them out`);
    if (longest / list.length > 0.6) errs.push(`${label} correct option is the single longest in ${Math.round(100 * longest / list.length)}% of questions (max 60%); lengthen distractors or trim answers`);
  }
  return errs;
}

function checkState(slug) {
  const d = read(`${DIRS.state}/${slug}.json`);
  const errs = ajvErrors(schema('state'), d);
  if (errs.length) return errs;
  if (d.slug !== slug) errs.push('slug mismatch');
  const keys = new Set(Object.keys(d.sources));
  (function walk(o, p) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o.src)) for (const s of o.src) if (!keys.has(s)) errs.push(`${p}.src references unknown source "${s}"`);
    for (const [k, v] of Object.entries(o)) if (k !== 'src' && k !== 'sources') walk(v, `${p}.${k}`);
  })(d, '');
  for (const q of [...d.quirks, ...d.commonFails]) for (const t of q.traits) if (!TRAITS.includes(t)) errs.push(`unknown trait "${t}"`);
  if (Object.values(d.sources).filter((s) => s.official).length < 5) errs.push('needs at least 5 official sources');
  if (d.knowledgeTest.passCorrect > d.knowledgeTest.questions) errs.push('passCorrect > questions');
  const dec = d.decisions;
  if (!dec) errs.push('needs a decisions block (docs/authoring/decisions.md)');
  else {
    for (const r of d.foreign.reciprocity) if (!dec.rows[r.iso2] && !dec.rows['*']) errs.push(`decisions.rows has nothing for ${r.iso2}`);
    for (const k of Object.keys(dec.rows)) if (k !== '*' && !d.foreign.reciprocity.some((r) => r.iso2 === k)) errs.push(`decisions.rows has ${k}, which is not in foreign.reciprocity`);
    for (const [k, r] of Object.entries(dec.rows)) if (r.status !== 'firm' && !r.who) errs.push(`decisions.rows.${k} needs "who"`);
    if ((d.knowledgeTest.timeLimitMinutes == null) !== (dec.minutes === 'none')) errs.push('decisions.minutes does not match timeLimitMinutes');
    if (d.foreign.knowledgeTest === 'required' && dec.others.knowledge === 'waived') errs.push('decisions.others.knowledge contradicts foreign.knowledgeTest');
  }
  return errs;
}

function checkQ(kind, slug) {
  const d = read(`${DIRS[kind]}/${slug}.json`);
  const errs = ajvErrors(schema('questions'), d);
  if (errs.length) return errs;
  errs.push(...checkQuestions(d.questions, slug, { requireSrc: kind === 'qstate' }));
  if (kind === 'qstate') {
    const st = exists(`${DIRS.state}/${slug}.json`) ? read(`${DIRS.state}/${slug}.json`) : null;
    if (st) for (const q of d.questions) if (q.src && !st.sources[q.src]) errs.push(`${q.id} src "${q.src}" not in state sources`);
  }
  return errs;
}

function checkGeneric(kind, slug) {
  const d = read(`${DIRS[kind]}/${slug}.json`);
  const errs = ajvErrors(schema(kind), d);
  if (errs.length) return errs;
  if (Array.isArray(d.questions)) errs.push(...checkQuestions(d.questions, slug));
  for (const t of Array.isArray(d.traits) ? d.traits : Object.keys(d.traits || {})) if (!TRAITS.includes(t)) errs.push(`unknown trait "${t}"`);
  if (kind === 'overlay') {
    for (const [k, v] of Object.entries(d.segments)) errs.push(...checkQuestions(v.questions, `${slug}/${k}`));
    for (const [k, v] of Object.entries(d.traits || {})) errs.push(...checkQuestions(v.questions, `${slug}/${k}`));
  }
  return errs;
}

export function run(kind, slug) {
  try {
    if (kind === 'state') return checkState(slug);
    if (kind === 'qstate' || kind === 'qcore' || kind === 'qextra') return checkQ(kind, slug);
    return checkGeneric(kind, slug);
  } catch (e) { return [`${e.name}: ${e.message}`]; }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [kind, ...slugs] = process.argv.slice(2);
  let bad = 0, n = 0;
  const jobs = kind === 'all'
    ? Object.entries(DIRS).flatMap(([k, dir]) => fs.existsSync(path.join(ROOT, dir)) ? fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.json')).map((f) => [k, f.slice(0, -5)]) : [])
    : slugs.map((s) => [kind, s]);
  for (const [k, s] of jobs) {
    const errs = run(k, s); n++;
    if (errs.length) { bad++; console.log(`FAIL ${k} ${s}`); errs.slice(0, 40).forEach((e) => console.log('   ' + e)); if (errs.length > 40) console.log(`   ...and ${errs.length - 40} more`); }
    else if (kind !== 'all') console.log(`OK ${k} ${s}`);
  }
  console.log(`${n - bad}/${n} valid`);
  if (!n) console.log('Nothing was checked. Unpack the content first: CONTENT_KEY=... node scripts/vault.mjs open');
  process.exit(bad || !n ? 1 : 0);
}
