// The repository is public, so paid content is committed only as an encrypted bundle.
//   node scripts/vault.mjs seal [--wip] [--allow-delete] [--over-newer]   content/ -> content.vault (after editing content)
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
// Never content: what operating systems drop (thrown away) and what editors and people keep beside it (carried over when content/ is replaced).
const OS_JUNK = /^(\.DS_Store|\._.*|Thumbs\.db|desktop\.ini)$/i;
const NOT_CONTENT = /^\.|^(Thumbs\.db|desktop\.ini)$|~$|\.(swp|swo|tmp|orig|bak)$/i;
function walk(d, out = []) {
  if (!fs.existsSync(d)) return out;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (NOT_CONTENT.test(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.json')) out.push(p); }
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
// Files in content/ that the vault did not put there (stray), and personal files that are not content at all (aside).
function others(known) {
  const stray = []; const aside = [];
  (function go(d, mine) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (p === STAMP || OS_JUNK.test(e.name) || e.isSymbolicLink()) continue; const own = mine || NOT_CONTENT.test(e.name); if (e.isDirectory()) go(p, own); else if (own) aside.push(rel(p)); else if (!known.has(rel(p))) stray.push(rel(p)); } })(DIR, false);
  return { stray, aside };
}
export function localMap() { const m = {}; for (const f of walk(DIR)) { try { m[rel(f)] = canon(fs.readFileSync(f, 'utf8')); } catch { m[rel(f)] = null; } } return m; }

export function seal({ wip = false, allowDelete = false, overNewer = false } = {}) {
  // content/ must have come from the vault it replaces, or someone else's sealed work would be undone without a word.
  if (fs.existsSync(FILE) && stamp()?.vault !== vaultHash() && !overNewer && digest(localMap()) !== digest(readVault().map)) throw new Error('content/ was not opened from this content.vault, so sealing could undo newer work in it. Run "open --force" (your edits are set aside in content.bak-<time>), make them again, then seal. --over-newer seals anyway.');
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
  fs.writeFileSync(STAMP, JSON.stringify({ by: 'seal', vault: vaultHash(), content: digest(map), files: Object.keys(map) }));
  return Object.keys(map).length;
}

// Unpacks beside content/ and swaps it in whole. Work that this vault does not hold stops it, or with force is moved aside, never deleted.
// Only content/ that is exactly as an earlier "open" left it may be replaced without asking.
export function open({ force = false } = {}) {
  const { map, hash } = readVault(); const st = stamp(); const here = fs.existsSync(DIR);
  let edited = false; let why = ''; let aside = []; let same = false;
  if (here) {
    const local = localMap(); const broken = Object.keys(local).some((k) => local[k] == null);
    const o = others(new Set([...Object.keys(map), ...Object.keys(local).filter((k) => st?.files?.includes(k))])); aside = o.aside;
    const now = broken ? null : digest(local); const clean = now && (now === digest(map) || (st?.by === 'open' && now === st.content) || !Object.keys(local).length);
    edited = o.stray.length > 0 || !clean; same = now === digest(map) && !o.stray.length;
    const other = o.stray.filter((f) => !f.endsWith('.json'));
    why = clean && other.length === o.stray.length ? `content/ holds files that do not belong there (${other.slice(0, 3).join(', ')}). Move them out, or pass --force to set them aside.`
      : st?.vault === hash ? 'content/ has changes that are not in the vault. Seal them, or pass --force to set them aside.'
        : 'content/ has changes, and content.vault has newer ones. Pass --force: yours are set aside in content.bak-<time> so that you can make them again on top.';
  }
  if (edited && !force) throw new Error(why);
  const next = `${DIR}.next`; fs.rmSync(next, { recursive: true, force: true });
  const sum = digest(map); const files = Object.keys(map);
  for (const k of files) {
    const f = path.resolve(next, k);
    if (!f.startsWith(next + path.sep)) throw new Error(`unsafe path ${k}`);
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(JSON.parse(map[k]), null, 1) + '\n'); map[k] = null;
  }
  fs.writeFileSync(path.join(next, '.vault'), JSON.stringify({ by: same && st?.by === 'seal' ? 'seal' : 'open', vault: hash, content: sum, files }));
  for (const k of aside) { const to = path.join(next, k); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(DIR, k), to); }
  // What was sealed here may not be committed anywhere, so the mark stays until another vault has been opened over it.
  if (edited || (force && here && !same && Object.keys(localMap()).length)) { const bak = `${DIR}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`; fs.renameSync(DIR, bak); console.warn(`your unsealed content/ is in ${path.basename(bak)}`); }
  else fs.rmSync(DIR, { recursive: true, force: true });
  fs.renameSync(next, DIR);
  return files.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...flags] = process.argv.slice(2); const on = (f) => flags.includes(f);
  try {
    if (cmd === 'keygen') console.log(crypto.randomBytes(32).toString('hex'));
    else if (cmd === 'seal') console.log(`sealed ${seal({ wip: on('--wip'), allowDelete: on('--allow-delete'), overNewer: on('--over-newer') })} files`);
    else if (cmd === 'open') console.log(`wrote ${open({ force: on('--force') })} files`);
    else { console.error('usage: vault.mjs seal|open|keygen'); process.exit(2); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
