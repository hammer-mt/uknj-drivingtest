// The whole dynamic site as one function: Request in, Response out.
// Netlify (netlify/functions/app.mjs) and Node (server/node.mjs) are thin wrappers around it.
import crypto from 'node:crypto';
import { config, configProblems, csp, priceLabel } from '../site.config.mjs';
import { getPage, isPrivateTopic } from '../lib/pages.mjs';
import * as content from '../lib/content.mjs';
import { buildPool, freeForm, grade, examSpec } from '../lib/mocktest.mjs';
import { renderGuidePage } from '../lib/guide.mjs';
import { computeStats } from '../lib/stats.mjs';
import { renderPracticePage, renderGatePage, renderResultsPage } from '../lib/practice.mjs';
import { optionalNote } from '../lib/landing.mjs';
import { renderTestPage, renderAccountPage, renderRestorePage, renderMessagePage, renderEmailPage } from '../lib/appviews.mjs';
import { sign, verify, parseCookies, cookie, DAY, hashEmail, normalizeEmail, validEmail } from './session.mjs';
import { stripeReady, knownKey, acceptsTestRows, createCheckout, getCheckout, expireCheckout, paymentFailed, isFullyRefunded, verifyWebhook, SESSION_ID } from './stripe.mjs';
import { emailReady, sendEmail } from './email.mjs';

const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
export const security = () => ({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': csp() });

const html = (body, status = 200, cookies = []) => { const h = new Headers({ 'Content-Type': 'text/html; charset=utf-8', ...PRIVATE, ...security() }); for (const c of cookies) h.append('Set-Cookie', c); return new Response(body, { status, headers: h }); };
const publicHtml = (body) => new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex', ...security() } });
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...PRIVATE, ...security() } });
function redirect(to, cookies = [], status = 303) {
  const h = new Headers({ Location: to, ...PRIVATE, ...security() });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, { status, headers: h });
}
const message = (title, text, status, href, cookies) => html(renderMessagePage(title, text, href), status, cookies);

// On a host that is not the site's own: reads are sent to the real address, forms are refused with a link to it. Machine endpoints work anywhere.
export function offSite(req) {
  const url = new URL(req.url); const home = new URL(config.siteUrl);
  if (url.host === home.host || /^\/api\/(stripe|health|admin)/.test(url.pathname)) return null;
  if (req.method === 'GET' || req.method === 'HEAD') return redirect(config.siteUrl + url.pathname + url.search, [], 302);
  return message('Please use the main address', `This copy of the site cannot take forms. Continue at ${home.host}.`, 421, config.siteUrl);
}

// In-memory window counter. Per instance, so it is a speed bump for abuse, not a guarantee. IPv6 is counted per /64.
const buckets = new Map();
const ipKey = (ip) => { const s = String(ip).replace(/^::ffff:/, ''); return s.includes(':') ? s.split(':').slice(0, 4).join(':') : s; };
export function allow(name, ip, limit, windowMs) {
  const key = `${name}:${ipKey(ip)}`; const now = Date.now();
  if (buckets.size > 20000) { let n = 0; for (const k of buckets.keys()) { buckets.delete(k); if (++n > 5000) break; } } // oldest first
  const b = buckets.get(key);
  if (!b || now - b.start > windowMs) { buckets.delete(key); buckets.set(key, { start: now, n: 1 }); return true; }
  return ++b.n <= limit;
}
const TEN = 10 * 60_000;

async function readBody(req, max = 20000) {
  const text = await req.text();
  if (text.length > max) return null;
  try { return (req.headers.get('content-type') || '').includes('application/json') ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text)); } catch { return null; }
}
// Cross-site form posts are refused. Browsers send Origin on every POST.
function sameOrigin(req, url) {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  const o = req.headers.get('origin');
  if (!o || o === 'null') return Boolean(site) || !o;
  return o === url.origin || o === config.siteUrl;
}

// ---- purchases ---------------------------------------------------------------------------------
// purchase/<session>            the row, written last
// buyer/<emailHash>/<session>   finds a buyer's purchases after a magic link
// revoked/<paymentIntent>/...   refund, dispute-open/<id>, dispute-closed/<id>. One key per fact, so events that arrive together
//                               cannot overwrite each other. Read on every access, never copied into the row.
// failed/<session>              a bank debit that bounced
const CLOSED_OK = new Set(['won', 'warning_closed', 'prevented']);
async function isRevoked(store, pi) {
  if (!pi) return false;
  const keys = await store.list(`revoked/${pi}/`);
  if (!keys.length) return false;
  const facts = new Map(await Promise.all(keys.map(async (k) => [k.slice(`revoked/${pi}/`.length), await store.get(k)])));
  if (facts.get('refund')?.refunded) return true;
  for (const [k, v] of facts) {
    const [kind, id] = k.split('/');
    if (kind === 'dispute-closed' && !CLOSED_OK.has(v.status)) return true;
    if (kind === 'dispute-open' && !facts.has(`dispute-closed/${id}`) && !v.status.startsWith('warning_')) return true;
  }
  return false;
}
async function live(store, row) { return Boolean(row) && (row.livemode || acceptsTestRows()) && !(await isRevoked(store, row.paymentIntent)); }

async function allPurchases(store, cookies) {
  const b = verify('b', cookies.dtb);
  if (!b) return [];
  const ids = new Set((b.p || []).slice(0, 40));
  for (const h of (b.h || []).slice(0, 4)) for (const k of await store.list(`buyer/${h}/`)) ids.add(k.split('/').pop());
  return (await Promise.all([...ids].slice(0, 300).map((id) => store.get(`purchase/${id}`)))).filter(Boolean);
}
async function ownedPurchases(store, cookies) {
  const rows = await allPurchases(store, cookies);
  const ok = await Promise.all(rows.map((r) => live(store, r)));
  return rows.filter((_, i) => ok[i]);
}
const forPage = (rows, page) => rows.filter((r) => r.state === page.state.slug && r.segment === page.segment.slug);
// Paid twice, and the second payment was refunded. The first still stands, but only its owner's inbox may say so.
async function refundedTwin(store, rows) { for (const r of rows) if (r.duplicateOf && await live(store, await store.get(`purchase/${r.duplicateOf}`))) return true; return false; }

// Returns { row, created }. Safe to call any number of times, in any order with refunds: indexes are rewritten every time.
async function recordPurchase(store, s) {
  const state = s.metadata?.state; const segment = s.metadata?.segment;
  if (!state || !segment || (s.payment_status !== 'paid' && s.payment_status !== 'no_payment_required')) return { row: null, created: false };
  const key = `purchase/${s.id}`; const email = normalizeEmail(s.customer_details?.email || s.customer_email || ''); const h = email ? hashEmail(email) : null;
  if (h) await store.set(`buyer/${h}/${s.id}`, { id: s.id });
  // The test that led here is kept with the purchase, because unbought ones are cleared in time. A convenience: it comes after the row,
  // a retry makes up for a failure, and neither stands between a payer and the guide.
  const keep = async (row) => { try { const a = row.attempts[0] ? await store.get(`attempt/${row.attempts[0]}`) : null; if (a) await store.add(`pa/${row.id}/${String(Date.parse(a.at)).padStart(13, '0')}-${a.id}`, a); } catch (e) { console.error('attempt not kept', e.message); } };
  const existing = await store.get(key);
  if (existing) { await keep(existing); return { row: existing, created: false }; }
  let duplicateOf = null;
  if (h) for (const k of await store.list(`buyer/${h}/`)) { const other = await store.get(`purchase/${k.split('/').pop()}`); if (other && other.id !== s.id && other.state === state && other.segment === segment && await live(store, other) && (!duplicateOf || !other.duplicateOf)) duplicateOf = other.id; }
  const row = { id: s.id, state, segment, email, attempts: s.metadata?.attempt ? [s.metadata.attempt] : [], amount: s.amount_total ?? null, currency: s.currency ?? null, livemode: s.livemode === true, duplicateOf, paymentIntent: typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null, createdAt: new Date().toISOString() };
  await store.set(key, row);
  await keep(row);
  return { row, created: true };
}
const claimLink = (base, h, minutes = 30) => `${base}/api/restore/claim?token=${sign('m', { h }, minutes * 60)}`;
async function sendPurchaseEmail(store, row, base) {
  const k = `mailed/purchase/${row?.id}`;
  if (!emailReady() || !row?.email || !(await store.add(k, { at: Date.now() }))) return;
  const page = getPage(row.state, row.segment);
  try { await sendEmail({ to: row.email, subject: `Your guide is ready${page ? `: ${page.guideName}` : ''}`, text: `Thanks for buying${page ? ` the ${page.guideName}` : ''}.\n\nOpen it on any device (this link works for 7 days; after that use ${base}/restore with this email address):\n${claimLink(base, hashEmail(row.email), 7 * 1440)}\n\nRefunds: reply to your receipt within 14 days.\n` }); } catch (e) { await store.del(k); throw e; }
}

// ---- cookies -----------------------------------------------------------------------------------
function buyerCookie(cookies, { ids = [], hashes = [] }) {
  const prev = verify('b', cookies.dtb) || {};
  return cookie('dtb', sign('b', { p: [...new Set([...ids, ...(prev.p || [])])].slice(0, 25), h: [...new Set([...hashes, ...(prev.h || [])])].slice(0, 4) }, 365 * DAY), 365 * DAY);
}
// a: tests taken in this browser, newest first. v: results someone's emailed link lets it look at, which never shape its guide.
const seenAttempts = (cookies) => { const t = verify('t', cookies.dta) || {}; return { a: t.a || [], v: t.v || [] }; };
function attemptCookie(cookies, { taken = [], viewed = [] }) {
  const p = seenAttempts(cookies); const a = [...new Set([...taken, ...p.a])].slice(0, 22); const v = [...new Set([...viewed, ...p.v])].filter((x) => !a.includes(x)).slice(0, 6);
  return cookie('dta', sign('t', { a, ...(v.length ? { v } : {}) }, 180 * DAY), 180 * DAY);
}
const myAttempts = (cookies) => seenAttempts(cookies).a;
const readerCookie = (cookies) => cookie('dtr', sign('r', { n: verify('r', cookies.dtr)?.n || crypto.randomUUID().slice(0, 8) }, 365 * DAY), 365 * DAY);
const pendingTests = (cookies) => verify('p', cookies.dtp)?.l || [];
const pendingCookie = (list) => (list.length ? cookie('dtp', sign('p', { l: list.slice(0, 4) }, 2 * DAY), 2 * DAY) : cookie('dtp', '', 0));
const checkoutList = (cookies) => verify('c', cookies.dtc)?.s || [];
const checkoutCookie = (list) => (list.length ? cookie('dtc', sign('c', { s: list.slice(0, 8) }, 8 * DAY), 8 * DAY) : cookie('dtc', '', 0));

// A per-address brake on mail, kept in the store so it holds across instances: one a minute, six a day. The slot is claimed before
// sending, so a burst sends one. A failed send gives it back. The day comes first in the key, so that yesterday's can be swept in one go.
const today = () => new Date().toISOString().slice(0, 10);
async function claimMail(store, kind, h) {
  const root = `mail/${today()}/${kind}/${h}/`; const keys = await store.list(root);
  const minute = Math.floor(Date.now() / 60_000); const k = `${root}${minute}`;
  if (keys.length >= 6 || keys.includes(`${root}${minute - 1}`)) return null;
  return await store.add(k, {}) ? { release: () => store.del(k) } : null;
}
// Results mail is a copy of what is on screen, so it has a daily ceiling that leaves room for purchase and restore links.
async function claimResultsQuota(store) {
  const root = `mailday/${today()}/`;
  if ((await store.list(root)).length >= config.resultsMailsPerDay) return null;
  const k = `${root}${crypto.randomUUID()}`; await store.set(k, {});
  return { release: () => store.del(k) };
}
// Attempt ids begin with the day they were made, so old ones can be cleared without opening them.
const dayNumber = () => Math.floor(Date.now() / 86_400_000);
const attemptId = () => dayNumber().toString(16).padStart(8, '0') + crypto.randomUUID().slice(8);
const KEEP_ATTEMPTS = 200; // days; longer than the cookie (180) and the emailed link (90) that can open them
// Once a day, on the first visit: what the privacy notice says is deleted, is deleted. The day is marked as done only at the end, and a
// short lease keeps two visits from doing it at once, so a run that fails or is cut off is taken up by a later visit.
async function sweep(store) {
  const day = today();
  if (await store.get(`sweep/${day}`)) return true;
  if (!(await store.add(`sweep/lease-${Math.floor(Date.now() / 300_000)}`, {}))) return false;
  const each = async (keys, fn) => { for (let i = 0; i < keys.length; i += 25) await Promise.all(keys.slice(i, i + 25).map(fn)); };
  const oldest = dayNumber() - KEEP_ATTEMPTS;
  // Of an old lead only the address and its choice are kept.
  const byPerson = new Map();
  for (const k of await store.list('lead/')) {
    const [, h, id] = k.split('/'); const ms = Number(id.slice(0, 13));
    if (id === 'private' || (ms > 0 && ms / 86_400_000 < oldest)) byPerson.set(h, [...(byPerson.get(h) || []), k]);
  }
  await each([...byPerson], async ([h, keys]) => {
    const rows = [];
    for (const k of keys) { const l = await store.get(k); if (l && (!k.endsWith('/private') || Date.parse(`${l.at}-28T00:00:00Z`) / 86_400_000 < oldest)) rows.push([k, l]); }
    if (!rows.length) return;
    const was = await store.get(`lead/${h}/old`); const all = [...rows.map((r) => r[1]), ...(was ? [was] : [])];
    await store.set(`lead/${h}/old`, { email: all[0].email, test: null, score: null, total: null, pass: null, asked: all.some((l) => l.asked), at: all.map((l) => l.at).sort()[0].slice(0, 7) });
    for (const [k] of rows) await store.del(k);
  });
  await each((await store.list('attempt/')).filter((k) => { const d = parseInt(k.slice(8, 16), 16); return Number.isFinite(d) && d < oldest; }), (k) => store.del(k));
  for (const p of ['mail/', 'mailday/']) await each((await store.list(p)).filter((k) => !k.startsWith(`${p}${day}`)), (k) => store.del(k));
  await store.set(`sweep/${day}`, {});
  await each((await store.list('sweep/')).filter((k) => k !== `sweep/${day}`), (k) => store.del(k));
  return true;
}
const stamp = () => `${String(Date.now()).padStart(13, '0')}-${crypto.randomUUID()}`;
const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };

export function createApp({ store, waitUntil = () => {}, log = console }) {
  let swept = ''; // the day this instance last saw the clean-up done
  // Saved once per id. On sensitive pages only the day is kept, so that a time cannot be matched to an email. The milliseconds then count
  // this browser's tests that day, which keeps their order in every copy.
  async function saveAttempt(page, g, cookies, id = attemptId()) {
    const now = new Date().toISOString(); let at = now;
    if (isPrivateTopic(page)) {
      const before = await Promise.all(myAttempts(cookies).map((x) => store.get(`attempt/${x}`))); const today_ = now.slice(0, 10);
      const n = Math.max(-1, ...before.filter((x) => x?.at.startsWith(`${today_}T00:00:00.`)).map((x) => Number(x.at.slice(20, 23)))) + 1;
      at = `${today_}T00:00:00.${String(Math.min(n, 999)).padStart(3, '0')}Z`;
    }
    const a = { id, state: page.state.slug, segment: page.segment.slug, at, kind: 'free', ...g };
    return { a, created: await store.add(`attempt/${id}`, a) };
  }
  // Put an attempt under the buyer's purchase so the guide is the same on every device. The key is the attempt's own, so doing it twice
  // changes nothing. The purchase already says which page this is about, so the real time is kept here.
  const attach = (buy, a, at = a.at) => store.set(`pa/${buy.id}/${String(Date.parse(at)).padStart(13, '0')}-${a.id}`, { ...a, at });
  // What this browser has taken on the pages these purchases cover and that is not with its purchase yet: [purchase, attempt].
  async function loose(rows, cookies) {
    if (!rows.length) return [];
    const list = (await Promise.all(myAttempts(cookies).map((id) => store.get(`attempt/${id}`)))).map((a) => [a && rows.find((r) => r.state === a.state && r.segment === a.segment), a]).filter(([b]) => b);
    const kept = (await Promise.all([...new Set(list.map(([b]) => b.id))].map((id) => store.list(`pa/${id}/`)))).flat();
    return list.filter(([, a]) => !kept.some((k) => k.endsWith(a.id)));
  }
  // Access never depends on this, so a failure is only logged.
  async function attachMine(rows, cookies) { try { for (const [b, a] of await loose(rows, cookies)) await attach(b, a); } catch (e) { log.error('attach failed', e.message); } }
  async function pageAttempts(page, rows, cookies) {
    const keys = (await Promise.all(rows.map((r) => store.list(`pa/${r.id}/`)))).flat().sort((a, b) => a.split('/').pop().localeCompare(b.split('/').pop())).slice(-80);
    const ids = [...new Set([...[...myAttempts(cookies)].reverse(), ...rows.flatMap((r) => r.attempts || [])])]; // oldest first, for attempts that share a date
    const read = (k) => store.get(k).catch((e) => { log.error(`unreadable ${k}`, e.message); return null; }); // one bad record must not close the guide
    const all = (await Promise.all([...ids.map((id) => read(`attempt/${id}`)), ...keys.map(read)])).filter(Boolean);
    return [...new Map(all.map((a) => [a.id, a])).values()]; // the purchase's copy, which has the real time, wins; places stay in the order taken
  }

  return async function handle(req, meta = {}) {
    const url = new URL(req.url);
    const base = meta.base || config.siteUrl;
    const ip = meta.ip || 'unknown';
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const cookies = parseCookies(req.headers.get('cookie'));
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    const marked = (entry) => {
      const page = getPage(entry.s, entry.g); const form = page && freeForm(page);
      if (!form || form.version !== entry.v) return null;
      const answers = {}; const qs = form.questions.filter((q, i) => { const c = entry.r[i]; if (/[0-3]/.test(c)) answers[q.id] = Number(c); return c !== 'x'; });
      return { id: entry.i, page, g: grade(qs, answers, form.exam) };
    };
    if (swept !== today()) { const day = today(); waitUntil(sweep(store).then((done) => { if (done) swept = day; }).catch((e) => log.error('sweep failed', e.message))); }
    const limited = (name, n) => (allow(name, ip, n, TEN) ? null : message('Too many requests', 'Please wait a few minutes and try again. Nothing you entered has been lost; use your browser’s Back button.', 429));
    try {
      // ---- free practice test: public, no answers in the page ------------------------------
      let m = path.match(/^\/practice\/([a-z-]+)\/([a-z0-9-]+)$/);
      if (m && method === 'GET') {
        const page = getPage(m[1], m[2]);
        if (!page) return message('Test not found', 'We do not have a practice test at that address.', 404);
        return publicHtml(renderPracticePage(page, { stale: url.searchParams.has('stale') }));
      }

      // ---- marking (free form post, or JSON from a buyer's retake) -------------------------
      if (path === '/api/attempt' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        const brake = limited('attempt', 60); if (brake) return brake;
        const body = await readBody(req, 60000);
        const page = body && getPage(String(body.state || ''), String(body.segment || ''));
        if (!page) return message('Test not found', 'We do not have a practice test at that address.', 404);
        const buy = forPage(await ownedPurchases(store, cookies), page)[0];

        if (body.kind === 'full') {
          if (!buy) return json({ error: 'payment_required' }, 402);
          const given = body.answers && typeof body.answers === 'object' ? body.answers : {};
          // Each answer carries the hash of the question it was given for; a question edited meanwhile is left out.
          const qs = buildPool(page).questions.filter((q) => Object.hasOwn(given, q.id) && Array.isArray(given[q.id]) && given[q.id][1] === q.h);
          if (!qs.length || qs.length > 200) return json({ error: 'bad_request' }, 400);
          const g = grade(qs, Object.fromEntries(qs.map((q) => [q.id, given[q.id][0]])), examSpec(page));
          await attach(buy, { id: attemptId(), state: page.state.slug, segment: page.segment.slug, kind: 'full', at: new Date().toISOString(), ...g });
          return json({ ok: true, score: g.score, total: g.total, pass: g.pass, sections: g.sections || null });
        }

        const form = freeForm(page); let qs = form.questions;
        const answers = {};
        for (const [k, v] of Object.entries(body)) if (k.startsWith('q:') && typeof v === 'string' && /^[0-3]$/.test(v)) answers[k.slice(2)] = Number(v);
        if (String(body.v || '') !== form.version) {
          // The test changed while it was being taken. Mark the questions that are still on it, if that is nearly all of them.
          const asked = new Set(body.ids ? String(body.ids).split(',') : Object.keys(answers)); qs = qs.filter((q) => asked.has(q.id));
          if (qs.length < form.questions.length * 0.85) return redirect(`/practice/${page.state.slug}/${page.segment.slug}/?stale=1`);
        }
        const g = grade(qs, answers, form.exam);
        const reader = verify('r', cookies.dtr); const others = pendingTests(cookies).filter((x) => !(x.s === page.state.slug && x.g === page.segment.slug));
        if ((reader && allow('reader', reader.n || 'old', 60, DAY * 1000)) || buy) {
          const { a } = await saveAttempt(page, g, cookies);
          if (buy) await attach(buy, a, new Date().toISOString());
          return redirect(`/results/${a.id}/`, [attemptCookie(cookies, { taken: [a.id] }), pendingCookie(others)]);
        }
        // Until an email is given the attempt lives only in this browser, so drive-by posts store nothing.
        const entry = { i: attemptId(), s: page.state.slug, g: page.segment.slug, v: form.version, r: form.questions.map((q) => { const row = g.rows.find((x) => x[0] === q.id); return !row ? 'x' : row[1] ?? '-'; }).join('') };
        return redirect(`/results/pending/?k=${entry.i}`, [pendingCookie([entry, ...others])]);
      }

      // ---- email gate ----------------------------------------------------------------------
      if (path === '/results/pending' && method === 'GET') {
        const k = url.searchParams.get('k'); const list = pendingTests(cookies); const mine = myAttempts(cookies);
        if (k && mine.includes(k)) return redirect(`/results/${k}/`); // already unlocked, for example after Back
        const p = [...list.filter((x) => x.i === k), ...list].map(marked).find(Boolean);
        if (p) return html(renderGatePage(p.page, { id: p.id, total: p.g.total, answered: p.g.rows.filter((r) => r[1] != null).length }, { bad: url.searchParams.get('e') === 'email' }));
        if (!list.length && mine.length) return redirect(`/results/${mine[0]}/`);
        return message('No test waiting', 'Take a practice test first, or use the link in your results email. If you just finished one, its questions were updated a moment ago and it has to be taken again.', 404);
      }
      if (path === '/api/unlock' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        const brake = limited('unlock', 30); if (brake) return brake;
        const body = await readBody(req); const k = String(body?.k || ''); const list = pendingTests(cookies);
        const all = [...list.filter((x) => x.i === k), ...list.filter((x) => x.i !== k)].map(marked).filter(Boolean);
        if (!all.length) { const mine = myAttempts(cookies); return mine.length ? redirect(`/results/${mine.includes(k) ? k : mine[0]}/`) : message('No test waiting', 'Take the test again to see a score here.', 404); }
        if (body?.website) return redirect(all[0].page.path); // honeypot
        if (!validEmail(body?.email)) return redirect(`/results/pending/?k=${all[0].id}&e=email`);
        const email = normalizeEmail(body.email); const h = hashEmail(email); const asked = body.marketing === 'on';
        // One email opens every test waiting in this browser. Each is saved once, however often the form is sent.
        const fresh = []; const owned = await ownedPurchases(store, cookies);
        for (const t of all) {
          const { a, created } = await saveAttempt(t.page, t.g, cookies, t.id);
          if (!created) continue;
          const buy = forPage(owned, t.page)[0]; if (buy) await attach(buy, a, new Date().toISOString());
          fresh.push({ ...t, a });
          // Which test goes with an email is not kept for immigration, health, disability or driving-record pages: no state, no score, no day.
          if (isPrivateTopic(t.page)) await store.set(`lead/${h}/private`, { email, test: '(private)', score: null, total: null, pass: null, asked, at: today().slice(0, 7) });
          else await store.set(`lead/${h}/${stamp()}`, { email, test: `${t.page.state.slug}/${t.page.segment.slug}`, score: t.g.score, total: t.g.total, pass: t.g.pass, asked, at: a.at, a: a.id });
        }
        if (fresh.length) waitUntil((async () => {
          const { page, g, a } = fresh[0]; const secret = isPrivateTopic(page);
          const stopped = (await store.get(`consent/${h}`))?.status === 'stopped';
          const link = (x) => `${base}/results/${x.id}/?t=${sign('a', { id: x.id }, (secret ? 7 : 90) * DAY)}`;
          const others = fresh.slice(1).filter((x) => isPrivateTopic(x.page) === secret);
          const slot = emailReady() && !stopped && await claimMail(store, 'results', h); const quota = slot && await claimResultsQuota(store);
          if (quota) {
            try {
              await sendEmail({ to: email, subject: secret ? 'Your practice test results' : `Your results: ${page.testName}`, text: `${secret ? '' : `You scored ${g.score} of ${g.total}. You needed ${g.need}${g.sections ? ' overall and a minimum in each part' : ''}.\n\n`}See every question you missed${secret ? ' (this link works for 7 days)' : ''}:\n${link(a)}\n${others.map((x) => `\n${secret ? 'Another test you took' : x.page.testName}:\n${link(x.a)}\n`).join('')}${asked ? `\nYou asked for study tips. Confirm here, or ignore this and we will not send any:\n${base}/email?t=${sign('e', { h, e: email }, 30 * DAY)}\n` : ''}\nDid not take this test? Someone typed your address by mistake. You can ignore this.\nNo more results emails or tips from us: ${base}/email?t=${sign('e', { h, e: email }, 400 * DAY)}\n` });
            } catch (e) { await slot.release(); await quota.release(); throw e; }
          }
          // With no way to confirm by email, pass the request on and say it is unconfirmed.
          if (asked && !emailReady()) await forwardLead({ email, confirmed: false });
        })().catch((e) => log.error('unlock follow-up failed', e.message)));
        return redirect(`/results/${all[0].id}/`, [readerCookie(cookies), attemptCookie(cookies, { taken: all.map((t) => t.id) }), pendingCookie([])]);
      }

      // ---- results: yours if this browser took the test, or the link was emailed to you ----
      m = path.match(/^\/results\/([0-9a-f-]{36})$/);
      if (m && method === 'GET') {
        const id = m[1]; const { a: taken, v: viewed } = seenAttempts(cookies);
        if (verify('a', url.searchParams.get('t'))?.id === id) {
          if (taken.includes(id)) return redirect(`/results/${id}/`);
          // Opened on another device, the result is taken to be the reader's own. If this browser already has a test or a guide
          // for the same page it may be a friend's link, so it is shown without touching either.
          const attempt = await store.get(`attempt/${id}`); const same = (a) => a && attempt && a.state === attempt.state && a.segment === attempt.segment;
          const clash = (await Promise.all(taken.map((x) => store.get(`attempt/${x}`)))).some(same) || (await ownedPurchases(store, cookies)).some(same);
          return redirect(`/results/${id}/`, [attemptCookie(cookies, clash ? { viewed: [id] } : { taken: [id] }), readerCookie(cookies)]);
        }
        const attempt = taken.includes(id) || viewed.includes(id) ? await store.get(`attempt/${id}`) : null;
        const page = attempt && getPage(attempt.state, attempt.segment);
        if (!page) return message('Results not found', 'These results belong to a different browser, or the link has expired. Use the link in your email, or take the test again.', 404);
        const owned = forPage(await ownedPurchases(store, cookies), page).length > 0;
        const stats = computeStats(page, [attempt]);
        if (!stats) return message('Results out of date', 'The questions have changed since you took this test. Please take it again.', 410, page.path);
        return html(renderResultsPage(page, attempt, stats, { owned, viewing: !taken.includes(id), note: optionalNote(page), freeWhy: freeForm(page).freeWhy }));
      }
      // "This was my test": a viewed result becomes one of this browser's own.
      if (path === '/api/mine' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        const brake = limited('mine', 20); if (brake) return brake;
        const id = String((await readBody(req))?.id || ''); const { a: taken, v } = seenAttempts(cookies);
        if (taken.includes(id)) return redirect(`/results/${id}/`); const attempt = v.includes(id) ? await store.get(`attempt/${id}`) : null;
        if (!attempt) return message('Results not found', 'Open the link in your results email again.', 404);
        const buy = (await ownedPurchases(store, cookies)).find((r) => r.state === attempt.state && r.segment === attempt.segment);
        if (buy) await attach(buy, attempt);
        return redirect(`/results/${id}/`, [attemptCookie(cookies, { taken: [id] })]);
      }

      // ---- marketing email: confirm or stop --------------------------------------------------
      async function forwardLead(data) {
        if (!config.leadsWebhookUrl) return;
        const res = await fetch(config.leadsWebhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, at: new Date().toISOString() }), signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw new Error(`lead webhook returned ${res.status}`);
      }
      if (path === '/email' && method === 'GET') { const t = verify('e', url.searchParams.get('t')); return html(renderEmailPage({ token: t ? url.searchParams.get('t') : null, email: t?.e, done: url.searchParams.get('done') }), t || url.searchParams.has('done') ? 200 : 400); }
      if (path === '/api/email' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        const body = await readBody(req); const t = verify('e', body?.t);
        if (!t) return redirect('/email');
        const yes = body.action === 'confirm'; const was = await store.get(`consent/${t.h}`);
        await store.set(`consent/${t.h}`, { email: t.e, status: yes ? 'confirmed' : 'stopped', at: new Date().toISOString(), sent: Boolean(yes || was?.sent) });
        // The list hears about a stop only if it was told about the address in the first place.
        if (yes || was?.sent) waitUntil(forwardLead({ email: t.e, confirmed: yes, unsubscribed: !yes }).catch((e) => log.error(e.message)));
        return redirect(`/email?done=${yes ? 'yes' : 'no'}`);
      }

      // ---- paid guide, rearranged around every attempt this buyer has made -----------------
      m = path.match(/^\/guide\/([a-z-]+)\/([a-z0-9-]+)$/);
      if (m && method === 'GET') {
        const page = getPage(m[1], m[2]);
        if (!page) return message('Guide not found', 'We do not have a guide at that address.', 404);
        const owned = forPage(await ownedPurchases(store, cookies), page);
        const rows = forPage(await allPurchases(store, cookies), page); // includes refunded duplicates, whose retakes still count
        if (!owned.length) return redirect(await refundedTwin(store, rows) ? '/restore?dup=1' : `${page.path}#guide`, [], 302);
        const attempts = await pageAttempts(page, rows, cookies);
        return html(renderGuidePage(page, { stats: computeStats(page, attempts), welcome: url.searchParams.has('welcome') }));
      }

      // ---- paid retakes from the full pool -------------------------------------------------
      m = path.match(/^(\/api)?\/test\/([a-z-]+)\/([a-z0-9-]+)$/);
      if (m && method === 'GET') {
        const page = getPage(m[2], m[3]); const isApi = Boolean(m[1]);
        if (!page) return isApi ? json({ error: 'not_found' }, 404) : message('Test not found', 'We do not have a test at that address.', 404);
        const rows = forPage(await ownedPurchases(store, cookies), page);
        if (!rows.length) return isApi ? json({ error: 'payment_required' }, 402) : redirect(`${page.path}#guide`, [], 302);
        if (!isApi) return html(renderTestPage(page));
        const stats = computeStats(page, await pageAttempts(page, rows, cookies));
        return json({ ...buildPool(page), missed: stats ? stats.missed.map((x) => x.q.id) : [], seen: stats ? stats.seen : [] });
      }

      // ---- checkout ------------------------------------------------------------------------
      if (path === '/api/checkout' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        const brake = limited('checkout', 20); if (brake) return brake;
        const body = await readBody(req);
        const page = body && getPage(String(body.state || ''), String(body.segment || ''));
        if (!page) return message('Guide not found', 'We do not have a guide at that address.', 404);
        if (forPage(await ownedPurchases(store, cookies), page).length) return redirect(`/guide/${page.state.slug}/${page.segment.slug}/`);
        if (await refundedTwin(store, forPage(await allPurchases(store, cookies), page))) return redirect('/restore?dup=1');
        if (!stripeReady()) return message('Payments are not set up yet', 'The site owner still needs to finish connecting Stripe. Nothing has been charged.', 503, page.path);
        // Going back and pressing the button again reuses the open session instead of creating a second one that could also be paid.
        const pageKey = `${page.state.slug}/${page.segment.slug}`; const open = checkoutList(cookies);
        const prior = open.find((x) => x.k === pageKey);
        if (prior) {
          const s = await getCheckout(prior.i).catch(() => null);
          if (s?.status === 'open' && s.url && (s.amount_subtotal ?? config.priceCents) === config.priceCents && (s.currency ?? config.currency) === config.currency) return redirect(s.url);
          if (s?.status === 'open') await expireCheckout(prior.i); // the price has changed since
          if (s?.status === 'complete') {
            // Finished earlier: hand over the guide, or say the bank is still working on it. After a refund or a bounced debit, start afresh.
            const row = await store.get(`purchase/${prior.i}`); const over = row ? !(await live(store, row)) : paymentFailed(s) || await store.get(`failed/${prior.i}`);
            if (!over) return redirect(`/api/checkout/complete?session_id=${prior.i}`);
          }
        }
        const attempt = myAttempts(cookies).includes(String(body.attempt || '')) ? String(body.attempt) : undefined;
        const s = await createCheckout({
          name: page.guideName, description: `Guide arranged around your results, with unlimited retakes. One payment of ${priceLabel()}.`,
          state: page.state.slug, segment: page.segment.slug, attempt,
          successUrl: `${base}/api/checkout/complete?session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: attempt ? `${base}/results/${attempt}/` : `${base}${page.path}#guide`,
        });
        return redirect(s.url, [checkoutCookie([{ i: s.id, k: pageKey }, ...open.filter((x) => x.k !== pageKey)])]);
      }

      if (path === '/api/checkout/complete' && method === 'GET') {
        const brake = limited('complete', 30); if (brake) return brake;
        const id = url.searchParams.get('session_id') || '';
        if (!stripeReady() || !SESSION_ID.test(id)) return message('Checkout not found', 'That checkout link is not valid.', 400);
        const known = await store.get(`purchase/${id}`);
        if (known && verify('b', cookies.dtb)?.p?.includes(id) && await live(store, known)) return redirect(`/guide/${known.state}/${known.segment}/`);
        const open = checkoutList(cookies);
        // Only the browser that started this checkout is let in by the return link. Anyone else gets the emailed link.
        if (!open.some((x) => x.i === id)) return redirect('/restore?paid=1');
        const s = await getCheckout(id); const page = getPage(s.metadata?.state || '', s.metadata?.segment || ''); const back = page?.path || '/';
        const { row } = await recordPurchase(store, s);
        const forget = [checkoutCookie(open.filter((x) => x.i !== id))];
        if (!row && s.status === 'expired') return message('Checkout expired', 'That checkout was not completed and nothing was charged. You can start again.', 410, back, forget);
        if (!row && s.status === 'complete' && (paymentFailed(s) || await store.get(`failed/${id}`))) return message('The payment did not go through', 'Your bank declined it, so nothing was charged. You can start again with another card or account.', 402, back, forget);
        if (!row && s.status === 'complete') return message('Payment is processing', 'Your bank has not confirmed the payment yet, which can take a few days. Please do not pay again. We will email you a link as soon as it clears.', 202, back);
        if (!row) return message('Payment not completed', 'Nothing has been charged. You can start again.', 402, back);
        if (!(await live(store, row))) return await refundedTwin(store, [row]) ? redirect('/restore?dup=1', forget) : message('This purchase was refunded', 'Access ended when the refund was made.', 410, back, forget);
        waitUntil(sendPurchaseEmail(store, row, base).catch((e) => log.error('purchase email failed', e.message)));
        // Bring along every test this browser has taken on this page.
        await attachMine([row], cookies);
        return redirect(`/guide/${row.state}/${row.segment}/?welcome=1`, [buyerCookie(cookies, { ids: [row.id] }), checkoutCookie(open.filter((x) => x.i !== id))]);
      }

      if (path === '/api/stripe/webhook' && method === 'POST') {
        const raw = await req.text();
        const ev = verifyWebhook(raw, req.headers.get('stripe-signature'));
        if (!ev) { log.error('webhook signature rejected; check STRIPE_WEBHOOK_SECRET'); return json({ error: 'bad signature' }, 400); }
        const o = ev.data?.object || {}; const pi = typeof o.payment_intent === 'string' ? o.payment_intent : o.payment_intent?.id;
        if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') { const { row } = await recordPurchase(store, o); if (row) await sendPurchaseEmail(store, row, base); }
        else if (ev.type === 'checkout.session.async_payment_failed' && SESSION_ID.test(o.id || '')) await store.set(`failed/${o.id}`, { at: new Date().toISOString() });
        else if (pi && (ev.type === 'charge.refunded' || /^(charge\.refund|refund)\./.test(ev.type))) {
          // Ask Stripe for the present state. If it cannot say, believe a full refund; anything else is left for Stripe's retry.
          const refunded = await isFullyRefunded(pi).catch((e) => { if (ev.type === 'charge.refunded' && o.refunded === true) return true; throw e; });
          await store.set(`revoked/${pi}/refund`, { refunded, at: new Date().toISOString() });
        } else if (pi && /^charge\.dispute\./.test(ev.type)) {
          const done = ev.type === 'charge.dispute.closed' || CLOSED_OK.has(o.status) || o.status === 'lost';
          await store.set(`revoked/${pi}/${done ? 'dispute-closed' : 'dispute-open'}/${o.id}`, { status: o.status || 'needs_response' }); // a late "open" event cannot reopen it
        }
        return json({ received: true });
      }

      // ---- account and restore -------------------------------------------------------------
      if (path === '/account' && method === 'GET') {
        const owned = await ownedPurchases(store, cookies);
        const rows = owned.map((p) => ({ ...p, page: getPage(p.state, p.segment) }));
        const keys = new Set();
        return html(renderAccountPage(rows.filter((p) => { const k = `${p.state}/${p.segment}`; return p.page && !keys.has(k) && keys.add(k); }), rows.filter((p) => !p.page).length, (await loose(owned, cookies).catch((e) => { log.error(e.message); return []; })).length));
      }
      // The link that opens a purchase can be forwarded, so this browser's own tests join it only when the reader says so.
      if (path === '/api/attach' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        const brake = limited('attach', 20); if (brake) return brake;
        await attachMine(await ownedPurchases(store, cookies), cookies);
        return redirect('/account');
      }
      if (path === '/restore' && method === 'GET') return html(renderRestorePage({ sent: url.searchParams.has('sent'), paid: url.searchParams.has('paid'), dup: url.searchParams.has('dup'), bad: url.searchParams.has('bad'), canEmail: emailReady() }));
      if (path === '/api/restore' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        const brake = limited('restore', 8); if (brake) return brake;
        const body = await readBody(req);
        if (!validEmail(body?.email)) return redirect('/restore?bad=1');
        const h = hashEmail(body.email);
        // Same response whether or not the address is known. The work happens afterwards.
        waitUntil((async () => {
          if (!emailReady() || !(await store.list(`buyer/${h}/`)).length) return;
          const slot = await claimMail(store, 'restore', h);
          if (!slot) return;
          try { await sendEmail({ to: normalizeEmail(body.email), subject: 'Open your guides', text: `Open your purchased guides on this device (link works for 30 minutes):\n${claimLink(base, h)}\n\nIf you did not ask for this, ignore it.\n` }); } catch (e) { await slot.release(); throw e; }
        })().catch((e) => log.error('restore failed', e.message)));
        return redirect('/restore?sent=1');
      }
      if (path === '/api/restore/claim' && method === 'GET') {
        const t = verify('m', url.searchParams.get('token'));
        if (!t || !(await store.list(`buyer/${t.h}/`)).length) return redirect('/restore?bad=1');
        return redirect('/account', [buyerCookie(cookies, { hashes: [t.h] })]);
      }

      // ---- owner tools ----------------------------------------------------------------------
      m = path.match(/^\/api\/admin\/(leads\.csv|purchases\.csv|claim|forget)$/);
      if (m && (m[1] === 'forget' ? method === 'POST' : method === 'GET')) {
        const given = Buffer.from((req.headers.get('authorization') || '').replace(/^Bearer /, '')); const want = Buffer.from(config.adminToken);
        if (want.length < 16 || given.length !== want.length || !crypto.timingSafeEqual(given, want)) return json({ error: 'unauthorized' }, 401);
        const asEmail = () => (url.searchParams.get('email') || '').trim().replace(/ /g, '+'); // a bare + in a query arrives as a space
        if (m[1] === 'claim') { const e = asEmail(); if (!validEmail(e)) return json({ error: 'email required' }, 400); const h = hashEmail(e); const n = (await store.list(`buyer/${h}/`)).length; return json({ purchases: n, link: n ? claimLink(base, h, 1440) : null }); }
        if (m[1] === 'forget') {
          // Someone asked to be deleted. A "stopped" choice stays, without the address, so that a mistyped one is not mailed again. Purchases
          // stay for the accounts; the reply says how many there are. Sensitive tests are not tied to an address, so they go with the sweep.
          const e = asEmail(); if (!validEmail(e)) return json({ error: 'email required' }, 400); const h = hashEmail(e); let n = 0; let unlinked = false;
          const c = await store.get(`consent/${h}`); let listTold = null; const leadKeys = await store.list(`lead/${h}/`); const asked = (await Promise.all(leadKeys.map((k) => store.get(k)))).some((l) => l?.asked);
          // Told to the list if it can have heard of the address: confirmed, or passed on unconfirmed because email was not set up.
          if (config.leadsWebhookUrl && (c?.sent || asked)) { try { await forwardLead({ email: normalizeEmail(e), confirmed: false, unsubscribed: true }); listTold = true; } catch (x) { log.error(x.message); return json({ error: 'the study-tips service could not be told; nothing was deleted, try again' }, 502); } }
          for (const k of leadKeys) { const l = await store.get(k); if (l?.a) { await store.del(`attempt/${l.a}`); n++; } if (k.endsWith('/private')) unlinked = true; await store.del(k); n++; }
          for (const k of (await store.list('mail/')).filter((x) => x.includes(`/${h}/`))) { await store.del(k); n++; }
          if (c) { n++; if (c.status === 'stopped') await store.set(`consent/${h}`, { status: 'stopped', at: c.at, sent: Boolean(c.sent) }); else await store.del(`consent/${h}`); }
          return json({ deleted: n, purchasesKept: (await store.list(`buyer/${h}/`)).length, ...(listTold ? { studyTipsServiceTold: true } : {}), ...(unlinked ? { note: `a sensitive test taken with this address is not tied to it and is deleted within ${KEEP_ATTEMPTS} days` } : {}) });
        }
        const load = async (prefix) => { const keys = await store.list(prefix); const out = []; for (let i = 0; i < keys.length; i += 50) out.push(...(await Promise.all(keys.slice(i, i + 50).map((k) => store.get(k)))).filter(Boolean)); return out; };
        let cols; let rows;
        if (m[1] === 'leads.csv') {
          const consent = new Map(await Promise.all((await store.list('consent/')).map(async (k) => [k.split('/')[1], (await store.get(k))?.status]))); const by = new Map();
          for (const l of await load('lead/')) { const x = by.get(l.email) || { email: l.email, firstSeen: l.at, lastSeen: l.at, asked: false, tests: [] }; x.firstSeen = l.at < x.firstSeen ? l.at : x.firstSeen; x.lastSeen = l.at > x.lastSeen ? l.at : x.lastSeen; x.asked ||= l.asked; if (l.test) x.tests.push(l.score == null ? l.test : `${l.test}:${l.score}/${l.total}`); by.set(l.email, x); }
          cols = ['email', 'marketing', 'firstSeen', 'lastSeen', 'tests']; rows = [...by.values()].map((x) => ({ ...x, marketing: consent.get(hashEmail(x.email)) || (x.asked ? 'asked, not confirmed' : 'no'), tests: x.tests.join(' ') }));
        } else {
          cols = ['id', 'email', 'state', 'segment', 'active', 'livemode', 'duplicateOf', 'amount', 'currency', 'createdAt']; rows = [];
          for (const r of await load('purchase/')) rows.push({ ...r, active: await live(store, r) });
        }
        const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n');
        return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${m[1]}"`, ...PRIVATE, ...security() } });
      }

      if (path === '/api/health') {
        const problems = configProblems();
        if (config.stripeKey && !knownKey()) problems.push('STRIPE_SECRET_KEY does not look like a Stripe key (sk_live_, rk_live_, sk_test_ or rk_test_), so checkout is closed');
        if (config.isProduction && config.stripeKey && !config.stripeWebhookSecret) problems.push('STRIPE_WEBHOOK_SECRET is missing, so checkout is closed');
        if (config.isProduction && !emailReady()) problems.push('email is not set up: buyers cannot restore on another device without your help');
        let ok = !configProblems().length;
        try { await store.get('health/ping'); const first = content.stateSlugs()[0]; if (!first || !getPage(first, 'general')) throw new Error('content missing'); } catch (e) { ok = false; problems.push(e.message); }
        return json({ ok, payments: stripeReady(), email: emailReady(), problems }, ok ? 200 : 503);
      }
      return message('Page not found', 'There is nothing at that address.', 404);
    } catch (e) {
      log.error(`${req.method} ${path}`, e);
      return message('Something went wrong', 'The problem is on our side. If you were paying, you have not lost anything: your payment is recorded with Stripe and you can restore it.', 500);
    }
  };
}
