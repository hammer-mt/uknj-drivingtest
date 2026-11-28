import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { writeContent, stateFixture } from './fixtures.mjs';

// ---- fake Stripe and fake mail -------------------------------------------------------------
const sessions = new Map(); const mails = []; let lastCheckout; let n = 0; let gets = 0;
const fake = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  res.setHeader('content-type', 'application/json');
  if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
    lastCheckout = new URLSearchParams(body); const id = `cs_test_${String(++n).padStart(8, '0')}`;
    sessions.set(id, { id, status: 'open', url: `https://checkout.stripe.com/pay/${id}`, livemode: false, payment_status: 'unpaid', payment_intent: `pi_${n}`, amount_total: 1499, currency: 'usd', customer_details: { email: 'Buyer@Example.com' }, metadata: { state: lastCheckout.get('metadata[state]'), segment: lastCheckout.get('metadata[segment]'), attempt: lastCheckout.get('metadata[attempt]') || undefined } });
    return res.end(JSON.stringify({ id, url: `https://checkout.stripe.com/pay/${id}` }));
  }
  const m = req.url.match(/^\/v1\/checkout\/sessions\/(.+)$/);
  gets++; if (m && sessions.has(m[1])) return res.end(JSON.stringify(sessions.get(m[1])));
  if (req.url === '/emails') { mails.push(JSON.parse(body)); return res.end('{}'); }
  res.statusCode = 404; res.end('{}');
});
await new Promise((r) => fake.listen(0, r));
const base = `http://127.0.0.1:${fake.address().port}`;
Object.assign(process.env, { CONTENT_DIR: writeContent(), SITE_URL: 'https://site.test', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_API_BASE: base, STRIPE_WEBHOOK_SECRET: 'whsec_x', RESEND_API_KEY: 're_x', RESEND_API_BASE: base, EMAIL_FROM: 'a@b.co', ADMIN_TOKEN: 'admin-token-123456', SESSION_SECRET: 'x'.repeat(40) });
const { createApp } = await import('../server/app.mjs');
const { memoryStore, fileStore } = await import('../server/store.mjs');
const { createServer } = await import('../server/node.mjs');
const { getPage, allPages, isPrivateTopic } = await import('../lib/pages.mjs');
const { freeForm, buildPool, examSpec, grade, isSign } = await import('../lib/mocktest.mjs');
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
const submit = (b, { seg = G, right = 5 } = {}) => { const page = getPage(S, seg); return b.post('/api/attempt', { state: S, segment: seg, v: freeForm(page).version, ...answersFor(page, right) }); };
async function unlocked(b, { seg = G, right = 5, email = `u${Math.random().toString(36).slice(2)}@x.co`, marketing } = {}) { await submit(b, { seg, right }); const r = await b.post('/api/unlock', { email, ...(marketing ? { marketing: 'on' } : {}) }); assert.equal(r.status, 303); return r.loc.match(/results\/([0-9a-f-]{36})/)[1]; }
async function start(b, { seg = G, attempt } = {}) { const r = await b.post('/api/checkout', { state: S, segment: seg, ...(attempt ? { attempt } : {}) }); return { r, id: r.loc.split('/').pop() }; }
const pay = (id, email) => { const s = sessions.get(id); Object.assign(s, { status: 'complete', payment_status: 'paid' }); if (email) s.customer_details = { email }; };
async function buy(b, o = {}) { const { r, id } = await start(b, o); pay(id, o.email || `b${id}@example.com`); return { id, r, done: await b.go(`/api/checkout/complete?session_id=${id}`) }; }
const signed = (ev, t = Math.floor(Date.now() / 1000)) => { const raw = JSON.stringify(ev); return { raw, headers: { 'stripe-signature': `t=${t},v1=${crypto.createHmac('sha256', 'whsec_x').update(`${t}.${raw}`).digest('hex')}` } }; };
const hook = (type, object) => { const s = signed({ type, data: { object } }); return new Browser().go('/api/stripe/webhook', { method: 'POST', raw: s.raw, headers: { ...s.headers, origin: '' } }); };
const guide = async (b, seg = G) => (await b.go(`/guide/${S}/${seg}/`)).status;
const leads = async () => Promise.all((await store.list('lead/')).map((k) => store.get(k)));

test('free test page never contains the answers', async () => {
  const r = await new Browser().go(`/practice/${S}/${G}/`);
  assert.equal(r.status, 200); assert.match(r.headers.get('cache-control'), /public/);
  for (const q of freeForm(getPage(S, G)).questions) { assert.ok(r.body_.includes(q.q)); assert.ok(!r.body_.includes(q.why)); }
  assert.equal(r.headers.getSetCookie().length, 0);
});
test('nothing is stored, and no score is shown, until an email is given', async () => {
  const b = new Browser(); const before = (await store.list('')).length; let r = await submit(b, { right: 5 });
  assert.equal(r.loc, '/results/pending/'); assert.equal((await store.list('')).length, before);
  r = await b.go(r.loc); assert.match(r.body_, /Your test is marked/); assert.match(r.body_, /answered 10 of 10/); assert.ok(!r.body_.includes('5 / 10')); assert.ok(!r.body_.includes('email-error'));
  r = await b.post('/api/unlock', { email: 'not-an-email' }); assert.match(r.loc, /e=email/); r = await b.go(r.loc); assert.match(r.body_, /role="alert"/); assert.match(r.body_, /aria-describedby="email-error"/);
  r = await b.post('/api/unlock', { email: 'Me@Example.com', marketing: 'on' }); r = await b.go(r.loc);
  assert.match(r.body_, /5 \/ 10/); assert.match(r.body_, /missed the pass mark by 3 questions/); assert.match(r.body_, /Get the guide/);
  await settle(); const lead = (await leads()).find((l) => l.email === 'me@example.com'); assert.deepEqual([lead.score, lead.total, lead.asked], [5, 10, true]);
  assert.ok(mails.some((m) => m.to[0] === 'me@example.com' && /You scored 5 of 10/.test(m.text)));
  assert.match((await submit(b)).loc, /results\/[0-9a-f-]{36}/, 'a second test needs no second email');
});
test('only a fixed few explanations are free, however often the form is retaken', async () => {
  const b = new Browser(); const page = getPage(S, G); const form = freeForm(page); const id = await unlocked(b, { right: 0 }); const shown = new Set();
  const see = (body) => form.questions.forEach((q) => { if (body.includes(q.why)) shown.add(q.id); });
  const r = await b.go(`/results/${id}/`); see(r.body_); assert.ok((r.body_.match(/class="why"/g) || []).length <= 3);
  for (let i = 0; i < 10; i++) { const ans = Object.fromEntries(form.questions.map((q, j) => [`q:${q.id}`, String(j === i ? (q.answer + 1) % 4 : q.answer)])); const x = await b.post('/api/attempt', { state: S, segment: G, v: form.version, ...ans }); see((await b.go(x.loc)).body_); }
  assert.ok(shown.size <= Math.ceil(form.questions.length * 0.2), `${shown.size} explanations leaked`);
});
test('marketing needs a tick and a confirmation, and can be stopped', async () => {
  const b = new Browser(); await unlocked(b, { email: 'tips@x.co', marketing: true }); await settle(); const csv = async () => (await b.go('/api/admin/leads.csv', { headers: { authorization: 'Bearer admin-token-123456' } })).body_.split('\r\n').find((l) => l.includes('tips@x.co'));
  assert.match(await csv(), /asked, not confirmed/); const t = mails.filter((m) => m.to[0] === 'tips@x.co').at(-1).text.match(/\/email\?t=(\S+)/)[1];
  assert.match((await b.go(`/email?t=${t}`)).body_, /Yes, send them/); await b.post('/api/email', { t, action: 'confirm' }); assert.match(await csv(), /"confirmed"/); await b.post('/api/email', { t, action: 'stop' }); assert.match(await csv(), /"stopped"/);
  const q = new Browser(); await unlocked(q, { email: 'quiet@x.co' }); assert.equal((await leads()).find((l) => l.email === 'quiet@x.co').asked, false);
  assert.equal((await q.go('/email?t=bad')).status, 400);
});
test('sensitive pages do not tie the topic to the email', async () => {
  const page = getPage(S, 'suspended-license'); assert.ok(isPrivateTopic(page)); const b = new Browser(); await unlocked(b, { seg: 'suspended-license', email: 'private@x.co' });
  const l = (await leads()).find((x) => x.email === 'private@x.co'); assert.equal(l.test, 'testland/(private)'); assert.equal(l.score, null); assert.ok(!JSON.stringify(l).includes('suspended'));
});
test('mail to one address is braked', async () => { await settle(); const before = mails.length; for (let i = 0; i < 4; i++) { const b = new Browser(); await unlocked(b, { email: 'target@x.co' }); await settle(); } assert.equal(mails.length, before + 1); });
test('someone else cannot see an attempt, and the emailed link works on another device without carrying an identity', async () => {
  const a = new Browser(); const id = await unlocked(a, { email: 'link@x.co' }); await settle(); const b = new Browser(); assert.equal((await b.go(`/results/${id}/`)).status, 404); assert.equal((await b.post('/api/unlock', { email: 'x@y.co' })).status, 404);
  const url = mails.filter((m) => m.to[0] === 'link@x.co').at(-1).text.match(/https:\/\/site\.test(\/results\S+)/)[1]; assert.ok(!Buffer.from(url.split('t=')[1].split('.')[0], 'base64url').toString().includes('@'));
  const r = await b.go(url); assert.equal(r.loc, `/results/${id}/`); assert.match((await b.go(r.loc)).body_, /5 \/ 10/);
});
test('an email never opens a guide; unpaid visitors are sent to the offer', async () => {
  const b = new Browser(); await unlocked(b);
  for (const p of [`/guide/${S}/${G}/`, `/test/${S}/${G}/`]) { const r = await b.go(p); assert.equal(r.status, 302); assert.equal(r.loc, `/${S}/${G}/#guide`); }
  assert.equal((await b.go(`/api/test/${S}/${G}`)).status, 402); assert.equal((await b.go('/api/attempt', { method: 'POST', json: { kind: 'full', state: S, segment: G, answers: {} } })).status, 402);
});
test('buying opens a guide that starts with what was missed, on every device, and a retake rearranges it', async () => {
  const b = new Browser(); const id = await unlocked(b, { right: 4 }); const { r, done } = await buy(b, { attempt: id, email: 'real@buyer.co' });
  assert.match(r.loc, /^https:\/\/checkout\.stripe\.com/); assert.equal(lastCheckout.get('metadata[attempt]'), id); assert.equal(lastCheckout.get('customer_email'), null, 'the unverified email is never sent to Stripe'); assert.equal(lastCheckout.get('line_items[0][price_data][unit_amount]'), '1499');
  assert.equal(done.loc, `/guide/${S}/${G}/?welcome=1`); let g = await b.go(done.loc); assert.equal(g.status, 200); assert.match(g.body_, /Where you stand/); assert.match(g.body_, /4 of 10/); assert.match(g.headers.get('cache-control'), /no-store/);
  const page = getPage(S, G); const missed = freeForm(page).questions.slice(4); for (const q of missed) assert.ok(g.body_.includes(q.why));
  assert.ok(g.body_.indexOf('id="you"') < g.body_.indexOf('id="answer"')); assert.match(g.body_, /matches your results/);
  for (const m of g.body_.matchAll(/href="#([a-z0-9-]+)"/g)) assert.ok(g.body_.includes(`id="${m[1]}"`), `dead link #${m[1]}`);
  const all = [...g.body_.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]); assert.equal(new Set(all).size, all.length, 'duplicate ids');
  await settle(); const claim = mails.filter((m) => m.to[0] === 'real@buyer.co').at(-1).text.match(/https:\/\/site\.test(\/api\/restore\S+)/)[1];
  const d2 = new Browser(); assert.equal((await d2.go(claim)).loc, '/account'); assert.match((await d2.go(`/guide/${S}/${G}/`)).body_, /4 of 10/, 'second device sees the same results');
  const pool = JSON.parse((await d2.go(`/api/test/${S}/${G}`)).body_); assert.ok(missed.every((q) => pool.missed.includes(q.id)));
  const answers = Object.fromEntries(pool.questions.slice(0, 60).map((q) => [q.id, [q.answer, q.h]])); for (const q of missed) answers[q.id] = [q.answer, q.h];
  assert.equal((await d2.go('/api/attempt', { method: 'POST', json: { kind: 'full', state: S, segment: G, answers } })).status, 200);
  g = await b.go(`/guide/${S}/${G}/`); assert.match(g.body_, /above the/); for (const q of missed) assert.ok(!g.body_.includes(`<summary>${q.q}</summary>`));
  assert.equal((await b.go('/api/attempt', { method: 'POST', json: { kind: 'full', state: S, segment: G, answers: { [missed[0].id]: [0, 'stale'] } } })).status, 400, 'answers to an edited question are refused');
  assert.equal(await guide(b, 'general'), 302); assert.match((await b.go('/account')).body_, /adult first license/);
});
test('the newest retake always counts', async () => {
  const b = new Browser(); const { id } = await buy(b); const page = getPage(S, G); const form = freeForm(page);
  for (let i = 0; i < 90; i++) await store.set(`pa/${id}/${String(1e12 + i).padStart(13, '0')}-${crypto.randomUUID()}`, { id: crypto.randomUUID(), state: S, segment: G, at: new Date(1e12 + i).toISOString(), ...grade(form.questions, Object.fromEntries(form.questions.map((q) => [q.id, i === 89 ? q.answer : (q.answer + 1) % 4])), form.exam) });
  assert.match((await b.go(`/guide/${S}/${G}/`)).body_, /10 of 10/);
});
test('two tabs, slow payers and repeat visits to the return link all get in', async () => {
  const b = new Browser(); const one = await start(b, { seg: G }); const two = await start(b, { seg: 'general' }); pay(one.id, 't@x.co'); pay(two.id, 't@x.co');
  assert.match((await b.go(`/api/checkout/complete?session_id=${two.id}`)).loc, /general/); assert.match((await b.go(`/api/checkout/complete?session_id=${one.id}`)).loc, /adult/); assert.equal((await b.go(`/api/checkout/complete?session_id=${one.id}`)).loc, `/guide/${S}/${G}/`);
});
test('pressing buy again reuses the open checkout', async () => { const b = new Browser(); const one = await start(b); const two = await start(b); assert.equal(one.id, two.id); pay(one.id); const r = await b.post('/api/checkout', { state: S, segment: G }); assert.match(r.loc, /complete\?session_id/); });
test('unpaid, expired, processing and failed sessions are told apart', async () => {
  const b = new Browser(); const { id } = await start(b); const at = async (o) => { Object.assign(sessions.get(id), o); return (await b.go(`/api/checkout/complete?session_id=${id}`)); };
  assert.match((await at({ status: 'open' })).body_, /not completed/); assert.match((await at({ status: 'complete' })).body_, /processing/); assert.match((await at({ status: 'expired' })).body_, /expired/); assert.equal(await guide(b), 302);
});
test('a delayed payment is recorded by webhook and emailed', async () => { const b = new Browser(); const { id } = await start(b); pay(id, 'ach@x.co'); await hook('checkout.session.async_payment_succeeded', sessions.get(id)); assert.ok(mails.some((m) => m.to[0] === 'ach@x.co' && /ready/.test(m.subject))); const n0 = mails.length; await hook('checkout.session.completed', sessions.get(id)); assert.equal(mails.length, n0, 'mailed once'); });
test('a copied return link does not give a stranger access or touch Stripe', async () => { const a = new Browser(); const { id } = await buy(a); const b = new Browser(); const g0 = gets; const r = await b.go(`/api/checkout/complete?session_id=${id}`); assert.equal(r.loc, '/restore?paid=1'); assert.equal(await guide(b), 302); assert.equal(gets, g0); });
test('refunds, disputes and their orderings', async () => {
  const t = Math.floor(Date.now() / 1000); assert.equal((await new Browser().go('/api/stripe/webhook', { method: 'POST', raw: '{}', headers: { 'stripe-signature': `t=${t},v1=00` } })).status, 400);
  const st = signed({ type: 'x' }, t - 4000); assert.equal(verifyWebhook(st.raw, st.headers['stripe-signature']), null);
  const mk = async () => { const b = new Browser(); const { id } = await buy(b); return { b, id, pi: sessions.get(id).payment_intent }; };
  let x = await mk(); await hook('charge.refunded', { refunded: false, payment_intent: x.pi }); assert.equal(await guide(x.b), 200, 'partial refund keeps access');
  await hook('charge.refunded', { refunded: true, payment_intent: x.pi }); assert.equal(await guide(x.b), 302); await hook('checkout.session.completed', sessions.get(x.id)); assert.equal(await guide(x.b), 302, 'replay must not resurrect');
  await hook('charge.dispute.created', { id: 'dp', payment_intent: x.pi, status: 'needs_response' }); await hook('charge.dispute.closed', { id: 'dp', payment_intent: x.pi, status: 'won' }); assert.equal(await guide(x.b), 302, 'winning a dispute does not undo a refund');
  await hook('refund.failed', { payment_intent: x.pi, status: 'failed' }); assert.equal(await guide(x.b), 200, 'a bounced refund gives access back');
  x = await mk(); await hook('charge.dispute.created', { id: 'd1', payment_intent: x.pi, status: 'needs_response' }); assert.equal(await guide(x.b), 302); await hook('charge.dispute.closed', { id: 'd1', payment_intent: x.pi, status: 'won' }); assert.equal(await guide(x.b), 200); await hook('charge.dispute.created', { id: 'd1', payment_intent: x.pi, status: 'needs_response' }); assert.equal(await guide(x.b), 200, 'late event ignored');
  x = await mk(); await hook('charge.dispute.created', { id: 'd2', payment_intent: x.pi, status: 'warning_needs_response' }); assert.equal(await guide(x.b), 200, 'an inquiry is not a dispute');
  const c = new Browser(); const { id } = await start(c); pay(id); await hook('charge.refunded', { refunded: true, payment_intent: sessions.get(id).payment_intent }); assert.equal((await c.go(`/api/checkout/complete?session_id=${id}`)).status, 410); assert.equal(await guide(c), 302);
});
test('a crash between writes is repaired by the retry', async () => {
  const b = new Browser(); const { id } = await start(b); pay(id, 'crash@x.co'); const real = store.set; let fail = true; store.set = async (k, v) => { if (fail && k.startsWith('purchase/')) { fail = false; throw new Error('disk'); } return real.call(store, k, v); };
  assert.equal((await hook('checkout.session.completed', sessions.get(id))).status, 500); assert.equal((await hook('checkout.session.completed', sessions.get(id))).status, 200); store.set = real;
  const r = new Browser(); await r.post('/api/restore', { email: 'crash@x.co' }); await settle(); assert.ok(mails.some((m) => m.to[0] === 'crash@x.co' && /guides/.test(m.subject)));
});
test('test-mode purchases do not count under a live key', async () => { const { config } = await import('../site.config.mjs'); const b = new Browser(); await buy(b); assert.equal(await guide(b), 200); const k = config.stripeKey; config.stripeKey = 'sk_live_x'; assert.equal(await guide(b), 302); config.stripeKey = k; });
test('duplicate purchases are flagged for the owner', async () => { await buy(new Browser(), { email: 'twice@x.co' }); const two = await buy(new Browser(), { email: 'twice@x.co' }); assert.ok((await store.get(`purchase/${two.id}`)).duplicateOf); });
test('restore: same answer for strangers, working link for buyers, and many purchases fit', async () => {
  const a = new Browser(); await buy(a, { email: 'many@x.co' }); const h = crypto.createHash('sha256').update('many@x.co').digest('hex');
  for (let i = 0; i < 80; i++) { const id = `cs_test_${'x'.repeat(50)}${i}`; await store.set(`purchase/${id}`, { id, state: S, segment: i % 2 ? G : 'general', livemode: false, createdAt: '2026-01-01', paymentIntent: null, attempts: [] }); await store.set(`buyer/${h}/${id}`, { id }); }
  await settle(); const before = mails.length; const b = new Browser(); assert.equal((await b.post('/api/restore', { email: 'nobody@x.co' })).loc, '/restore?sent=1'); await settle(); assert.equal(mails.length, before);
  assert.equal((await b.post('/api/restore', { email: 'MANY@x.co' })).loc, '/restore?sent=1'); await settle(); assert.equal(mails.length, before + 1);
  const url = mails.at(-1).text.match(/https:\/\/site\.test(\S+)/)[1]; assert.equal((await b.go(url)).loc, '/account'); assert.ok(b.jar.dtb.length < 1000); assert.equal(await guide(b, 'general'), 200);
});
test('tokens: kinds do not cross, tampering fails, expiry works', () => { const r = sign('r', { e: 1, k: 'b', x: 9e9 }, 60); assert.equal(verify('b', r), null); assert.ok(verify('r', r)); assert.equal(verify('r', r.slice(0, -2) + 'xx'), null); assert.equal(verify('r', sign('r', {}, -1)), null); assert.equal(verify('r', 'a.b.c'), null); assert.equal(verify('r', undefined), null); });
test('cross-site posts are refused', async () => { const b = new Browser(); for (const p of ['/api/unlock', '/api/checkout', '/api/restore', '/api/attempt', '/api/email']) { assert.equal((await b.post(p, { state: S, segment: G }, { headers: { origin: 'https://evil.test' } })).status, 403, p); assert.equal((await b.post(p, {}, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403, p); } });
test('honeypot stores nothing', async () => { const b = new Browser(); await submit(b); const before = (await store.list('')).length; await b.post('/api/unlock', { email: 'bot@x.co', website: 'http://spam' }); assert.equal((await store.list('')).length, before); });
test('a test updated mid-way is marked if nearly all of it is still there, otherwise sent back', async () => {
  const b = new Browser(); const page = getPage(S, G); const f = freeForm(page); assert.match((await b.post('/api/attempt', { state: S, segment: G, v: 'old', ids: 'nope' })).loc, /stale=1/);
  assert.equal((await b.post('/api/attempt', { state: S, segment: G, v: 'old', ids: f.questions.slice(1).map((q) => q.id).join(','), ...answersFor(page, 10) })).loc, '/results/pending/'); assert.match((await b.go('/results/pending/')).body_, /answered 9 of 9/);
  await b.post('/api/attempt', { state: S, segment: G, v: f.version, 'q:__proto__': '1', 'q:nope': '2', [`q:${f.questions[0].id}`]: '9' }); assert.match((await b.go('/results/pending/')).body_, /answered 0 of 10/);
});
test('unknown pages and path tricks', async () => { const b = new Browser(); for (const p of ['/guide/testland/nope', '/practice/nope/general', '/guide/..%2f..%2fetc/passwd', '/results/zzz', '/results/pending']) assert.equal((await b.go(p)).status, 404, p); assert.equal(getPage('testland', 'undocumented-immigrants'), null); assert.equal(getPage('__proto__', 'general'), null); assert.equal(getPage('testland', 'constructor'), null); });
test('admin tools need the token and neutralise formulas', async () => {
  const b = new Browser(); assert.equal((await b.go('/api/admin/leads.csv')).status, 401); await store.set('lead/evil/1', { email: '=HYPERLINK("x")@a.co', test: 't', score: 1, total: 2, asked: false, at: '2026' }); const auth = { headers: { authorization: 'Bearer admin-token-123456' } };
  assert.match((await b.go('/api/admin/leads.csv', auth)).body_, /"'=HYPERLINK/); await buy(new Browser(), { email: 'help@x.co' }); const c = JSON.parse((await b.go('/api/admin/claim?email=help@x.co', auth)).body_); const d = new Browser(); assert.equal((await d.go(c.link.replace('https://site.test', ''))).loc, '/account'); assert.match((await b.go('/api/admin/purchases.csv', auth)).body_, /help@x\.co/);
});
test('emails', () => { for (const e of ['a@b.co', 'first.last+tag@sub.example.org']) assert.ok(validEmail(e), e); for (const e of ['', 'a', 'a@b', 'a b@c.co', 'a@b..co', 'a@-b.co', null, 'a@b.co\nbcc:x@y.co', '<a@b.co>']) assert.ok(!validEmail(e), String(e)); });
test('exam formats follow the state and the license, and never claim more than is published', () => {
  assert.equal(examSpec(getPage(S, 'general')).questions, 10); assert.equal(examSpec(getPage(S, 'teen-learners-permit')).questions, 12); assert.equal(examSpec(getPage(S, 'motorcycle-license')).questions, 25);
  const c = examSpec(getPage(S, 'cdl-class-a')); assert.equal(c.official, false); assert.match(c.note, /separate tests/); const st = stateFixture();
  const pre = examSpec({ state: st, def: { exam: 'cdl', banks: ['cdl-pretrip'] } }); assert.equal(pre.official, false); assert.match(pre.note, /no written pre-trip/);
  assert.equal(examSpec({ state: stateFixture({ unverified: ['knowledgeTest.questions'] }), def: {} }).official, false); st.motorcycle.knowledgePass = null; assert.equal(examSpec({ state: st, def: { exam: 'motorcycle' } }).official, false);
});
test('separately scored parts must each be passed', () => {
  const st = stateFixture(); st.knowledgeTest.sections = [{ name: 'Road signs', questions: 4, passCorrect: 4 }, { name: 'Rules', questions: 10, passCorrect: 7 }];
  const e = examSpec({ state: st, def: {} }); assert.deepEqual([e.questions, e.pass], [14, 11]); const qs = [...Array(4)].map((_, i) => ({ id: `s${i}`, topic: 'signs', options: ['a', 'b'], answer: 0, h: 'h' })).concat([...Array(10)].map((_, i) => ({ id: `r${i}`, topic: 'speed', options: ['a', 'b'], answer: 0, h: 'h' })));
  const ans = (wrong) => Object.fromEntries(qs.map((q) => [q.id, wrong.includes(q.id) ? 1 : 0])); assert.equal(grade(qs, ans([]), e).pass, true); const g = grade(qs, ans(['s0']), e); assert.equal(g.score, 13); assert.equal(g.pass, false); assert.equal(grade(qs, ans(['r0', 'r1', 'r2']), e).pass, true);
});
test('free forms never add up to the paid pool', () => { const shared = new Map(); for (const p of allPages()) { const pool = buildPool(p); const form = new Set(freeForm(p).questions.map((q) => q.id)); for (const q of pool.questions) if (/^[ln]-/.test(q.id)) { const s = shared.get(q.id) || { free: false }; s.free ||= form.has(q.id); shared.set(q.id, s); } } const all = [...shared.values()]; assert.ok(all.filter((s) => s.free).length / all.length < 0.6); });
test('each page has its own form and pool', () => { const ids = (seg) => freeForm(getPage(S, seg)).questions.map((q) => q.id).sort().join(); assert.notEqual(ids('general'), ids('adult-first-license')); assert.equal(freeForm(getPage(S, 'general')).version, freeForm(getPage(S, 'general')).version); const c = buildPool(getPage(S, 'leftish-drivers')); assert.ok(c.questions.some((q) => q.id.startsWith('x-'))); assert.ok(c.questions.some((q) => q.id.startsWith('t-left-side-driver-'))); for (const q of c.questions) { assert.ok(q.answer < q.options.length); assert.equal(new Set(q.options).size, q.options.length); } assert.equal(new Set(c.questions.map((q) => q.id)).size, c.questions.length); });
test('every landing page renders, links to its hub, and the hub links back', () => {
  const hub = renderLanding(getPage(S, 'general'));
  for (const p of allPages()) { const html = renderLanding(p); assert.ok(!/undefined|\[object|NaN|\{State\}/.test(html), p.path); if (!p.general) { assert.ok(html.includes(`href="/${S}/"`)); assert.ok(hub.includes(`href="${p.path}"`), p.path); } assert.ok(html.includes('rel="canonical"')); assert.ok(html.includes(`/practice/${S}/${p.segment.slug}/`)); assert.ok(!/\sstyle="/.test(html)); for (const q of freeForm(p).questions) assert.ok(!html.includes(q.why), `${p.path} prints an answer that is on its own test`); }
});
test('relocation pages say plainly when no test is needed', () => { assert.match(renderLanding(getPage(S, 'new-resident-license-transfer')), /You may not need this/); });
test('file store keeps keys inside its directory', async () => { const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'st-')); const s = fileStore(path.join(d, 'x')); await s.set('a/../../../escape', { ok: 1 }); assert.ok(!fs.existsSync(path.join(d, 'escape.json'))); assert.deepEqual(await s.get('a/../../../escape'), { ok: 1 }); await s.set('p/one', 1); await s.set('p/two', 2); assert.deepEqual(await s.list('p/'), ['p/one', 'p/two']); assert.equal(await s.get('p/none'), null); });
test('node server: protocol-relative paths, other hosts and spoofed addresses', async () => {
  const srv = createServer({ store: memoryStore(), dist: '/nonexistent' }); after(() => srv.close()); await new Promise((r) => srv.listen(0, r)); const port = srv.address().port;
  const hit = (o) => new Promise((res) => { const r = http.request({ port, host: '127.0.0.1', ...o, headers: { host: 'site.test', ...o.headers } }, (x) => { let b = ''; x.on('data', (c) => { b += c; }); x.on('end', () => res({ status: x.statusCode, loc: x.headers.location, b })); }); r.end(o.body); });
  const evil = { method: 'POST', body: `state=${S}&segment=${G}`, headers: { origin: 'https://evil.test', 'content-type': 'application/x-www-form-urlencoded' } };
  assert.equal((await hit({ ...evil, path: '//evil.test/api/attempt' })).status, 405, 'treated as a static path on this host'); assert.equal((await hit({ ...evil, path: '/api/attempt' })).status, 403);
  const other = await hit({ path: `/practice/${S}/${G}/`, headers: { host: 'alias.fly.dev' } }); assert.equal(other.status, 301); assert.equal(other.loc, `https://site.test/practice/${S}/${G}/`);
  let blocked = 0; for (let i = 0; i < 70; i++) if ((await hit({ ...evil, path: '/api/attempt', headers: { ...evil.headers, origin: 'https://site.test', 'fly-client-ip': `1.2.3.${i}`, 'x-forwarded-for': `9.9.9.${i}` } })).status === 429) blocked++; assert.ok(blocked > 0, 'untrusted proxy headers must not reset the limit');
});
test('config refuses to run unsafely', async () => { const { execFileSync } = await import('node:child_process'); const run = (env) => { try { return execFileSync('node', ['-e', "import('./site.config.mjs').then((m) => console.log(JSON.stringify(m.configProblems())))"], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' }); } catch (e) { return String(e.stderr); } }; assert.match(run({ URL: 'https://a.co' }), /SESSION_SECRET/); assert.match(run({ SITE_URL: 'a.co' }), /full address/); assert.match(run({ SITE_URL: 'https://a.co', SESSION_SECRET: 'x'.repeat(32), SITE_NAME: 'petsof' }), /^\[\]/); });
test('vault: round trip, refuses to drop files, protects unsealed edits', async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path'); const { execFileSync } = await import('node:child_process'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'v-')); fs.mkdirSync(path.join(d, 'scripts')); fs.copyFileSync('scripts/vault.mjs', path.join(d, 'scripts/vault.mjs')); fs.mkdirSync(path.join(d, 'content/a'), { recursive: true });
  const w = (f, v) => fs.writeFileSync(path.join(d, 'content', f), v); w('a/1.json', '{"x":"secret words"}'); w('a/2.json', '{"y":2}'); const run = (...a) => { try { return execFileSync('node', ['scripts/vault.mjs', ...a], { cwd: d, env: { PATH: process.env.PATH, CONTENT_KEY: 'ab'.repeat(32) }, encoding: 'utf8', stdio: 'pipe' }); } catch (e) { return `ERR ${e.stderr}`; } };
  assert.match(run('seal'), /sealed 2/); assert.ok(!fs.readFileSync(path.join(d, 'content.vault')).includes('secret')); fs.rmSync(path.join(d, 'content/a/2.json')); assert.match(run('seal'), /refusing to drop 1/); assert.match(run('open'), /not in the vault/); assert.match(run('open', '--force'), /wrote 2/); w('a/1.json', '{"x":'); assert.match(run('seal'), /not valid/); assert.match(run('seal', '--wip'), /sealed 2/);
});
