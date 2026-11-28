// Checks and merges state overlays.
//   node scripts/overlays.mjs check <state> <part.json>   provenance, duplication and style checks on one part
//   node scripts/overlays.mjs merge <state> <part.json...> write content/overlays/<state>.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkQuestions } from './validate.mjs';
import { TOPICS } from '../schema/taxonomy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const nums = (t) => [...String(t).matchAll(/\d+(?:[.,:]\d+)*/g)].map((m) => m[0].replace(/,(?=\d{3}\b)/g, '').replace(/[.,:]$/, ''));
const norm = (n) => n.replace(/^0+(?=\d)/, '').replace(/\.0+$/, '').replace(/^\./, '0.');
const WORDS = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 12: 'twelve', 24: 'twenty-four' };

function knownNumbers(state) {
  const st = read(path.join(ROOT, `content/states/${state}.json`));
  const { sources, verification, ...facts } = st;
  const text = JSON.stringify(facts); const set = new Set(nums(text).map(norm));
  for (const [k, w] of Object.entries(WORDS)) if (new RegExp(`\\b${w}\\b`, 'i').test(text)) set.add(k);
  for (const n of [...set]) { const f = Number(n); if (f > 0 && f < 1) { set.add(norm(String(f * 100))); set.add(f.toFixed(2)); } if (Number.isInteger(f) && f > 0 && f % 12 === 0) set.add(String(f / 12)); if (Number.isInteger(f) && f <= 10) set.add(String(f * 12)); }
  for (const n of ['911', '2026', '2025', '2024', '18', '21', '9', '511']) set.add(n);
  return set;
}

export function checkPart(state, part, { requireAll } = {}) {
  const errs = []; const ok = knownNumbers(state); const sentences = new Map();
  const st = read(path.join(ROOT, `content/states/${state}.json`));
  const prov = (where, text, extra = []) => { const e = new Set(extra.flatMap(nums).map(norm)); for (const n of nums(text).map(norm)) if (!ok.has(n) && !e.has(n)) errs.push(`${where}: number "${n}" is not in the state dossier -> "${String(text).slice(0, 140)}"`); };
  const style = (where, text) => { if (/—/.test(text)) errs.push(`${where}: em dash`); if (/!/.test(text)) errs.push(`${where}: exclamation mark`); if (/\{[A-Za-z]+\}/.test(text)) errs.push(`${where}: unfilled token`); };
  const dup = (where, text) => { for (const s of String(text).split(/(?<=[.?])\s+/)) { const k = s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim(); if (k.split(' ').length < 9) continue; if (sentences.has(k) && sentences.get(k) !== where.split('.')[0]) errs.push(`${where}: sentence repeated from ${sentences.get(k)} -> "${s.slice(0, 110)}"`); else sentences.set(k, where.split('.')[0]); } };
  const qTexts = new Map();
  const doQuestions = (where, list) => {
    errs.push(...checkQuestions(list, where));
    for (const q of list) {
      prov(`${where}.${q.id} answer`, q.options[q.answer], [q.q]); prov(`${where}.${q.id} why`, q.why, [q.q, ...q.options]); style(`${where}.${q.id}`, q.q + q.why + q.options.join(' '));
      const k = q.q.toLowerCase().replace(/[^a-z0-9]+/g, ' '); if (qTexts.has(k)) errs.push(`${where}.${q.id}: same question as ${qTexts.get(k)}`); qTexts.set(k, `${where}.${q.id}`);
    }
  };
  for (const [slug, o] of Object.entries(part.segments || {})) {
    for (const k of ['verdict', 'intro']) { prov(`${slug}.${k}`, o[k]); style(`${slug}.${k}`, o[k]); dup(`${slug}.${k}`, o[k]); }
    if (!o.verdict.includes(st.name) && !o.intro.includes(st.name)) errs.push(`${slug}: neither verdict nor intro names ${st.name}`);
    for (const w of o.watch) { prov(`${slug}.watch`, `${w.title} ${w.detail}`); style(`${slug}.watch`, w.title + w.detail); dup(`${slug}.watch`, w.detail); if (!TOPICS.includes(w.topic)) errs.push(`${slug}.watch: unknown topic ${w.topic}`); }
    for (const f of o.faqs) { prov(`${slug}.faq`, f.a, [f.q]); style(`${slug}.faq`, f.q + f.a); dup(`${slug}.faq`, f.a); }
    doQuestions(slug, o.questions);
  }
  for (const [slug, o] of Object.entries(part.traits || {})) { for (const w of o.watch) { prov(`${slug}.watch`, w.detail); style(`${slug}.watch`, w.title + w.detail); dup(`${slug}.watch`, w.detail); if (!TOPICS.includes(w.topic)) errs.push(`${slug}.watch: unknown topic ${w.topic}`); } doQuestions(slug, o.questions); }
  const all = Object.values(part.segments || {}).flatMap((o) => o.questions);
  if (all.length >= 30) { const pos = [0, 0, 0, 0]; let long = 0; for (const q of all) { pos[q.answer]++; const l = q.options.map((x) => x.length); if (l[q.answer] === Math.max(...l) && l.filter((x) => x === l[q.answer]).length === 1) long++; } if (Math.max(...pos) / all.length > 0.45) errs.push(`answers bunched by position: ${pos}`); if (long / all.length > 0.5) errs.push(`correct option is the longest in ${Math.round(100 * long / all.length)}% (max 50%)`); }
  if (requireAll) for (const s of requireAll) if (!part.segments?.[s]) errs.push(`missing segment ${s}`);
  return errs;
}

export function merge(state, files) {
  const out = { state, segments: {}, traits: {} };
  for (const f of files) { const p = read(f); Object.assign(out.segments, p.segments || {}); Object.assign(out.traits, p.traits || {}); }
  const dst = path.join(ROOT, `content/overlays/${state}.json`);
  fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, JSON.stringify(out, null, 1) + '\n');
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, state, ...files] = process.argv.slice(2);
  if (cmd === 'check') { const e = files.flatMap((f) => checkPart(state, read(f))); e.slice(0, 60).forEach((x) => console.log(x)); console.log(e.length ? `${e.length} problems` : 'OK'); process.exit(e.length ? 1 : 0); }
  else if (cmd === 'merge') { const o = merge(state, files); console.log(`${Object.keys(o.segments).length} segments, ${Object.keys(o.traits).length} traits`); }
  else process.exit(2);
}
