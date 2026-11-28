// Signed, HttpOnly cookies. Deliberately not interchangeable:
//   dtp  pending  marked-but-unseen free tests. Nothing is stored on the server until an email is given.
//   dta  attempts results this browser has unlocked (a), and results it may only look at (v).
//   dtr  reader   "an email was given once". Carries no identity.
//   dtb  buyer    purchase ids proven by the return from Stripe, and email hashes proven by a magic link.
//   dtc  checkout sessions this browser started, so that only it is let in by the return link.
import crypto from 'node:crypto';
import { config } from '../site.config.mjs';

let devSecret;
function secret() {
  if (config.isProduction && config.sessionSecret.length < 32) throw new Error('SESSION_SECRET must be set to at least 32 random characters');
  return config.sessionSecret || (devSecret ??= crypto.randomBytes(32).toString('hex'));
}
const b64 = (b) => Buffer.from(b).toString('base64url');
const mac = (s) => crypto.createHmac('sha256', secret()).update(s).digest('base64url');

export function sign(kind, payload, ttlSeconds) {
  const body = b64(JSON.stringify({ ...payload, k: kind, x: Math.floor(Date.now() / 1000) + ttlSeconds }));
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
  if (value.length > 3900) throw new Error(`cookie ${name} is too large`);
  const secure = config.siteUrl.startsWith('https:') ? '; Secure' : '';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export const DAY = 86400;
export const normalizeEmail = (e) => String(e).trim().toLowerCase();
export const hashEmail = (e) => crypto.createHash('sha256').update(normalizeEmail(e)).digest('hex');
export function validEmail(e) {
  if (typeof e !== 'string') return false;
  const s = e.trim();
  return s.length <= 254 && /^[^\s@"<>(),:;\\[\]]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(s) && !s.includes('..');
}
