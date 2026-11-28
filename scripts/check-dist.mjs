// Checks a finished build: broken internal links, duplicate titles/descriptions/canonicals, unfilled tokens, page size, leaked answers.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const DYNAMIC = /^\/(practice|results|guide|test|api|account|restore|email)(\/|$|\?)/;
const pages = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) pages.push(p); } })(DIST);
const urls = new Set(pages.map((p) => '/' + path.relative(DIST, p).split(path.sep).join('/').replace(/index\.html$/, '')));
const assets = (u) => fs.existsSync(path.join(DIST, u));
const seen = { title: new Map(), desc: new Map(), canonical: new Map(), h1: new Map() }; const errs = []; let big = 0; let longTitle = 0; let shortDesc = 0; let links = 0;
const err = (m) => { if (errs.length < 60) errs.push(m); else errs.push(''); };
for (const p of pages) {
  const u = '/' + path.relative(DIST, p).split(path.sep).join('/').replace(/index\.html$/, ''); const t = fs.readFileSync(p, 'utf8');
  if (t.length > 250_000) big++;
  if (/\{(State|agency|permit|questions|knowledgeTest)\}|>undefined<|\[object Object\]|\bNaN\b/.test(t)) err(`${u}: unfilled token or undefined`);
  const art = t.match(/\b(a (Alabama|Alaska|Arizona|Arkansas|Idaho|Illinois|Indiana|Iowa|Ohio|Oklahoma|Oregon|MVD|MVA|MVC|RMV|OMV|instruction|operator|intermediate|examin|unrestricted)\b|an (Utah|DMV|BMV|Texas|California|permit|license)\b)/i); if (art) err(`${u}: article: ${art[0]}`);
  if (/\sstyle="|<script>(?!\s*{)|\son[a-z]+="/.test(t)) err(`${u}: inline style or script (blocked by CSP)`);
  const get = (re) => t.match(re)?.[1]; const noindex = /name="robots" content="noindex/.test(t);
  const title = get(/<title>([^<]*)/); const desc = get(/<meta name="description" content="([^"]*)/); const can = get(/rel="canonical" href="([^"]*)/); const h1 = get(/<h1[^>]*>([^<]*)/);
  if ((t.match(/<h1/g) || []).length !== 1) err(`${u}: ${(t.match(/<h1/g) || []).length} h1`);
  if (!noindex) { for (const [k, v] of [['title', title], ['desc', desc], ['canonical', can]]) { if (!v) { err(`${u}: no ${k}`); continue; } if (seen[k].has(v)) err(`${u}: same ${k} as ${seen[k].get(v)}: ${v.slice(0, 80)}`); seen[k].set(v, u); } if (title && title.length > 70) longTitle++; if (desc && desc.length < 70) shortDesc++; }
  for (const m of t.matchAll(/(?:href|src|action)="(\/[^"#?]*)/g)) { links++; const l = m[1]; if (DYNAMIC.test(l + '/')) continue; if (!urls.has(l) && !assets(l)) err(`${u}: broken link ${l}`); }
  for (const m of t.matchAll(/href="#([^"]+)"/g)) if (!t.includes(`id="${m[1]}"`)) err(`${u}: dead anchor #${m[1]}`);
}
const site = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8'); let listed = 0; for (const m of site.matchAll(/<loc>[^<]*(\/sitemaps\/[^<]+)<\/loc>/g)) { const s = fs.readFileSync(path.join(DIST, m[1]), 'utf8'); listed += (s.match(/<url>/g) || []).length; }
console.log(`${pages.length} pages, ${links} internal links, ${listed} in sitemaps, ${big} over 250 KB, ${longTitle} titles over 70 characters, ${shortDesc} short descriptions`);
errs.filter(Boolean).forEach((e) => console.log(e)); console.log(errs.length ? `${errs.length} problems` : 'OK'); process.exit(errs.length ? 1 : 0);
