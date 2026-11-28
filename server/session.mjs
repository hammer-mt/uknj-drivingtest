// Signed, HttpOnly cookies. Deliberately not interchangeable:
//   dta  attempts free tests this browser took. Shows their results, once there is also a reader cookie.
//   dtr  reader   proves someone typed an email (unverified). Opens results, never a guide.
//   dtb  buyer    lists purchase ids proven by Stripe or by a magic link. Opens guides and retakes.
//   dtc  checkout ties the browser that started a checkout to the one that returns from it.
import crypto from 'node:crypto';
import { config } from '../site.config.mjs';

let devSecret;
function secret() {
  if (config.sessionSecret) {
    if (config.isProduction && config.sessionSecret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
    return config.sessionSecret;
  }
  if (config.isProduction) throw new Error('SESSION_SECRET is not set');
  return (devSecret ??= crypto.randomBytes(32).toString('hex'));
}

const b64 = (b) => Buffer.from(b).toString('base64url');
const mac = (s) => crypto.createHmac('sha256', secret()).update(s).digest('base64url');

export function sign(kind, payload, ttlSeconds) {
  const body = b64(JSON.stringify({ k: kind, x: Math.floor(Date.now() / 1000) + ttlSeconds, ...payload }));
  return `${body}.${mac(body)}`;
}

export function verify(kind, token) {
  if (typeof token !== 'string' || token.length > 8192) return null;
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined) return null;
  const want = Buffer.from(mac(body)); const got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  let p;
  try { p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (p.k !== kind || typeof p.x !== 'number' || p.x < Date.now() / 1000) return null;
  return p;
}

export function parseCookies(header) {
  const out = {};
  for (const part of (header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) { const k = part.slice(0, i).trim(); if (!(k in out)) out[k] = part.slice(i + 1).trim(); }
  }
  return out;
}

export function cookie(name, value, maxAge) {
  const secure = config.siteUrl.startsWith('https:') ? '; Secure' : '';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export const DAY = 86400;
export const hashEmail = (e) => crypto.createHash('sha256').update(normalizeEmail(e)).digest('hex');
export const normalizeEmail = (e) => String(e).trim().toLowerCase();
export function validEmail(e) {
  if (typeof e !== 'string') return false;
  const s = e.trim();
  return s.length <= 254 && /^[^\s@"<>(),:;\\[\]]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(s) && !s.includes('..');
}
