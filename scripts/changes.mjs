// Lists the rule changes each state has announced for the future, soonest first. Usage: node scripts/changes.mjs [days ahead, default 365]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(process.env.CONTENT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../content'), 'states');
if (!fs.existsSync(DIR)) { console.error('Unpack the content first: CONTENT_KEY=... node scripts/vault.mjs open'); process.exit(1); }
const now = new Date().toISOString().slice(0, 10); const until = new Date(Date.now() + Number(process.argv[2] || 365) * 86400000).toISOString().slice(0, 10); const out = [];
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json'))) { const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); for (const c of d.changes) if (c.date > now && c.date <= until) out.push([c.date, d.name, c.what]); }
for (const [date, state, what] of out.sort()) console.log(`${date}  ${state}: ${what}`);
console.log(`${out.length} announced changes in ${new Set(out.map((x) => x[1])).size} states`);
