// Reads content/ once per process. Files are small and few enough to parse on demand and keep.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Bundlers move this module, so look in every place the content can end up.
function findContent() {
  const here = (() => { try { return path.dirname(fileURLToPath(import.meta.url)); } catch { return process.cwd(); } })();
  const tries = [process.env.CONTENT_DIR, path.resolve(here, '../content'), path.resolve(here, 'content'), path.resolve(here, '../../content'), path.resolve(here, '../../../content'), path.resolve(process.cwd(), 'content'), process.env.LAMBDA_TASK_ROOT && path.join(process.env.LAMBDA_TASK_ROOT, 'content')];
  const found = tries.find((t) => t && fs.existsSync(path.join(t, 'states')));
  if (!found) throw new Error(`content directory not found; looked in ${tries.filter(Boolean).join(', ')}`);
  return found;
}
let root;
const dir = () => (root ??= findContent());
const cache = new Map();
function load(rel, fallback) {
  if (cache.has(rel)) return cache.get(rel);
  const f = path.join(dir(), rel);
  let v;
  try { v = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code !== 'ENOENT' || fallback === undefined) throw e; v = fallback; }
  cache.set(rel, v);
  return v;
}
const names = (d) => { try { return fs.readdirSync(path.join(dir(), d)).filter((f) => f.endsWith('.json') && !f.startsWith('.')).map((f) => f.slice(0, -5)).sort(); } catch { return []; } };
const memo = (fn) => { let v; return () => (v ??= fn()); };

// A state is published only after its second check. PREVIEW_UNCHECKED=true shows the rest while content is being written.
// PUBLISH_STATES=new-jersey,texas launches a few states at a time. Set it for the build and for the functions.
export const PUBLISH = memo(() => new Set((process.env.PUBLISH_STATES || '').split(',').map((s) => s.trim()).filter(Boolean)));
export const stateSlugs = memo(() => names('states').filter((n) => (!PUBLISH().size || PUBLISH().has(n)) && (process.env.PREVIEW_UNCHECKED === 'true' || load(`states/${n}.json`).verification.secondPass)));
export const allStateSlugs = memo(() => names('states'));
export const isChecked = (n) => Boolean(load(`states/${n}.json`).verification.secondPass);
export const segmentSlugs = memo(() => names('segments'));
export const countrySlugs = memo(() => names('countries'));
const inList = (get) => { let set; return (s) => (set ??= new Set(get())).has(s); };
const isState = inList(stateSlugs); const isSegment = inList(segmentSlugs); const isCountry = inList(countrySlugs);

// Dossiers record every official name for a thing. Sentences need one short one; the full wording stays in termsFull.
const PROPER = /^(Class|Level|Stage|GDL|DMV|MVD|BMV|DPS|[A-Z]{2,})\b/;
function short(t, { max, fallback }) {
  let x = t.replace(/\s*\([^)]*\)/g, '').split(/[;:]/).filter((y) => y.trim() && !/^two kinds/i.test(y.trim()))[0].split(/, (?:second|then|or)\b| or | and |\//)[0].trim().replace(/\s+/g, ' ');
  x = x.replace(/ (?:with|on) .*$/, '').replace(/\b(?:Knowledge|Tests?|Exams?|Examination|License|Licensing|Drivers?|Driver's|Skills|Learner's|Permit|Center|Regional|Office|Operator|Operator's|Service|Services|Restricted|Site|Station|Junior|Youth|Regular|Provisional|Intermediate|Computerized|General|Driving|Customer|Beginner's|Instruction|Operator’s)\b/g, (w) => w.toLowerCase());
  if (!PROPER.test(x)) x = x[0].toLowerCase() + x.slice(1);
  x = x.replace(/highway patrol/i, 'Highway Patrol').replace(/secretary of state/i, 'Secretary of State').replace(/service oklahoma/i, 'Service Oklahoma').replace(/^unrestricted$/, 'unrestricted license').replace(/^Level 3 GDL$/, 'full license');
  return !x || x.length > max || /["“]/.test(x) ? fallback : x;
}
const shaped = new WeakMap();
function shape(d) {
  if (!d || shaped.has(d)) return d && shaped.get(d);
  const t = d.terms;
  const out = { ...d, name: d.slug === 'district-of-columbia' ? 'Washington DC' : d.name, termsFull: t, agency: { ...d.agency, officeTerm: short(d.agency.officeTerm, { max: 34, fallback: 'office' }) }, terms: {
    ...t, permit: / or |, then|;/.test(t.permit.replace(/\([^)]*\)/g, '')) ? 'permit' : short(t.permit, { max: 30, fallback: 'permit' }), intermediate: short(t.intermediate, { max: 34, fallback: 'intermediate license' }), full: short(t.full, { max: 30, fallback: 'full license' }),
    knowledgeTest: short(t.knowledgeTest, { max: 30, fallback: 'knowledge test' }), roadTest: short(t.roadTest, { max: 34, fallback: 'road test' }) } };
  shaped.set(d, out);
  return out;
}
export const state = (s) => (isState(s) ? shape(load(`states/${s}.json`)) : null);
export const segmentContent = (s) => (isSegment(s) ? load(`segments/${s}.json`) : null);
export const country = (s) => (isCountry(s) ? load(`countries/${s}.json`) : null);
export const overlay = (s) => load(`overlays/${s}.json`, { segments: {}, traits: {} });
export const stateBank = (s) => load(`questions/states/${s}.json`, { questions: [] }).questions;
export const coreBank = (b) => load(`questions/core/${b}.json`, { questions: [] }).questions;
export const extraBank = (s, seg) => load(`questions/extra/${s}__${seg}.json`, { questions: [] }).questions;
export const states = memo(() => stateSlugs().map(state).sort((a, b) => a.name.localeCompare(b.name)));
