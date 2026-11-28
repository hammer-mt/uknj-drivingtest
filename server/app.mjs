// The whole dynamic site as one function: Request in, Response out.
// Netlify (netlify/functions/app.mjs) and Node (server/node.mjs) are thin wrappers around it.
import crypto from 'node:crypto';
import { config, priceLabel } from '../site.config.mjs';
import { getPage } from '../lib/pages.mjs';
import { buildPool, freeForm, grade, examSpec } from '../lib/mocktest.mjs';
import { renderGuidePage } from '../lib/guide.mjs';
import { computeStats } from '../lib/stats.mjs';
import { renderPracticePage, renderGatePage, renderResultsPage } from '../lib/practice.mjs';
import { optionalNote } from '../lib/landing.mjs';
import { renderTestPage, renderAccountPage, renderRestorePage, renderMessagePage } from '../lib/appviews.mjs';
import { sign, verify, parseCookies, cookie, DAY, hashEmail, normalizeEmail, validEmail } from './session.mjs';
import { stripeReady, createCheckout, getCheckout, verifyWebhook } from './stripe.mjs';
import { emailReady, sendEmail } from './email.mjs';

const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
export const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self' https://checkout.stripe.com; frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
};

const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', ...PRIVATE, ...SECURITY, ...extra } });
const publicHtml = (body) => new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex', ...SECURITY } });
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...PRIVATE, ...SECURITY } });
function redirect(to, cookies = [], status = 303) {
  const h = new Headers({ Location: to, ...PRIVATE, ...SECURITY });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, { status, headers: h });
}

// In-memory token bucket. Per instance, so it is a speed bump for abuse, not a guarantee.
const buckets = new Map();
export function allow(key, limit, windowMs) {
  const now = Date.now();
  if (buckets.size > 20000) buckets.clear();
  const b = buckets.get(key);
  if (!b || now - b.start > windowMs) { buckets.set(key, { start: now, n: 1 }); return true; }
  return ++b.n <= limit;
}

async function readBody(req, max = 20000) {
  const text = await req.text();
  if (text.length > max) return null;
  const type = req.headers.get('content-type') || '';
  try { return type.includes('application/json') ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text)); } catch { return null; }
}

// Cross-site form posts are refused. Browsers send Origin on every POST; same-origin ones match.
function sameOrigin(req, url) {
  const o = req.headers.get('origin');
  if (!o || o === 'null') return req.headers.get('sec-fetch-site') ? req.headers.get('sec-fetch-site') === 'same-origin' : !o;
  return o === url.origin || o === new URL(config.siteUrl).origin;
}

const purchaseKey = (state, segment) => `${state}/${segment}`;

async function ownedPurchases(store, cookies) {
  const b = verify('b', cookies.dtb);
  if (!b || !Array.isArray(b.p)) return [];
  const rows = await Promise.all(b.p.slice(0, 200).map((id) => store.get(`purchase/${id}`)));
  return rows.filter((r) => r && r.status === 'paid');
}

async function recordPurchase(store, s) {
  const state = s.metadata?.state; const segment = s.metadata?.segment;
  if (!state || !segment) return null;
  if (s.payment_status !== 'paid' && s.payment_status !== 'no_payment_required') return null;
  const key = `purchase/${s.id}`;
  const existing = await store.get(key);
  if (existing) return existing; // idempotent, and never resurrects a refunded purchase
  const email = normalizeEmail(s.customer_details?.email || s.customer_email || '');
  const row = {
    id: s.id, state, segment, email, status: 'paid', attempt: s.metadata?.attempt || null, amount: s.amount_total ?? null, currency: s.currency ?? null,
    paymentIntent: typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null,
    createdAt: new Date().toISOString(),
  };
  // A refund or dispute can be delivered before the completion event.
  if (row.paymentIntent && await store.get(`revoked/${row.paymentIntent}`)) row.status = 'revoked';
  await store.set(key, row);
  if (row.paymentIntent) await store.set(`pi/${row.paymentIntent}`, { id: s.id });
  if (email) await store.set(`buyer/${hashEmail(email)}/${s.id}`, { id: s.id });
  return row;
}

async function revokeByPaymentIntent(store, pi, reason) {
  if (!pi) return;
  await store.set(`revoked/${pi}`, { reason, at: new Date().toISOString() });
  const link = await store.get(`pi/${pi}`);
  if (!link) return;
  const row = await store.get(`purchase/${link.id}`);
  if (row && row.status === 'paid') await store.set(`purchase/${link.id}`, { ...row, status: 'revoked', revokedReason: reason });
}

async function restorePurchase(store, pi) {
  if (!pi) return;
  await store.set(`revoked/${pi}`, null);
  const link = await store.get(`pi/${pi}`);
  const row = link && await store.get(`purchase/${link.id}`);
  if (row && row.status === 'revoked') await store.set(`purchase/${link.id}`, { ...row, status: 'paid', revokedReason: null });
}

function buyerCookie(cookies, ids) {
  const prev = verify('b', cookies.dtb);
  const p = [...new Set([...ids, ...(prev?.p || [])])].slice(0, 60);
  return cookie('dtb', sign('b', { p }, 365 * DAY), 365 * DAY);
}

// Attempts this browser has taken. Not a credential for anything except seeing its own results.
function attemptCookie(cookies, ids) {
  const a = [...new Set([...ids, ...(verify('t', cookies.dta)?.a || [])])].slice(0, 25);
  return cookie('dta', sign('t', { a }, 180 * DAY), 180 * DAY);
}

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheets execute cells that start like formulas
  return `"${s.replace(/"/g, '""')}"`;
};

export function createApp({ store, waitUntil = () => {}, log = console }) {
  return async function handle(req, meta = {}) {
    const url = new URL(req.url);
    const ip = meta.ip || 'unknown';
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const cookies = parseCookies(req.headers.get('cookie'));
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    try {
      // ---- free practice test: public, no answers in the page ------------------------------
      let m = path.match(/^\/practice\/([a-z-]+)\/([a-z0-9-]+)$/);
      if (m && method === 'GET') {
        const page = getPage(m[1], m[2]);
        if (!page) return html(renderMessagePage('Test not found', 'We do not have a practice test at that address.'), 404);
        return publicHtml(renderPracticePage(page, { stale: url.searchParams.has('stale') }));
      }

      // ---- marking (free form post, or JSON from a buyer's retake) -------------------------
      if (path === '/api/attempt' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        if (!allow(`attempt:${ip}`, 40, 10 * 60_000)) return html(renderMessagePage('Too many requests', 'Please wait a few minutes and try again.'), 429);
        const body = await readBody(req, 60000);
        const page = body && getPage(String(body.state || ''), String(body.segment || ''));
        if (!page) return html(renderMessagePage('Test not found', 'We do not have a practice test at that address.'), 404);
        const key = { state: page.state.slug, segment: page.segment.slug };
        const id = crypto.randomUUID();
        if (body.kind === 'full') {
          const buy = (await ownedPurchases(store, cookies)).find((p) => p.state === key.state && p.segment === key.segment);
          if (!buy) return json({ error: 'payment_required' }, 402);
          const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
          const qs = buildPool(page).questions.filter((q) => Object.hasOwn(answers, q.id));
          if (!qs.length || qs.length > 200) return json({ error: 'bad_request' }, 400);
          const g = grade(qs, answers, examSpec(page));
          await store.set(`pa/${buy.id}/${id}`, { id, ...key, kind: 'full', at: new Date().toISOString(), ...g });
          return json({ ok: true, score: g.score, total: g.total });
        }
        const form = freeForm(page);
        if (String(body.v || '') !== form.version) return redirect(`/practice/${key.state}/${key.segment}/?stale=1`);
        const answers = {};
        for (const q of form.questions) { const a = body[`q:${q.id}`]; if (typeof a === 'string' && /^[0-3]$/.test(a)) answers[q.id] = Number(a); }
        const g = grade(form.questions, answers, form.exam);
        await store.set(`attempt/${id}`, { id, ...key, kind: 'free', at: new Date().toISOString(), ...g });
        return redirect(`/results/${id}/`, [attemptCookie(cookies, [id])]);
      }

      // ---- results: yours if this browser took the test, or the link was emailed to you ----
      m = path.match(/^\/results\/([0-9a-f-]{36})$/);
      if (m && method === 'GET') {
        const id = m[1]; const token = verify('a', url.searchParams.get('t'));
        const mine = verify('t', cookies.dta)?.a?.includes(id);
        if (token && token.id === id) return redirect(`/results/${id}/`, [attemptCookie(cookies, [id]), cookie('dtr', sign('r', { e: token.e }, 365 * DAY), 365 * DAY)]);
        const attempt = mine ? await store.get(`attempt/${id}`) : null;
        const page = attempt && getPage(attempt.state, attempt.segment);
        if (!page) return html(renderMessagePage('Results not found', 'These results belong to a different browser, or the link has expired. Use the link in your email, or take the test again.'), 404);
        const reader = verify('r', cookies.dtr);
        if (!reader) return html(renderGatePage(page, attempt, { bad: url.searchParams.get('e') === 'email' }));
        const owned = (await ownedPurchases(store, cookies)).some((p) => p.state === attempt.state && p.segment === attempt.segment);
        return html(renderResultsPage(page, attempt, computeStats(page, [attempt]), { owned, note: optionalNote(page) }));
      }

      // ---- email gate on results -----------------------------------------------------------
      if (path === '/api/unlock' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        if (!allow(`unlock:${ip}`, 30, 10 * 60_000)) return html(renderMessagePage('Too many requests', 'Please wait a few minutes and try again.'), 429);
        const body = await readBody(req);
        const id = String(body?.attempt || '');
        const attempt = /^[0-9a-f-]{36}$/.test(id) && verify('t', cookies.dta)?.a?.includes(id) ? await store.get(`attempt/${id}`) : null;
        const page = attempt && getPage(attempt.state, attempt.segment);
        if (!page) return html(renderMessagePage('Results not found', 'These results belong to a different browser. Take the test again to see a score here.'), 404);
        if (body.website) return redirect(page.path); // honeypot
        if (!validEmail(body.email)) return redirect(`/results/${id}/?e=email`);
        const email = normalizeEmail(body.email); const h = hashEmail(email); const now = new Date().toISOString();
        const prev = await store.get(`lead/${h}`);
        const marketing = body.marketing === 'on' || prev?.marketing === true;
        const took = { test: purchaseKey(page.state.slug, page.segment.slug), score: attempt.score, total: attempt.total, pass: attempt.pass, at: attempt.at };
        await store.set(`lead/${h}`, { email, marketing, marketingAt: marketing ? prev?.marketingAt || now : null, firstSeen: prev?.firstSeen || now, lastSeen: now, tests: [...(prev?.tests || []), took].slice(-50) });
        waitUntil((async () => {
          if (config.leadsWebhookUrl) {
            const weak = computeStats(page, [attempt])?.weak.slice(0, 3).map((w) => w.name) || [];
            await fetch(config.leadsWebhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, marketing, ...took, weak, isNew: !prev }), signal: AbortSignal.timeout(8000) }).catch((e) => log.error('lead webhook failed', e.message));
          }
          if (emailReady()) {
            const link = `${config.siteUrl}/results/${id}/?t=${sign('a', { id, e: email }, 90 * DAY)}`;
            await sendEmail({ to: email, subject: `Your results: ${page.testName}`, text: `You scored ${attempt.score} of ${attempt.total}. You needed ${attempt.need}.\n\nSee every question you missed:\n${link}\n` }).catch((e) => log.error(e.message));
          }
        })());
        return redirect(`/results/${id}/`, [cookie('dtr', sign('r', { e: email }, 365 * DAY), 365 * DAY)]);
      }

      // ---- paid guide, rearranged around every attempt this buyer has made -----------------
      m = path.match(/^\/guide\/([a-z-]+)\/([a-z0-9-]+)$/);
      if (m && method === 'GET') {
        const page = getPage(m[1], m[2]);
        if (!page) return html(renderMessagePage('Guide not found', 'We do not have a guide at that address.'), 404);
        const buys = (await ownedPurchases(store, cookies)).filter((p) => p.state === m[1] && p.segment === m[2]);
        if (!buys.length) return redirect(`${page.path}#guide`, [], 302);
        const free = [...new Set([...(verify('t', cookies.dta)?.a || []), ...buys.map((b) => b.attempt).filter(Boolean)])];
        const paidKeys = (await Promise.all(buys.map((b) => store.list(`pa/${b.id}/`)))).flat().slice(-60);
        const attempts = await Promise.all([...free.map((id) => store.get(`attempt/${id}`)), ...paidKeys.map((k) => store.get(k))]);
        return html(renderGuidePage(page, { stats: computeStats(page, attempts.filter(Boolean)), welcome: url.searchParams.has('welcome') }));
      }

      // ---- paid retakes from the full pool -------------------------------------------------
      m = path.match(/^(\/api)?\/test\/([a-z-]+)\/([a-z0-9-]+)$/);
      if (m && method === 'GET') {
        const page = getPage(m[2], m[3]); const isApi = Boolean(m[1]);
        if (!page) return isApi ? json({ error: 'not_found' }, 404) : html(renderMessagePage('Test not found', 'We do not have a test at that address.'), 404);
        const ok = (await ownedPurchases(store, cookies)).some((p) => p.state === m[2] && p.segment === m[3]);
        if (!ok) return isApi ? json({ error: 'payment_required' }, 402) : redirect(`${page.path}#guide`, [], 302);
        return isApi ? json(buildPool(page)) : html(renderTestPage(page));
      }

      // ---- checkout ------------------------------------------------------------------------
      if (path === '/api/checkout' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        if (!allow(`checkout:${ip}`, 20, 10 * 60_000)) return html(renderMessagePage('Too many requests', 'Please wait a few minutes and try again.'), 429);
        const body = await readBody(req);
        const page = body && getPage(String(body.state || ''), String(body.segment || ''));
        if (!page) return html(renderMessagePage('Guide not found', 'We do not have a guide at that address.'), 404);
        const landing = page.path;
        const owned = await ownedPurchases(store, cookies);
        if (owned.some((p) => p.state === page.state.slug && p.segment === page.segment.slug)) return redirect(`/guide/${page.state.slug}/${page.segment.slug}/`);
        if (!stripeReady()) return html(renderMessagePage('Payments are not set up yet', 'The site owner still needs to connect a Stripe account. Nothing has been charged.', landing), 503);
        const reader = verify('r', cookies.dtr);
        const tried = String(body.attempt || ''); const attempt = verify('t', cookies.dta)?.a?.includes(tried) ? tried : undefined;
        const s = await createCheckout({
          name: page.guideName, description: `Guide arranged around your results, with unlimited retakes. One payment of ${priceLabel()}.`,
          state: page.state.slug, segment: page.segment.slug, attempt, email: reader?.e,
          successUrl: `${config.siteUrl}/api/checkout/complete?session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: attempt ? `${config.siteUrl}/results/${attempt}/` : `${config.siteUrl}${landing}#guide`,
        });
        return redirect(s.url, [cookie('dtc', sign('c', { s: s.id }, 7200), 7200)]);
      }

      if (path === '/api/checkout/complete' && method === 'GET') {
        const id = url.searchParams.get('session_id') || '';
        if (!stripeReady() || !/^cs_[A-Za-z0-9_]{6,200}$/.test(id)) return html(renderMessagePage('Checkout not found', 'That checkout link is not valid.'), 400);
        const s = await getCheckout(id);
        const row = await recordPurchase(store, s);
        const landing = getPage(s.metadata?.state || '', s.metadata?.segment || '')?.path || '/';
        if (!row || row.status !== 'paid') return html(renderMessagePage('Payment is still processing', 'Your bank has not confirmed the payment yet. Refresh this page in a minute. If you paid, use “Restore a purchase” with the same email.', landing), 202);
        // Only the browser that started this checkout gets access from the return link. Anyone else uses the emailed link.
        const c = verify('c', cookies.dtc);
        if (c?.s !== id) return redirect('/restore?paid=1');
        return redirect(`/guide/${row.state}/${row.segment}/?welcome=1`, [buyerCookie(cookies, [row.id]), cookie('dtc', '', 0)]);
      }

      if (path === '/api/stripe/webhook' && method === 'POST') {
        const raw = await req.text();
        const ev = verifyWebhook(raw, req.headers.get('stripe-signature'));
        if (!ev) return json({ error: 'bad signature' }, 400);
        const o = ev.data?.object || {};
        if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') await recordPurchase(store, o);
        else if (ev.type === 'charge.refunded') { if (o.refunded === true) await revokeByPaymentIntent(store, o.payment_intent, 'refunded'); }
        else if (ev.type === 'charge.dispute.created') await revokeByPaymentIntent(store, o.payment_intent, 'disputed');
        else if (ev.type === 'charge.dispute.closed' && o.status === 'won') await restorePurchase(store, o.payment_intent);
        return json({ received: true });
      }

      // ---- account and restore -------------------------------------------------------------
      if (path === '/account' && method === 'GET') {
        const owned = await ownedPurchases(store, cookies);
        return html(renderAccountPage(owned.map((p) => ({ ...p, page: getPage(p.state, p.segment) })).filter((p) => p.page)));
      }
      if (path === '/restore' && method === 'GET') return html(renderRestorePage({ sent: url.searchParams.has('sent'), paid: url.searchParams.has('paid'), bad: url.searchParams.has('bad'), canEmail: emailReady() }));
      if (path === '/api/restore' && method === 'POST') {
        if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
        const body = await readBody(req);
        if (!body || !validEmail(body.email)) return redirect('/restore?bad=1');
        if (!allow(`restore:${ip}`, 8, 10 * 60_000)) return html(renderMessagePage('Too many requests', 'Please wait a few minutes and try again.'), 429);
        const h = hashEmail(body.email);
        // Same response and same work up front whether or not the address is known. Sending happens afterwards.
        waitUntil((async () => {
          if (!emailReady()) return;
          const last = await store.get(`restore/${h}`);
          if (last && Date.now() - last.at < 60_000) return;
          const ids = await store.list(`buyer/${h}/`);
          if (!ids.length) return;
          await store.set(`restore/${h}`, { at: Date.now() });
          const token = sign('m', { h, n: crypto.randomUUID() }, 1800);
          await sendEmail({ to: normalizeEmail(body.email), subject: 'Open your guides', text: `Open your purchased guides on this device (link works for 30 minutes):\n${config.siteUrl}/api/restore/claim?token=${token}\n\nIf you did not ask for this, ignore it.\n` });
        })().catch((e) => log.error('restore failed', e.message)));
        return redirect('/restore?sent=1');
      }
      if (path === '/api/restore/claim' && method === 'GET') {
        const t = verify('m', url.searchParams.get('token'));
        if (!t) return redirect('/restore?bad=1');
        const ids = (await store.list(`buyer/${t.h}/`)).map((k) => k.split('/').pop());
        if (!ids.length) return redirect('/restore?bad=1');
        return redirect('/account', [buyerCookie(cookies, ids)]);
      }

      // ---- owner exports -------------------------------------------------------------------
      m = path.match(/^\/api\/admin\/(leads|purchases)\.csv$/);
      if (m && method === 'GET') {
        const given = Buffer.from((req.headers.get('authorization') || '').replace(/^Bearer /, ''));
        const want = Buffer.from(config.adminToken);
        if (want.length < 16 || given.length !== want.length || !crypto.timingSafeEqual(given, want)) return json({ error: 'unauthorized' }, 401);
        const keys = await store.list(m[1] === 'leads' ? 'lead/' : 'purchase/');
        const rows = [];
        for (let i = 0; i < keys.length; i += 50) rows.push(...(await Promise.all(keys.slice(i, i + 50).map((k) => store.get(k)))).filter(Boolean));
        const cols = m[1] === 'leads' ? ['email', 'marketing', 'firstSeen', 'lastSeen', 'tests'] : ['id', 'email', 'state', 'segment', 'status', 'amount', 'currency', 'createdAt'];
        const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(Array.isArray(r[c]) ? r[c].map((t) => `${t.test}:${t.score}/${t.total}`).join(' ') : r[c])).join(','))].join('\r\n');
        return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${m[1]}.csv"`, ...PRIVATE, ...SECURITY } });
      }

      if (path === '/api/health') return json({ ok: true, payments: stripeReady(), email: emailReady() });
      return html(renderMessagePage('Page not found', 'There is nothing at that address.'), 404);
    } catch (e) {
      log.error(`${req.method} ${path}`, e);
      return html(renderMessagePage('Something went wrong', 'The problem is on our side. If you were paying, you have not lost anything: your payment is recorded with Stripe and you can restore it.'), 500);
    }
  };
}
