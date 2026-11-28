import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { writeContent } from './fixtures.mjs';

// ---- fake Stripe and fake mail -------------------------------------------------------------
const sessions = new Map(); const mails = []; let lastCheckout; let n = 0;
const fake = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  res.setHeader('content-type', 'application/json');
  if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
    lastCheckout = new URLSearchParams(body); const id = `cs_test_${String(++n).padStart(8, '0')}`;
    sessions.set(id, { id, payment_status: 'unpaid', payment_intent: `pi_${n}`, amount_total: 1499, currency: 'usd', customer_details: { email: 'Buyer@Example.com' }, metadata: { state: lastCheckout.get('metadata[state]'), segment: lastCheckout.get('metadata[segment]'), attempt: lastCheckout.get('metadata[attempt]') || undefined } });
    return res.end(JSON.stringify({ id, url: `https://checkout.stripe.com/pay/${id}` }));
  }
  const m = req.url.match(/^\/v1\/checkout\/sessions\/(.+)$/);
  if (m && sessions.has(m[1])) return res.end(JSON.stringify(sessions.get(m[1])));
  if (req.url === '/emails') { mails.push(JSON.parse(body)); return res.end('{}'); }
  res.statusCode = 404; res.end('{}');
});
await new Promise((r) => fake.listen(0, r));
const base = `http://127.0.0.1:${fake.address().port}`;
Object.assign(process.env, { CONTENT_DIR: writeContent(), SITE_URL: 'https://site.test', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_API_BASE: base, STRIPE_WEBHOOK_SECRET: 'whsec_x', RESEND_API_KEY: 're_x', RESEND_API_BASE: base, EMAIL_FROM: 'a@b.co', ADMIN_TOKEN: 'admin-token-123456', SESSION_SECRET: 'x'.repeat(40) });
const { createApp } = await import('../server/app.mjs');
const { memoryStore, fileStore } = await import('../server/store.mjs');
const { getPage, allPages } = await import('../lib/pages.mjs');
const { freeForm, buildPool, examSpec } = await import('../lib/mocktest.mjs');
const { renderLanding } = await import('../lib/landing.mjs');
const { sign, verify, validEmail } = await import('../server/session.mjs');
const { verifyWebhook } = await import('../server/stripe.mjs');
after(() => fake.close());

const store = memoryStore(); const pending = [];
const app = createApp({ store, waitUntil: (p) => pending.push(p), log: { error() {} } });
const settle = async () => { while (pending.length) await pending.shift(); };
class Browser {
  jar = {}; ip = `10.0.0.${Math.floor(Math.random() * 1e6)}`;
  async go(path, { method = 'GET', form, json, headers = {}, raw } = {}) {
    const h = new Headers({ cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(method === 'POST' ? { origin: 'https://site.test' } : {}), ...headers });
    let body = raw; if (form) { body = new URLSearchParams(form).toString(); h.set('content-type', 'application/x-www-form-urlencoded'); } if (json) { body = JSON.stringify(json); h.set('content-type', 'application/json'); }
    const res = await app(new Request(`https://site.test${path}`, { method, headers: h, body }), { ip: this.ip });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); if (/Max-Age=0/.test(c)) delete this.jar[kv.slice(0, i)]; else this.jar[kv.slice(0, i)] = kv.slice(i + 1); assert.match(c, /HttpOnly/); assert.match(c, /Secure/); }
    res.body_ = await res.text(); res.loc = res.headers.get('location'); return res;
  }
  post(path, form, o) { return this.go(path, { method: 'POST', form, ...o }); }
}
const S = 'testland'; const G = 'adult-first-license';
const answersFor = (page, right) => Object.fromEntries(freeForm(page).questions.map((q, i) => [`q:${q.id}`, String(i < right ? q.answer : (q.answer + 1) % 4)]));
async function takeTest(b, { seg = G, right = 5 } = {}) { const page = getPage(S, seg); const r = await b.post('/api/attempt', { state: S, segment: seg, v: freeForm(page).version, ...answersFor(page, right) }); assert.equal(r.status, 303); return r.loc.match(/results\/([0-9a-f-]+)/)[1]; }
async function buy(b, { seg = G, attempt } = {}) { const r = await b.post('/api/checkout', { state: S, segment: seg, ...(attempt ? { attempt } : {}) }); const id = r.loc.split('/').pop(); sessions.get(id).payment_status = 'paid'; return { id, r, done: await b.go(`/api/checkout/complete?session_id=${id}`) }; }
const signed = (ev, t = Math.floor(Date.now() / 1000)) => { const raw = JSON.stringify(ev); return { raw, headers: { 'stripe-signature': `t=${t},v1=${crypto.createHmac('sha256', 'whsec_x').update(`${t}.${raw}`).digest('hex')}` } }; };
const hook = (ev) => { const s = signed(ev); return new Browser().go('/api/stripe/webhook', { method: 'POST', raw: s.raw, headers: { ...s.headers, origin: '' } }); };

test('free test page never contains the answers', async () => {
  const r = await new Browser().go(`/practice/${S}/${G}/`);
  assert.equal(r.status, 200); assert.match(r.headers.get('cache-control'), /public/);
  for (const q of freeForm(getPage(S, G)).questions) { assert.ok(r.body_.includes(q.q)); assert.ok(!r.body_.includes(q.why)); }
  assert.ok(!/answer["']?\s*[:=]\s*\d/.test(r.body_)); assert.equal(r.headers.getSetCookie().length, 0);
});
test('results stay hidden until an email is given', async () => {
  const b = new Browser(); const id = await takeTest(b, { right: 5 });
  let r = await b.go(`/results/${id}/`);
  assert.match(r.body_, /Your test is marked/); assert.ok(!r.body_.includes('5 / 10')); assert.ok(!r.body_.includes(' right</p>'));
  r = await b.post('/api/unlock', { attempt: id, email: 'not-an-email' }); assert.match(r.loc, /e=email/);
  r = await b.go(r.loc); assert.match(r.body_, /err on/);
  r = await b.post('/api/unlock', { attempt: id, email: 'Me@Example.com', marketing: 'on' }); assert.equal(r.loc, `/results/${id}/`);
  r = await b.go(r.loc); assert.match(r.body_, /5 \/ 10/); assert.match(r.body_, /missed the pass mark by 3 questions/); assert.match(r.body_, /Get the guide/);
  await settle(); const lead = (await Promise.all((await store.list('lead/')).map((k) => store.get(k)))).find((l) => l.email === 'me@example.com');
  assert.equal(lead.marketing, true); assert.deepEqual([lead.tests[0].score, lead.tests[0].total], [5, 10]);
  assert.ok(mails.some((m) => m.to[0] === 'me@example.com' && /You scored 5 of 10/.test(m.text)));
});
test('only three explanations are free', async () => {
  const b = new Browser(); const id = await takeTest(b, { right: 2 }); await b.post('/api/unlock', { attempt: id, email: 'c@d.co' });
  const r = await b.go(`/results/${id}/`); assert.equal((r.body_.match(/class="why"/g) || []).length, 3); assert.match(r.body_, /other 5 are in your guide/);
});
test('marketing is off unless ticked', async () => { const b = new Browser(); const id = await takeTest(b); await b.post('/api/unlock', { attempt: id, email: 'quiet@x.co' }); const l = (await Promise.all((await store.list('lead/')).map((k) => store.get(k)))).find((x) => x.email === 'quiet@x.co'); assert.equal(l.marketing, false); });
test('someone else cannot see or unlock an attempt', async () => {
  const a = new Browser(); const id = await takeTest(a); const b = new Browser();
  assert.equal((await b.go(`/results/${id}/`)).status, 404); assert.equal((await b.post('/api/unlock', { attempt: id, email: 'x@y.co' })).status, 404);
});
test('the emailed link opens results on another device', async () => {
  const a = new Browser(); const id = await takeTest(a); await a.post('/api/unlock', { attempt: id, email: 'link@x.co' }); await settle();
  const url = mails.filter((m) => m.to[0] === 'link@x.co').at(-1).text.match(/https:\/\/site\.test(\S+)/)[1]; const b = new Browser(); const r = await b.go(url);
  assert.equal(r.loc, `/results/${id}/`); assert.match((await b.go(r.loc)).body_, /5 \/ 10/);
});
test('an email never opens a guide; unpaid visitors are sent to the offer', async () => {
  const b = new Browser(); const id = await takeTest(b); await b.post('/api/unlock', { attempt: id, email: 'x@y.co' });
  for (const p of [`/guide/${S}/${G}/`, `/test/${S}/${G}/`]) { const r = await b.go(p); assert.equal(r.status, 302); assert.equal(r.loc, `/${S}/${G}/#guide`); }
  assert.equal((await b.go(`/api/test/${S}/${G}`)).status, 402);
  assert.equal((await b.go('/api/attempt', { method: 'POST', json: { kind: 'full', state: S, segment: G, answers: {} } })).status, 402);
});
test('buying opens a guide that starts with what was missed, and a retake rearranges it', async () => {
  const b = new Browser(); const id = await takeTest(b, { right: 4 }); await b.post('/api/unlock', { attempt: id, email: 'x@y.co' });
  const { r, done } = await buy(b, { attempt: id });
  assert.match(r.loc, /^https:\/\/checkout\.stripe\.com/); assert.equal(lastCheckout.get('metadata[attempt]'), id); assert.equal(lastCheckout.get('customer_email'), 'x@y.co'); assert.equal(lastCheckout.get('line_items[0][price_data][unit_amount]'), '1499');
  assert.equal(done.loc, `/guide/${S}/${G}/?welcome=1`);
  let g = await b.go(done.loc); assert.equal(g.status, 200); assert.match(g.body_, /Where you stand/); assert.match(g.body_, /4 of 10/); assert.match(g.headers.get('cache-control'), /no-store/);
  const page = getPage(S, G); const missed = freeForm(page).questions.slice(4); for (const q of missed) assert.ok(g.body_.includes(q.why));
  assert.ok(g.body_.indexOf('id="you"') < g.body_.indexOf('id="answer"')); assert.match(g.body_, /matches your results/);
  const pool = JSON.parse((await b.go(`/api/test/${S}/${G}`)).body_); assert.ok(pool.questions.length > freeForm(page).questions.length);
  const answers = Object.fromEntries(pool.questions.slice(0, 60).map((q) => [q.id, q.answer])); for (const q of missed) answers[q.id] = q.answer;
  assert.equal((await b.go('/api/attempt', { method: 'POST', json: { kind: 'full', state: S, segment: G, answers } })).status, 200);
  g = await b.go(`/guide/${S}/${G}/`); assert.match(g.body_, /above the/); for (const q of missed) assert.ok(!g.body_.includes(`<summary>${q.q}</summary>`));
  // the purchase covers one guide only
  assert.equal((await b.go(`/guide/${S}/general/`)).status, 302); assert.match((await b.go('/account')).body_, /adult first license/);
});
test('an unpaid session gives nothing', async () => { const b = new Browser(); const r = await b.post('/api/checkout', { state: S, segment: G }); const id = r.loc.split('/').pop(); assert.equal((await b.go(`/api/checkout/complete?session_id=${id}`)).status, 202); assert.equal((await b.go(`/guide/${S}/${G}/`)).status, 302); });
test('a copied return link does not give a stranger access', async () => { const a = new Browser(); const { id } = await buy(a); const b = new Browser(); const r = await b.go(`/api/checkout/complete?session_id=${id}`); assert.equal(r.loc, '/restore?paid=1'); assert.equal((await b.go(`/guide/${S}/${G}/`)).status, 302); });
test('webhook: bad signature, stale signature, replay, refund, refund-before-completion', async () => {
  const t = Math.floor(Date.now() / 1000);
  assert.equal((await new Browser().go('/api/stripe/webhook', { method: 'POST', raw: '{}', headers: { 'stripe-signature': `t=${t},v1=00` } })).status, 400);
  const s = signed({ type: 'x' }, t - 4000); assert.equal(verifyWebhook(s.raw, s.headers['stripe-signature']), null);
  const b = new Browser(); const { id } = await buy(b); assert.equal((await b.go(`/guide/${S}/${G}/`)).status, 200);
  const pi = sessions.get(id).payment_intent;
  await hook({ type: 'charge.refunded', data: { object: { refunded: false, payment_intent: pi } } }); assert.equal((await b.go(`/guide/${S}/${G}/`)).status, 200, 'partial refund keeps access');
  await hook({ type: 'charge.refunded', data: { object: { refunded: true, payment_intent: pi } } }); assert.equal((await b.go(`/guide/${S}/${G}/`)).status, 302);
  await hook({ type: 'checkout.session.completed', data: { object: sessions.get(id) } }); assert.equal((await b.go(`/guide/${S}/${G}/`)).status, 302, 'replay must not resurrect');
  const c = new Browser(); const r = await c.post('/api/checkout', { state: S, segment: G }); const id2 = r.loc.split('/').pop(); sessions.get(id2).payment_status = 'paid';
  await hook({ type: 'charge.refunded', data: { object: { refunded: true, payment_intent: sessions.get(id2).payment_intent } } });
  assert.equal((await c.go(`/api/checkout/complete?session_id=${id2}`)).status, 202);
});
test('restore: same answer for strangers, working link for buyers', async () => {
  const a = new Browser(); await buy(a); const before = mails.length;
  const b = new Browser(); assert.equal((await b.post('/api/restore', { email: 'nobody@x.co' })).loc, '/restore?sent=1'); await settle(); assert.equal(mails.length, before);
  assert.equal((await b.post('/api/restore', { email: 'BUYER@example.com' })).loc, '/restore?sent=1'); await settle(); assert.equal(mails.length, before + 1);
  const url = mails.at(-1).text.match(/https:\/\/site\.test(\S+)/)[1]; assert.equal((await b.go(url)).loc, '/account'); assert.equal((await b.go(`/guide/${S}/${G}/`)).status, 200);
});
test('tokens: kinds do not cross, tampering fails, expiry works', () => {
  const r = sign('r', { e: 'a@b.co' }, 60); assert.equal(verify('b', r), null); assert.ok(verify('r', r)); assert.equal(verify('r', r.slice(0, -2) + 'xx'), null); assert.equal(verify('r', sign('r', {}, -1)), null); assert.equal(verify('r', 'a.b.c'), null); assert.equal(verify('r', undefined), null);
});
test('cross-site posts are refused', async () => { const b = new Browser(); for (const p of ['/api/unlock', '/api/checkout', '/api/restore', '/api/attempt']) assert.equal((await b.post(p, { state: S, segment: G }, { headers: { origin: 'https://evil.test' } })).status, 403, p); });
test('honeypot stores nothing', async () => { const b = new Browser(); const id = await takeTest(b); const before = (await store.list('lead/')).length; await b.post('/api/unlock', { attempt: id, email: 'bot@x.co', website: 'http://spam' }); assert.equal((await store.list('lead/')).length, before); });
test('a stale form is sent back, and junk answers are ignored', async () => {
  const b = new Browser(); assert.match((await b.post('/api/attempt', { state: S, segment: G, v: 'old' })).loc, /stale=1/);
  const page = getPage(S, G); const r = await b.post('/api/attempt', { state: S, segment: G, v: freeForm(page).version, 'q:__proto__': '1', 'q:nope': '2', [`q:${freeForm(page).questions[0].id}`]: '9' });
  const a = await store.get(`attempt/${r.loc.split('/')[2]}`); assert.equal(a.score, 0); assert.equal(a.total, 10);
});
test('unknown pages and path tricks', async () => { const b = new Browser(); for (const p of ['/guide/testland/nope', '/practice/nope/general', '/guide/..%2f..%2fetc/passwd', '/results/zzz']) assert.equal((await b.go(p)).status, 404, p); assert.equal(getPage('testland', 'undocumented-immigrants'), null); assert.equal(getPage('__proto__', 'general'), null); assert.equal(getPage('testland', 'constructor'), null); });
test('admin export needs the token and neutralises formulas', async () => {
  const b = new Browser(); assert.equal((await b.go('/api/admin/leads.csv')).status, 401); await store.set('lead/evil', { email: '=HYPERLINK("x")@a.co', marketing: false, tests: [] });
  const r = await b.go('/api/admin/leads.csv', { headers: { authorization: 'Bearer admin-token-123456' } }); assert.equal(r.status, 200); assert.match(r.body_, /"'=HYPERLINK/); assert.match(r.body_, /me@example\.com/);
});
test('emails', () => { for (const e of ['a@b.co', 'first.last+tag@sub.example.org']) assert.ok(validEmail(e), e); for (const e of ['', 'a', 'a@b', 'a b@c.co', 'a@b..co', 'a@-b.co', null, 'a@b.co\nbcc:x@y.co', '<a@b.co>']) assert.ok(!validEmail(e), String(e)); });
test('exam formats follow the state and the license', () => { assert.equal(examSpec(getPage(S, 'general')).questions, 10); assert.equal(examSpec(getPage(S, 'teen-learners-permit')).questions, 12); assert.equal(examSpec(getPage(S, 'cdl-class-a')).questions, 50); assert.equal(examSpec(getPage(S, 'motorcycle-license')).questions, 25); });
test('each page has its own form and pool', () => { const ids = (seg) => freeForm(getPage(S, seg)).questions.map((q) => q.id).sort().join(); assert.notEqual(ids('general'), ids('adult-first-license')); assert.equal(freeForm(getPage(S, 'general')).version, freeForm(getPage(S, 'general')).version); const c = buildPool(getPage(S, 'leftish-drivers')); assert.ok(c.questions.some((q) => q.id.startsWith('x-'))); assert.ok(c.questions.some((q) => q.id.startsWith('t-left-side-driver-'))); for (const q of c.questions) { assert.ok(q.answer < q.options.length); assert.equal(new Set(q.options).size, q.options.length); } assert.equal(new Set(c.questions.map((q) => q.id)).size, c.questions.length); });
test('every landing page renders, links to its hub, and the hub links back', () => {
  const hub = renderLanding(getPage(S, 'general'));
  for (const p of allPages()) { const html = renderLanding(p); assert.ok(!/undefined|\[object|NaN|\{State\}/.test(html), p.path); if (!p.general) { assert.ok(html.includes(`href="/${S}/"`)); assert.ok(hub.includes(`href="${p.path}"`), p.path); } assert.ok(html.includes('rel="canonical"')); assert.ok(html.includes(`/practice/${S}/${p.segment.slug}/`)); assert.ok(!/\sstyle="/.test(html)); }
});
test('relocation pages say plainly when no test is needed', () => { assert.match(renderLanding(getPage(S, 'new-resident-license-transfer')), /You may not need this/); });
test('file store keeps keys inside its directory', async () => { const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'st-')); const s = fileStore(path.join(d, 'x')); await s.set('a/../../../escape', { ok: 1 }); assert.ok(!fs.existsSync(path.join(d, 'escape.json'))); assert.deepEqual(await s.get('a/../../../escape'), { ok: 1 }); await s.set('p/one', 1); await s.set('p/two', 2); assert.deepEqual(await s.list('p/'), ['p/one', 'p/two']); assert.equal(await s.get('p/none'), null); });
