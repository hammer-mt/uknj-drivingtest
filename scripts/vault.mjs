// The repository is public, so paid content is committed only as an encrypted bundle.
//   node scripts/vault.mjs seal    content/ -> content.vault   (after editing content; --wip skips half-written files)
//   node scripts/vault.mjs open    content.vault -> content/   (fresh clone, CI, deploy)
//   node scripts/vault.mjs keygen  print a new key
// Key: CONTENT_KEY, 64 hex characters. AES-256-GCM over a gzipped JSON map of path -> text.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'content');
const FILE = path.join(ROOT, 'content.vault');
const MAGIC = Buffer.from('DTGV1\n');

function key() {
  const k = process.env.CONTENT_KEY || '';
  if (!/^[0-9a-f]{64}$/i.test(k)) throw new Error('CONTENT_KEY must be 64 hex characters');
  return Buffer.from(k, 'hex');
}
function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.json')) out.push(p);
  }
  return out.sort();
}

export function seal({ wip = false } = {}) {
  const map = {};
  for (const f of walk(DIR)) {
    try { map[path.relative(DIR, f).split(path.sep).join('/')] = JSON.stringify(JSON.parse(fs.readFileSync(f, 'utf8'))); }
    catch (e) { if (!wip) throw new Error(`${f}: ${e.message}`); console.warn(`skipped ${f}`); } // --wip: another process may be mid-write
  }
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  c.setAAD(MAGIC);
  const body = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(map)), { level: 9 })), c.final()]);
  fs.writeFileSync(FILE, Buffer.concat([MAGIC, iv, c.getAuthTag(), body]));
  return Object.keys(map).length;
}
export function open({ overwrite = false } = {}) {
  const b = fs.readFileSync(FILE);
  if (!b.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('not a content vault');
  let o = MAGIC.length;
  const iv = b.subarray(o, o += 12); const tag = b.subarray(o, o += 16);
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAAD(MAGIC); d.setAuthTag(tag);
  const map = JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(b.subarray(o)), d.final()])).toString('utf8'));
  let n = 0;
  for (const [rel, text] of Object.entries(map)) {
    const f = path.resolve(DIR, rel);
    if (!f.startsWith(DIR + path.sep)) throw new Error(`unsafe path ${rel}`);
    if (fs.existsSync(f) && !overwrite) continue;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(JSON.parse(text), null, 1) + '\n');
    n++;
  }
  return n;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2];
  if (cmd === 'keygen') console.log(crypto.randomBytes(32).toString('hex'));
  else if (cmd === 'seal') console.log(`sealed ${seal({ wip: process.argv.includes('--wip') })} files`);
  else if (cmd === 'open') console.log(`wrote ${open({ overwrite: process.argv.includes('--overwrite') })} files`);
  else { console.error('usage: vault.mjs seal|open|keygen'); process.exit(2); }
}
