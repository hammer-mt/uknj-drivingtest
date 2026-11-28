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
const names = (d) => { try { return fs.readdirSync(path.join(dir(), d)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort(); } catch { return []; } };
const memo = (fn) => { let v; return () => (v ??= fn()); };

// A state is published only after its second check. PREVIEW_UNCHECKED=true shows the rest while content is being written.
export const stateSlugs = memo(() => names('states').filter((n) => process.env.PREVIEW_UNCHECKED === 'true' || load(`states/${n}.json`).verification.secondPass));
export const segmentSlugs = memo(() => names('segments'));
export const countrySlugs = memo(() => names('countries'));
const inList = (get) => { let set; return (s) => (set ??= new Set(get())).has(s); };
const isState = inList(stateSlugs); const isSegment = inList(segmentSlugs); const isCountry = inList(countrySlugs);

export const state = (s) => (isState(s) ? load(`states/${s}.json`) : null);
export const segmentContent = (s) => (isSegment(s) ? load(`segments/${s}.json`) : null);
export const country = (s) => (isCountry(s) ? load(`countries/${s}.json`) : null);
export const overlay = (s) => load(`overlays/${s}.json`, { segments: {}, traits: {} });
export const stateBank = (s) => load(`questions/states/${s}.json`, { questions: [] }).questions;
export const coreBank = (b) => load(`questions/core/${b}.json`, { questions: [] }).questions;
export const extraBank = (s, seg) => load(`questions/extra/${s}__${seg}.json`, { questions: [] }).questions;
export const states = memo(() => stateSlugs().map(state).sort((a, b) => a.name.localeCompare(b.name)));
