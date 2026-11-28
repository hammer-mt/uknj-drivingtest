// The repository is public, so paid content is committed only as an encrypted bundle.
//   node scripts/vault.mjs seal [--wip] [--allow-delete]   content/ -> content.vault (after editing content)
//   node scripts/vault.mjs open [--force]                  content.vault -> content/ (fresh clone, deploy). --force sets unsealed work
//                                                          aside in content.bak-<time> instead of stopping
//   node scripts/vault.mjs keygen                          print a new key
// Key: CONTENT_KEY, 64 hex characters. AES-256-GCM over a gzipped JSON map of path -> text.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'content');
const FILE = path.join(ROOT, 'content.vault');
const STAMP = path.join(DIR, '.vault');
const MAGIC = Buffer.from('DTGV1\n');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function key() {
  const k = process.env.CONTENT_KEY || '';
  if (!/^[0-9a-f]{64}$/i.test(k)) throw new Error('CONTENT_KEY must be 64 hex characters');
  return Buffer.from(k, 'hex');
}
function walk(d, out = []) {
  if (!fs.existsSync(d)) return out;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.json')) out.push(p); }
  return out.sort();
}
const rel = (f) => path.relative(DIR, f).split(path.sep).join('/');
const canon = (text) => JSON.stringify(JSON.parse(text));

export function readVault() {
  const b = fs.readFileSync(FILE);
  if (!b.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('not a content vault');
  let o = MAGIC.length; const iv = b.subarray(o, o += 12); const tag = b.subarray(o, o += 16);
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAAD(MAGIC); d.setAuthTag(tag);
  const hash = sha(b);
  let text = zlib.gunzipSync(Buffer.concat([d.update(b.subarray(o)), d.final()])).toString('utf8');
  const map = JSON.parse(text); text = null;
  return { map, hash };
}
// Hashed entry by entry: one big string of everything would need as much memory again.
const digest = (map) => { const h = crypto.createHash('sha256'); for (const k of Object.keys(map).sort()) { h.update(k); h.update('\0'); h.update(String(map[k])); h.update('\0'); } return h.digest('hex'); };
export const vaultHash = () => sha(fs.readFileSync(FILE));
export function stamp() { try { return JSON.parse(fs.readFileSync(STAMP, 'utf8')); } catch { return null; } }
// Anything in content/ that the vault did not put there: new files, files of other kinds, and JSON that does not parse.
function strays(known) {
  const out = []; (function go(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) go(p); else if (p !== STAMP && !known.has(rel(p))) out.push(rel(p)); } })(DIR);
  return out;
}
export function localMap() { const m = {}; for (const f of walk(DIR)) { try { m[rel(f)] = canon(fs.readFileSync(f, 'utf8')); } catch { m[rel(f)] = null; } } return m; }

export function seal({ wip = false, allowDelete = false } = {}) {
  const old = fs.existsSync(FILE) ? readVault().map : {}; const map = {};
  for (const [k, v] of Object.entries(localMap())) {
    if (v != null) map[k] = v;
    else if (!wip) throw new Error(`${k} is not valid JSON`);
    else if (old[k]) { map[k] = old[k]; console.warn(`kept the sealed version of ${k}`); } else console.warn(`skipped ${k}`); // --wip: another process may be mid-write
  }
  const gone = Object.keys(old).filter((k) => !(k in map));
  if (gone.length && !allowDelete) throw new Error(`refusing to drop ${gone.length} files that are in the vault (for example ${gone.slice(0, 3).join(', ')}). Run "open" first, or pass --allow-delete.`);
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', key(), iv); c.setAAD(MAGIC);
  const body = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(map)), { level: 9 })), c.final()]);
  const tmp = `${FILE}.tmp`; fs.writeFileSync(tmp, Buffer.concat([MAGIC, iv, c.getAuthTag(), body])); fs.renameSync(tmp, FILE);
  fs.writeFileSync(STAMP, JSON.stringify({ vault: vaultHash(), content: digest(map), files: Object.keys(map) }));
  return Object.keys(map).length;
}

// Unpacks beside content/ and swaps it in whole. Work that was never sealed stops it, or with force is moved aside, never deleted.
export function open({ force = false } = {}) {
  const { map, hash } = readVault(); const st = stamp(); const here = fs.existsSync(DIR);
  let edited = false;
  if (here) {
    const local = localMap(); const broken = Object.values(local).some((v) => v == null); const now = broken ? null : digest(local);
    edited = broken || strays(new Set([...Object.keys(map), ...Object.keys(local).filter((k) => st?.files?.includes(k))])).length > 0 || (now !== st?.content && now !== digest(map) && Object.keys(local).length > 0);
  }
  if (edited && !force) throw new Error('content/ has changes that are not in the vault. Seal them, or pass --force to set them aside.');
  const next = `${DIR}.next`; fs.rmSync(next, { recursive: true, force: true });
  const sum = digest(map); const files = Object.keys(map);
  for (const k of files) {
    const f = path.resolve(next, k);
    if (!f.startsWith(next + path.sep)) throw new Error(`unsafe path ${k}`);
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(JSON.parse(map[k]), null, 1) + '\n'); map[k] = null;
  }
  fs.writeFileSync(path.join(next, '.vault'), JSON.stringify({ vault: hash, content: sum, files }));
  if (edited) { const bak = `${DIR}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`; fs.renameSync(DIR, bak); console.warn(`your unsealed content/ is in ${path.basename(bak)}`); }
  else fs.rmSync(DIR, { recursive: true, force: true });
  fs.renameSync(next, DIR);
  return files.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...flags] = process.argv.slice(2); const on = (f) => flags.includes(f);
  try {
    if (cmd === 'keygen') console.log(crypto.randomBytes(32).toString('hex'));
    else if (cmd === 'seal') console.log(`sealed ${seal({ wip: on('--wip'), allowDelete: on('--allow-delete') })} files`);
    else if (cmd === 'open') console.log(`wrote ${open({ force: on('--force') })} files`);
    else { console.error('usage: vault.mjs seal|open|keygen'); process.exit(2); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
