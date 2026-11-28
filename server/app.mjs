// The whole dynamic site as one function: Request in, Response out.
// Netlify (netlify/functions/app.mjs) and Node (server/node.mjs) are thin wrappers around it.
import crypto from 'node:crypto';
import { config, configProblems, csp, priceLabel } from '../site.config.mjs';
import { getPage, isPrivateTopic } from '../lib/pages.mjs';
import { buildPool, freeForm, grade, examSpec } from '../lib/mocktest.mjs';
import { renderGuidePage } from '../lib/guide.mjs';
import { computeStats } from '../lib/stats.mjs';
import { renderPracticePage, renderGatePage, renderResultsPage } from '../lib/practice.mjs';
import { optionalNote } from '../lib/landing.mjs';
import { renderTestPage, renderAccountPage, renderRestorePage, renderMessagePage, renderEmailPage } from '../lib/appviews.mjs';
import { sign, verify, parseCookies, cookie, DAY, hashEmail, normalizeEmail, validEmail } from './session.mjs';
import { stripeReady, isLiveKey, createCheckout, getCheckout, verifyWebhook, SESSION_ID } from './stripe.mjs';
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
const message = (title, text, status, href) => html(renderMessagePage(title, text, href), status);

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
// revoked/<paymentIntent>       { refunded, disputes: { id: status } }, read on every access, never copied into the row
const CLOSED_OK = new Set(['won', 'warning_closed', 'prevented']);
async function revocation(store, pi) { return (pi && await store.get(`revoked/${pi}`)) || { refunded: null, disputes: {} }; }
const isRevoked = (r) => Boolean(r.refunded) || Object.values(r.disputes || {}).some((s) => !CLOSED_OK.has(s) && !s.startsWith('warning_'));

async function live(store, row) { return Boolean(row) && row.livemode === isLiveKey() && !isRevoked(await revocation(store, row.paymentIntent)); }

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

// Returns { row, created }. Safe to call any number of times, in any order with refunds: indexes are rewritten every time.
async function recordPurchase(store, s) {
  const state = s.metadata?.state; const segment = s.metadata?.segment;
  if (!state || !segment || (s.payment_status !== 'paid' && s.payment_status !== 'no_payment_required')) return { row: null, created: false };
  const key = `purchase/${s.id}`; const email = normalizeEmail(s.customer_details?.email || s.customer_email || ''); const h = email ? hashEmail(email) : null;
  if (h) await store.set(`buyer/${h}/${s.id}`, { id: s.id });
  const existing = await store.get(key);
  if (existing) return { row: existing, created: false };
  let duplicateOf = null;
  if (h) for (const k of await store.list(`buyer/${h}/`)) { const other = await store.get(`purchase/${k.split('/').pop()}`); if (other && other.id !== s.id && other.state === state && other.segment === segment && await live(store, other)) duplicateOf = other.id; }
  const row = { id: s.id, state, segment, email, attempts: s.metadata?.attempt ? [s.metadata.attempt] : [], amount: s.amount_total ?? null, currency: s.currency ?? null, livemode: s.livemode === true, duplicateOf, paymentIntent: typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null, createdAt: new Date().toISOString() };
  await store.set(key, row);
  return { row, created: true };
}
const claimLink = (base, h, minutes = 30) => `${base}/api/restore/claim?token=${sign('m', { h }, minutes * 60)}`;
async function sendPurchaseEmail(store, row, base) {
  if (!emailReady() || !row?.email || await store.get(`mailed/purchase/${row.id}`)) return;
  const page = getPage(row.state, row.segment);
  await sendEmail({ to: row.email, subject: `Your guide is ready${page ? `: ${page.guideName}` : ''}`, text: `Thanks for buying${page ? ` the ${page.guideName}` : ''}.\n\nOpen it on any device (this link works for 7 days; after that use ${base}/restore with this email address):\n${claimLink(base, hashEmail(row.email), 7 * 1440)}\n\nRefunds: reply to your receipt within 14 days.\n` });
  await store.set(`mailed/purchase/${row.id}`, { at: Date.now() });
}

// ---- cookies -----------------------------------------------------------------------------------
function buyerCookie(cookies, { ids = [], hashes = [] }) {
  const prev = verify('b', cookies.dtb) || {};
  return cookie('dtb', sign('b', { p: [...new Set([...ids, ...(prev.p || [])])].slice(0, 25), h: [...new Set([...hashes, ...(prev.h || [])])].slice(0, 4) }, 365 * DAY), 365 * DAY);
}
function attemptCookie(cookies, ids) { return cookie('dta', sign('t', { a: [...new Set([...ids, ...(verify('t', cookies.dta)?.a || [])])].slice(0, 25) }, 180 * DAY), 180 * DAY); }
const myAttempts = (cookies) => verify('t', cookies.dta)?.a || [];
const readerCookie = () => cookie('dtr', sign('r', {}, 365 * DAY), 365 * DAY);
const checkoutList = (cookies) => verify('c', cookies.dtc)?.s || [];
const checkoutCookie = (list) => (list.length ? cookie('dtc', sign('c', { s: list.slice(0, 8) }, 8 * DAY), 8 * DAY) : cookie('dtc', '', 0));

// A per-address brake on mail, kept in the store so it holds across instances: one a minute, six a day.
async function mayMail(store, kind, h) {
  const k = `mailed/${kind}/${h}`; const day = new Date().toISOString().slice(0, 10); const m = await store.get(k);
  if (m && (Date.now() - m.at < 60_000 || (m.day === day && m.n >= 6))) return null;
  return () => store.set(k, { at: Date.now(), day, n: m?.day === day ? m.n + 1 : 1 });
}
const stamp = () => `${String(Date.now()).padStart(13, '0')}-${crypto.randomUUID()}`;
const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };

export function createApp({ store, waitUntil = () => {}, log = console }) {
  async function saveAttempt(page, g, extra = {}) {
    const id = crypto.randomUUID();
    const a = { id, state: page.state.slug, segment: page.segment.slug, at: new Date().toISOString(), ...extra, ...g };
    await store.set(`attempt/${id}`, a);
    return a;
  }
  // Put an attempt under the buyer's purchase so the guide is the same on every device.
  const attach = (buy, a) => store.set(`pa/${buy.id}/${stamp()}`, a);
  async function pageAttempts(page, rows, cookies) {
    const keys = (await Promise.all(rows.map((r) => store.list(`pa/${r.id}/`)))).flat().sort((a, b) => a.split('/').pop().localeCompare(b.split('/').pop())).slice(-80);
    const ids = [...new Set([...myAttempts(cookies), ...rows.flatMap((r) => r.attempts || [])])];
    const all = (await Promise.all([...ids.map((id) => store.get(`attempt/${id}`)), ...keys.map((k) => store.get(k))])).filter(Boolean);
    const seen = new Set(); return all.filter((a) => !seen.has(a.id) && seen.add(a.id));
  }

  return async function handle(req, meta = {}) {
    const url = new URL(req.url);
    const base = meta.base || config.siteUrl;
    const ip = meta.ip || 'unknown';
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const cookies = parseCookies(req.headers.get('cookie'));
    const method = req.method === 'HEAD' ? 'GET' : req.method;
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
          await attach(buy, { id: crypto.randomUUID(), state: page.state.slug, segment: page.segment.slug, kind: 'full', at: new Date().toISOString(), ...g });
          return json({ ok: true, score: g.score, total: g.total, pass: g.pass, sections: g.sections || null });
        }

        const form = freeForm(page); let qs = form.questions;
        const answers = {};
        for (const [k, v] of Object.entries(body)) if (k.startsWith('q:') && typeof v === 'string' && /^[0-3]$/.test(v)) answers[k.slice(2)] = Number(v);
        if (String(body.v || '') !== form.version) {
          // The test changed while it was being taken. Mark the questions that are still on it, if that is nearly all of them.
          const asked = new Set(String(body.ids || '').split(',')); qs = qs.filter((q) => asked.has(q.id));
          if (qs.length < form.questions.length * 0.85) return redirect(`/practice/${page.state.slug}/${page.segment.slug}/?stale=1`);
        }
        const g = grade(qs, answers, form.exam);
        if (verify('r', cookies.dtr) || buy) {
          const a = await saveAttempt(page, g, { kind: 'free' });
          if (buy) await attach(buy, a);
          return redirect(`/results/${a.id}/`, [attemptCookie(cookies, [a.id]), cookie('dtp', '', 0)]);
        }
        // Until an email is given the attempt lives only in this browser, so drive-by posts store nothing.
        return redirect('/results/pending/', [cookie('dtp', sign('p', { s: page.state.slug, g: page.segment.slug, v: form.version, r: form.questions.map((q) => { const row = g.rows.find((x) => x[0] === q.id); return !row ? 'x' : row[1] ?? '-'; }).join('') }, 2 * DAY), 2 * DAY)]);
      }

      // ---- email gate ----------------------------------------------------------------------
      const pending = () => {
        const p = verify('p', cookies.dtp); const page = p && getPage(p.s, p.g);
        if (!page) return null;
        const form = freeForm(page);
        if (form.version !== p.v) return null;
        const answers = {}; const qs = form.questions.filter((q, i) => { const c = p.r[i]; if (/[0-3]/.test(c)) answers[q.id] = Number(c); return c !== 'x'; });
        const g = grade(qs, answers, form.exam);
        return { page, g };
      };
      if (path === '/results/pending' && method === 'GET') {
        const p = pending();
        if (!p) return message('No test waiting', 'Take a practice test first, or use the link in your results email. If you just finished one, its questions were updated a moment ago and it has to be taken again.', 404);
        return html(renderGatePage(p.page, { total: p.g.total, answered: p.g.rows.filter((r) => r[1] != null).length }, { bad: url.searchParams.get('e') === 'email' }));
      }
      if (path === '/api/unlock' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        const brake = limited('unlock', 30); if (brake) return brake;
        const body = await readBody(req); const p = pending();
        if (!p) return message('No test waiting', 'Take the test again to see a score here.', 404);
        const { page, g } = p;
        if (body?.website) return redirect(page.path); // honeypot
        if (!validEmail(body?.email)) return redirect('/results/pending/?e=email');
        const email = normalizeEmail(body.email); const h = hashEmail(email); const asked = body.marketing === 'on';
        const a = await saveAttempt(page, g, { kind: 'free' });
        // Which test goes with an email is not kept for immigration, health, disability or driving-record pages.
        const test = isPrivateTopic(page) ? `${page.state.slug}/(private)` : `${page.state.slug}/${page.segment.slug}`;
        // One immutable record per unlock, so concurrent requests cannot overwrite each other.
        await store.set(`lead/${h}/${stamp()}`, { email, test, score: isPrivateTopic(page) ? null : g.score, total: isPrivateTopic(page) ? null : g.total, pass: isPrivateTopic(page) ? null : g.pass, asked, at: a.at });
        waitUntil((async () => {
          const mark = emailReady() && await mayMail(store, 'results', h);
          if (mark) {
            await sendEmail({ to: email, subject: `Your results: ${page.testName}`, text: `You scored ${g.score} of ${g.total}. You needed ${g.need}${g.sections ? ' overall and a minimum in each part' : ''}.\n\nSee every question you missed:\n${base}/results/${a.id}/?t=${sign('a', { id: a.id }, 90 * DAY)}\n${asked ? `\nYou asked for study tips. Confirm here, or ignore this and we will not send any:\n${base}/email?t=${sign('e', { h, e: email }, 30 * DAY)}\n` : ''}\nDid not take this test? Someone typed your address by mistake. You can ignore this.\nNo more email from us: ${base}/email?t=${sign('e', { h, e: email }, 400 * DAY)}\n` });
            await mark();
          }
          // With no way to confirm by email, pass the request on and say it is unconfirmed.
          if (asked && !emailReady()) await forwardLead({ email, confirmed: false });
        })().catch((e) => log.error('unlock follow-up failed', e.message)));
        return redirect(`/results/${a.id}/`, [readerCookie(), attemptCookie(cookies, [a.id]), cookie('dtp', '', 0)]);
      }

      // ---- results: yours if this browser took the test, or the link was emailed to you ----
      m = path.match(/^\/results\/([0-9a-f-]{36})$/);
      if (m && method === 'GET') {
        const id = m[1];
        if (verify('a', url.searchParams.get('t'))?.id === id) return redirect(`/results/${id}/`, [attemptCookie(cookies, [id]), readerCookie()]);
        const attempt = myAttempts(cookies).includes(id) ? await store.get(`attempt/${id}`) : null;
        const page = attempt && getPage(attempt.state, attempt.segment);
        if (!page) return message('Results not found', 'These results belong to a different browser, or the link has expired. Use the link in your email, or take the test again.', 404);
        const owned = forPage(await ownedPurchases(store, cookies), page).length > 0;
        const stats = computeStats(page, [attempt]);
        if (!stats) return message('Results out of date', 'The questions have changed since you took this test. Please take it again.', 410, page.path);
        return html(renderResultsPage(page, attempt, stats, { owned, note: optionalNote(page), freeWhy: freeForm(page).freeWhy }));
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
        const yes = body.action === 'confirm';
        await store.set(`consent/${t.h}`, { email: t.e, status: yes ? 'confirmed' : 'stopped', at: new Date().toISOString() });
        waitUntil(forwardLead({ email: t.e, confirmed: yes, unsubscribed: !yes }).catch((e) => log.error(e.message)));
        return redirect(`/email?done=${yes ? 'yes' : 'no'}`);
      }

      // ---- paid guide, rearranged around every attempt this buyer has made -----------------
      m = path.match(/^\/guide\/([a-z-]+)\/([a-z0-9-]+)$/);
      if (m && method === 'GET') {
        const page = getPage(m[1], m[2]);
        if (!page) return message('Guide not found', 'We do not have a guide at that address.', 404);
        const owned = forPage(await ownedPurchases(store, cookies), page);
        if (!owned.length) return redirect(`${page.path}#guide`, [], 302);
        const rows = forPage(await allPurchases(store, cookies), page); // includes refunded duplicates, whose retakes still count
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
        if (!stripeReady()) return message('Payments are not set up yet', 'The site owner still needs to finish connecting Stripe. Nothing has been charged.', 503, page.path);
        // Going back and pressing the button again reuses the open session instead of creating a second one that could also be paid.
        const pageKey = `${page.state.slug}/${page.segment.slug}`; const open = checkoutList(cookies);
        const prior = open.find((x) => x.k === pageKey);
        if (prior) {
          const s = await getCheckout(prior.i).catch(() => null);
          if (s?.status === 'open' && s.url) return redirect(s.url);
          if (s && (s.payment_status === 'paid' || s.status === 'complete')) return redirect(`/api/checkout/complete?session_id=${prior.i}`);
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
        if (!row) return s.status === 'expired' ? message('Checkout expired', 'That checkout was not completed and nothing was charged. You can start again.', 410, back) : s.status === 'complete' ? message('Payment is processing', 'Your bank has not confirmed the payment yet, which can take a few days. Please do not pay again. We will email you a link as soon as it clears.', 202, back) : message('Payment not completed', 'Nothing has been charged. You can start again.', 402, back);
        if (!(await live(store, row))) return message('This purchase was refunded', 'Access ended when the refund was made.', 410, back);
        waitUntil(sendPurchaseEmail(store, row, base).catch((e) => log.error('purchase email failed', e.message)));
        // Bring along every test this browser has taken on this page.
        if (page) for (const aid of myAttempts(cookies)) { const a = await store.get(`attempt/${aid}`); if (a && a.state === row.state && a.segment === row.segment) await attach(row, a); }
        return redirect(`/guide/${row.state}/${row.segment}/?welcome=1`, [buyerCookie(cookies, { ids: [row.id] }), checkoutCookie(open.filter((x) => x.i !== id))]);
      }

      if (path === '/api/stripe/webhook' && method === 'POST') {
        const raw = await req.text();
        const ev = verifyWebhook(raw, req.headers.get('stripe-signature'));
        if (!ev) { log.error('webhook signature rejected; check STRIPE_WEBHOOK_SECRET'); return json({ error: 'bad signature' }, 400); }
        const o = ev.data?.object || {}; const pi = typeof o.payment_intent === 'string' ? o.payment_intent : o.payment_intent?.id;
        const change = async (fn) => { const r = await revocation(store, pi); fn(r); await store.set(`revoked/${pi}`, r); };
        if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') { const { row } = await recordPurchase(store, o); if (row) await sendPurchaseEmail(store, row, base); }
        else if (pi && ev.type === 'charge.refunded' && o.refunded === true) await change((r) => { r.refunded = new Date().toISOString(); });
        else if (pi && (ev.type === 'refund.failed' || (/^(charge\.refund|refund)\.updated$/.test(ev.type) && o.status === 'failed'))) await change((r) => { r.refunded = null; });
        else if (pi && /^charge\.dispute\./.test(ev.type)) await change((r) => { r.disputes ??= {}; const was = r.disputes[o.id]; if (!(was && (CLOSED_OK.has(was) || was === 'lost'))) r.disputes[o.id] = o.status || 'needs_response'; }); // a closed dispute stays closed even if an older event arrives late
        return json({ received: true });
      }

      // ---- account and restore -------------------------------------------------------------
      if (path === '/account' && method === 'GET') {
        const owned = await ownedPurchases(store, cookies);
        const rows = owned.map((p) => ({ ...p, page: getPage(p.state, p.segment) }));
        const keys = new Set();
        return html(renderAccountPage(rows.filter((p) => { const k = `${p.state}/${p.segment}`; return p.page && !keys.has(k) && keys.add(k); }), rows.filter((p) => !p.page).length));
      }
      if (path === '/restore' && method === 'GET') return html(renderRestorePage({ sent: url.searchParams.has('sent'), paid: url.searchParams.has('paid'), bad: url.searchParams.has('bad'), canEmail: emailReady() }));
      if (path === '/api/restore' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        const brake = limited('restore', 8); if (brake) return brake;
        const body = await readBody(req);
        if (!validEmail(body?.email)) return redirect('/restore?bad=1');
        const h = hashEmail(body.email);
        // Same response whether or not the address is known. The work happens afterwards.
        waitUntil((async () => {
          if (!emailReady() || !(await store.list(`buyer/${h}/`)).length) return;
          const mark = await mayMail(store, 'restore', h);
          if (!mark) return;
          await sendEmail({ to: normalizeEmail(body.email), subject: 'Open your guides', text: `Open your purchased guides on this device (link works for 30 minutes):\n${claimLink(base, h)}\n\nIf you did not ask for this, ignore it.\n` });
          await mark();
        })().catch((e) => log.error('restore failed', e.message)));
        return redirect('/restore?sent=1');
      }
      if (path === '/api/restore/claim' && method === 'GET') {
        const t = verify('m', url.searchParams.get('token'));
        if (!t || !(await store.list(`buyer/${t.h}/`)).length) return redirect('/restore?bad=1');
        return redirect('/account', [buyerCookie(cookies, { hashes: [t.h] })]);
      }

      // ---- owner tools ----------------------------------------------------------------------
      m = path.match(/^\/api\/admin\/(leads\.csv|purchases\.csv|claim)$/);
      if (m && method === 'GET') {
        const given = Buffer.from((req.headers.get('authorization') || '').replace(/^Bearer /, '')); const want = Buffer.from(config.adminToken);
        if (want.length < 16 || given.length !== want.length || !crypto.timingSafeEqual(given, want)) return json({ error: 'unauthorized' }, 401);
        if (m[1] === 'claim') { const e = url.searchParams.get('email'); if (!validEmail(e)) return json({ error: 'email required' }, 400); const h = hashEmail(e); const n = (await store.list(`buyer/${h}/`)).length; return json({ purchases: n, link: n ? claimLink(base, h, 1440) : null }); }
        const load = async (prefix) => { const keys = await store.list(prefix); const out = []; for (let i = 0; i < keys.length; i += 50) out.push(...(await Promise.all(keys.slice(i, i + 50).map((k) => store.get(k)))).filter(Boolean)); return out; };
        let cols; let rows;
        if (m[1] === 'leads.csv') {
          const consent = new Map((await load('consent/')).map((c) => [c.email, c.status])); const by = new Map();
          for (const l of await load('lead/')) { const x = by.get(l.email) || { email: l.email, firstSeen: l.at, lastSeen: l.at, asked: false, tests: [] }; x.firstSeen = l.at < x.firstSeen ? l.at : x.firstSeen; x.lastSeen = l.at > x.lastSeen ? l.at : x.lastSeen; x.asked ||= l.asked; x.tests.push(l.score == null ? l.test : `${l.test}:${l.score}/${l.total}`); by.set(l.email, x); }
          cols = ['email', 'marketing', 'firstSeen', 'lastSeen', 'tests']; rows = [...by.values()].map((x) => ({ ...x, marketing: consent.get(x.email) || (x.asked ? 'asked, not confirmed' : 'no'), tests: x.tests.join(' ') }));
        } else {
          cols = ['id', 'email', 'state', 'segment', 'active', 'livemode', 'duplicateOf', 'amount', 'currency', 'createdAt']; rows = [];
          for (const r of await load('purchase/')) rows.push({ ...r, active: await live(store, r) });
        }
        const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n');
        return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${m[1]}"`, ...PRIVATE, ...security() } });
      }

      if (path === '/api/health') {
        const problems = configProblems();
        if (config.isProduction && config.stripeKey && !config.stripeWebhookSecret) problems.push('STRIPE_WEBHOOK_SECRET is missing, so checkout is closed');
        if (config.isProduction && !emailReady()) problems.push('email is not set up: buyers cannot restore on another device without your help');
        let ok = !configProblems().length;
        try { await store.get('health/ping'); if (!getPage('new-jersey', 'general') && config.isProduction) throw new Error('content missing'); } catch (e) { ok = false; problems.push(e.message); }
        return json({ ok, payments: stripeReady(), email: emailReady(), problems }, ok ? 200 : 503);
      }
      return message('Page not found', 'There is nothing at that address.', 404);
    } catch (e) {
      log.error(`${req.method} ${path}`, e);
      return message('Something went wrong', 'The problem is on our side. If you were paying, you have not lost anything: your payment is recorded with Stripe and you can restore it.', 500);
    }
  };
}
