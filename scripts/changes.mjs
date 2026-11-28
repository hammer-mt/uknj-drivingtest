// Rule changes by date: first those that have come into force since a state was last checked, then every announced one, soonest first.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(process.env.CONTENT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../content'), 'states');
if (!fs.existsSync(DIR)) { console.error('Unpack the content first: CONTENT_KEY=... node scripts/vault.mjs open'); process.exit(1); }
const now = process.env.TODAY || new Date().toISOString().slice(0, 10); const due = []; const ahead = []; const undated = [];
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json') && !x.startsWith('.'))) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); const checked = d.verification.secondPass || d.verification.researched;
  for (const c of d.changes) {
    const row = [c.date, d.name, c.what]; const first = `${c.date}-01-01`.slice(0, 10); // a month or a year counts from its first day
    if (!/^\d{4}/.test(c.date)) undated.push(row); else if (first > now) ahead.push(row); else if (first > checked) due.push(row);
  }
}
const show = (title, rows) => { if (!rows.length) return; console.log(`\n${title}`); for (const [date, state, what] of rows.sort()) console.log(`  ${date}  ${state}: ${what}`); };
show('In force now, and the state has not been checked since:', due); show('Announced:', ahead); show('Announced without a date:', undated);
console.log(`\n${due.length} to re-check, ${ahead.length} ahead in ${new Set(ahead.map((x) => x[1])).size} states, ${undated.length} without a date`);
