// Static files from dist/ plus the dynamic app. For local use, Docker and Fly.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { config, configProblems } from '../site.config.mjs';
import { buildInfo } from '../lib/buildinfo.mjs';
import { createApp, security } from './app.mjs';
import { fileStore } from './store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const COMPRESS = new Set(['.html', '.css', '.js', '.svg', '.json', '.xml', '.txt']);

function clientIp(req) {
  if (config.trustProxy === 'fly' && req.headers['fly-client-ip']) return req.headers['fly-client-ip'];
  if (config.trustProxy === 'xff' && req.headers['x-forwarded-for']) return String(req.headers['x-forwarded-for']).split(',').at(-1).trim();
  return req.socket.remoteAddress;
}

export function createServer({ store = fileStore(path.resolve(ROOT, config.dataDir)), dist = DIST } = {}) {
  const pending = new Set();
  const app = createApp({ store, waitUntil: (p) => { pending.add(p); p.finally(() => pending.delete(p)); } });
  const dynamic = /^\/(practice|results|guide|test|api|account|restore|email)(\/|$)/;
  const canonicalHost = new URL(config.siteUrl).host;
  // The address the visitor typed. Behind a reverse proxy, Host is often the proxy's own name for us, so only X-Forwarded-Host counts.
  const bare = (h) => String(h).split(',').at(-1).trim().toLowerCase().replace(/:(80|443)$/, '');
  const visitedHost = (req) => { const h = config.trustProxy === 'xff' ? req.headers['x-forwarded-host'] : req.headers.host; return h ? bare(h) : null; };

  function serveStatic(req, res, pathname) {
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { return notFound(req, res); }
    if (rel.includes('\0')) return notFound(req, res);
    let file = path.join(dist, path.normalize('/' + rel));
    if (file !== dist && !file.startsWith(dist + path.sep)) return notFound(req, res);
    let st = fs.statSync(file, { throwIfNoEntry: false });
    if (st?.isDirectory()) {
      if (!pathname.endsWith('/')) { res.writeHead(301, { Location: pathname + '/' }); return res.end(); }
      file = path.join(file, 'index.html'); st = fs.statSync(file, { throwIfNoEntry: false });
    }
    if (!st?.isFile()) return notFound(req, res);
    return send(req, res, file, 200, st);
  }
  function notFound(req, res) {
    const f = path.join(dist, '404.html');
    if (fs.existsSync(f)) return send(req, res, f, 404);
    res.writeHead(404); res.end('Not found');
  }
  function send(req, res, file, status, st = fs.statSync(file)) {
    const ext = path.extname(file);
    const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    // Scripts and styles keep one name across deploys, so they are always revalidated (the ETag makes that cheap).
    const cache = ext === '.woff2' ? 'public, max-age=31536000, immutable' : /^\.(js|css)$/.test(ext) ? 'no-cache' : ext === '.svg' ? 'public, max-age=86400' : 'public, max-age=300';
    const headers = { 'Content-Type': TYPES[ext] || 'application/octet-stream', ETag: etag, ...security(), Vary: 'Accept-Encoding', 'Cache-Control': cache };
    if (status === 200 && req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    let body = fs.readFileSync(file);
    if (COMPRESS.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && body.length > 512) { body = zlib.gzipSync(body); headers['Content-Encoding'] = 'gzip'; }
    headers['Content-Length'] = body.length;
    res.writeHead(status, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  const server = http.createServer(async (req, res) => {
    try {
      // Collapse leading slashes first: "//evil.test/x" would otherwise be read as another host.
      const url = new URL(config.siteUrl + '/' + String(req.url).replace(/^[\/\\]+/, ''));
      if (url.origin !== config.siteUrl) { res.writeHead(400); return res.end(); }
      // Forms and cookies belong to one host, so every other host is sent there before anyone starts a test.
      const host = visitedHost(req);
      if (config.isProduction && url.pathname !== '/api/health' && host && host !== bare(canonicalHost) && (req.method === 'GET' || req.method === 'HEAD')) { res.writeHead(302, { Location: config.siteUrl + url.pathname + url.search, 'Cache-Control': 'no-store' }); return res.end(); }
      if (!dynamic.test(url.pathname)) {
        if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
        return serveStatic(req, res, url.pathname);
      }
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 1_000_000) { res.writeHead(413); return res.end(); } chunks.push(c); }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !k.startsWith(':')) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
      const response = await app(request, { ip: clientIp(req) });
      const out = {};
      response.headers.forEach((v, k) => { if (k !== 'set-cookie') out[k] = v; });
      const sc = response.headers.getSetCookie();
      if (sc.length) out['set-cookie'] = sc;
      res.writeHead(response.status, out);
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      console.error(e);
      if (!res.headersSent) res.writeHead(500);
      res.end('Server error');
    }
  });
  server.pending = pending;
  return server;
}

// Static pages carry the price and the list of states they were built with. Running with other values would show one price and charge another.
export function buildProblems(dist = DIST) {
  let b; try { b = JSON.parse(fs.readFileSync(path.join(dist, 'build.json'), 'utf8')); } catch { return ['dist/build.json is missing; run npm run build']; }
  const now = buildInfo();
  return Object.keys(now).filter((k) => JSON.stringify(b[k]) !== JSON.stringify(now[k])).map((k) => `${k} was ${JSON.stringify(b[k])} when the pages were built and is ${JSON.stringify(now[k])} now; build and run with the same settings`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = [...configProblems(), ...(config.isProduction ? buildProblems() : [])];
  if (problems.length) { for (const p of problems) console.error(`config: ${p}`); process.exit(1); }
  const port = Number(process.env.PORT || 8080);
  const server = createServer();
  server.listen(port, () => console.log(`http://localhost:${port}`));
  // Let requests in progress finish, then the mail and webhook work promised to them, before exiting.
  let stopping = false;
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => { if (stopping) return; stopping = true; await shutdown(server); process.exit(0); });
}
export async function shutdown(server, ms = 8000) {
  const drained = (async () => { const closed = new Promise((r) => server.close(r)); const idle = setInterval(() => server.closeIdleConnections(), 100); await closed; clearInterval(idle); while (server.pending.size) await Promise.allSettled([...server.pending]); })();
  await Promise.race([drained, new Promise((r) => setTimeout(r, ms).unref?.())]);
}
