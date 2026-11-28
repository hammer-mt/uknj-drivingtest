// How much of each landing page is shared with its closest sibling? Run after a build.
//   node scripts/similarity.mjs [state ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const text = (f) => fs.readFileSync(f, 'utf8').replace(/<script[\s\S]*?<\/script>|<header[\s\S]*?<\/header>|<footer[\s\S]*?<\/footer>|<nav[\s\S]*?<\/nav>|<aside[\s\S]*?<\/aside>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|’/g, "'").toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
const shingles = (w) => { const s = new Set(); for (let i = 0; i + 5 <= w.length; i++) s.add(w.slice(i, i + 5).join(' ')); return s; };
const overlap = (a, b) => { let n = 0; const [x, y] = a.size < b.size ? [a, b] : [b, a]; for (const k of x) if (y.has(k)) n++; return n / x.size; };
const pct = (v) => `${Math.round(v * 100)}%`;
const states = process.argv.slice(2);
const load = (s) => fs.readdirSync(path.join(DIST, s), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => { const w = text(path.join(DIST, s, e.name, 'index.html')); return { s, seg: e.name, words: w.length, set: shingles(w) }; });
for (const s of states) {
  const pages = load(s); const rows = pages.map((p) => { let best = 0; let who = ''; for (const q of pages) if (q !== p) { const o = overlap(p.set, q.set); if (o > best) { best = o; who = q.seg; } } return { ...p, best, who }; });
  for (const [label, f] of [['specialty', (r) => !/-drivers$/.test(r.seg) || /teen|hotshot|autistic|color-blind|farm-truck|deaf-cdl|rideshare/.test(r.seg)], ['country', (r) => /-drivers$/.test(r.seg) && !/teen|hotshot|autistic|color-blind|farm-truck|deaf-cdl|rideshare|shuttle/.test(r.seg)]]) {
    const r = rows.filter(f).sort((a, b) => a.best - b.best); if (!r.length) continue;
    console.log(`${s} ${label}: ${r.length} pages, median ${r[Math.floor(r.length / 2)].words} words, median closest-sibling overlap ${pct(r[Math.floor(r.length / 2)].best)}, worst ${pct(r.at(-1).best)} (${r.at(-1).seg} ~ ${r.at(-1).who})`);
  }
}
if (states.length > 1) {
  const a = load(states[0]); const b = new Map(load(states[1]).map((p) => [p.seg, p])); const o = a.filter((p) => b.has(p.seg)).map((p) => [overlap(p.set, b.get(p.seg).set), p.seg]).sort((x, y) => x[0] - y[0]);
  const isC = (x) => /-drivers$/.test(x) && !/teen|hotshot|autistic|color-blind|farm-truck|deaf-cdl|rideshare|shuttle/.test(x);
  for (const [label, f] of [['specialty', (x) => !isC(x[1])], ['country', (x) => isC(x[1])]]) { const r = o.filter(f); console.log(`${states[0]} vs ${states[1]}, same ${label} page: median overlap ${pct(r[Math.floor(r.length / 2)][0])}, worst ${pct(r.at(-1)[0])} (${r.at(-1)[1]})`); }
}
