// Static files from dist/ plus the dynamic app. For local use, Docker and Fly.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { config } from '../site.config.mjs';
import { createApp, SECURITY } from './app.mjs';
import { fileStore } from './store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const COMPRESS = new Set(['.html', '.css', '.js', '.svg', '.json', '.xml', '.txt']);

export function createServer({ store = fileStore(path.resolve(ROOT, config.dataDir)), dist = DIST } = {}) {
  const pending = new Set();
  const app = createApp({ store, waitUntil: (p) => { pending.add(p); p.finally(() => pending.delete(p)); } });
  const dynamic = /^\/(practice|results|guide|test|api|account|restore)(\/|$)/;

  function serveStatic(req, res, pathname) {
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { return notFound(req, res); }
    if (rel.includes('\0')) return notFound(req, res);
    let file = path.join(dist, path.normalize('/' + rel));
    if (file !== dist && !file.startsWith(dist + path.sep)) return notFound(req, res);
    let st = fs.statSync(file, { throwIfNoEntry: false });
    if (st?.isDirectory()) {
      if (!pathname.endsWith('/')) { res.writeHead(301, { Location: pathname.replace(/^\/+/, '/') + '/' }); return res.end(); }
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
    const headers = {
      'Content-Type': TYPES[ext] || 'application/octet-stream', ETag: etag, ...SECURITY, Vary: 'Accept-Encoding',
      'Cache-Control': ext === '.html' || ext === '.xml' || ext === '.txt' ? 'public, max-age=300' : 'public, max-age=86400',
    };
    if (status === 200 && req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    let body = fs.readFileSync(file);
    if (COMPRESS.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && body.length > 512) { body = zlib.gzipSync(body); headers['Content-Encoding'] = 'gzip'; }
    headers['Content-Length'] = body.length;
    res.writeHead(status, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, config.siteUrl);
      if (!dynamic.test(url.pathname)) {
        if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
        return serveStatic(req, res, url.pathname);
      }
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 1_000_000) { res.writeHead(413); return res.end(); } chunks.push(c); }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !k.startsWith(':')) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
      const ip = req.headers['fly-client-ip'] || req.socket.remoteAddress;
      const response = await app(request, { ip });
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8080);
  createServer().listen(port, () => console.log(`http://localhost:${port}`));
}
