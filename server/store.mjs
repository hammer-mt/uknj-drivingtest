// Tiny key/value store with three backends: memory (tests), files (Docker/Fly/local), Netlify Blobs.
// add() writes only if the key is new and says whether it did, so two requests at once cannot both win.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export function memoryStore() {
  const m = new Map();
  return {
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : null; },
    async set(k, v) { m.set(k, structuredClone(v)); },
    async add(k, v) { if (m.has(k)) return false; m.set(k, structuredClone(v)); return true; },
    async del(k) { m.delete(k); },
    async list(prefix) { return [...m.keys()].filter((k) => k.startsWith(prefix)).sort(); },
  };
}

// Keys look like "purchase/cs_123". Each segment is sanitised so a key can never leave the data directory.
const safe = (k) => k.split('/').map((s) => encodeURIComponent(s).replace(/\./g, '%2E')).join('/');
const unsafe = (k) => k.split('/').map((s) => decodeURIComponent(s)).join('/');

export function fileStore(dir) {
  const root = path.resolve(dir);
  const file = (k) => path.join(root, safe(k) + '.json');
  async function draft(f, v, tries = 8) {
    const tmp = `${f}.${crypto.randomUUID()}.tmp`;
    // del() may be removing the emptied folder at this moment, so making it and writing into it are retried together.
    try { await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(tmp, JSON.stringify(v)); return tmp; }
    catch (e) { if (tries > 1 && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return draft(f, v, tries - 1); throw e; }
  }
  return {
    async get(k) {
      try { return JSON.parse(await fs.readFile(file(k), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    },
    async set(k, v) {
      const f = file(k); const tmp = await draft(f, v);
      await fs.rename(tmp, f);
    },
    async add(k, v) {
      // Written whole under a private name, then linked into place: the link fails if someone else got there first.
      const f = file(k); const tmp = await draft(f, v);
      try { await fs.link(tmp, f); return true; }
      catch (e) {
        if (e.code === 'EEXIST') return false;
        if (!['EPERM', 'ENOTSUP', 'ENOSYS', 'EOPNOTSUPP'].includes(e.code)) throw e; // a disk without hard links
        try { await fs.writeFile(f, JSON.stringify(v), { flag: 'wx' }); return true; } catch (x) { if (x.code === 'EEXIST') return false; throw x; }
      } finally { await fs.rm(tmp, { force: true }); }
    },
    async del(k) {
      const f = file(k); await fs.rm(f, { force: true });
      // Folder names can hold a scrambled address, so empty ones go too.
      for (let d = path.dirname(f); d !== root && d.startsWith(root); d = path.dirname(d)) { try { await fs.rmdir(d); } catch { break; } }
    },
    async list(prefix) {
      const out = [];
      async function walk(d, rel) {
        let entries;
        try { entries = await fs.readdir(d, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
        for (const e of entries) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) await walk(path.join(d, e.name), r);
          else if (e.name.endsWith('.json')) out.push(unsafe(r.slice(0, -5)));
        }
      }
      const slash = prefix.lastIndexOf('/');
      const base = slash >= 0 ? safe(prefix.slice(0, slash)) : '';
      await walk(path.join(root, base), base);
      return out.filter((k) => k.startsWith(prefix)).sort();
    },
  };
}

// Call once per request: the client copies a short-lived token when it is created. Previews get their own store so that
// test purchases and test leads never reach production.
export async function netlifyStore(deployContext = 'production') {
  const { getStore } = await import('@netlify/blobs');
  const name = deployContext === 'production' ? 'driving-test-guides' : `driving-test-guides-${deployContext.replace(/[^a-z0-9-]/gi, '-')}`.slice(0, 60);
  // Strong consistency: a buyer lands on the guide milliseconds after the purchase is written.
  const s = getStore({ name, consistency: 'strong' });
  return {
    get: (k) => s.get(k, { type: 'json' }),
    set: (k, v) => s.setJSON(k, v),
    add: async (k, v) => (await s.setJSON(k, v, { onlyIfNew: true })).modified,
    del: (k) => s.delete(k),
    async list(prefix) { const { blobs } = await s.list({ prefix }); return blobs.map((b) => b.key).sort(); },
  };
}
