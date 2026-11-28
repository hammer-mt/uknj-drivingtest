import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { writeContent, stateFixture } from './fixtures.mjs';

// ---- fake Stripe and fake mail -------------------------------------------------------------
const sessions = new Map(); const mails = []; const refunds = new Map(); let mailDelay = 0; let mailFail = false; let lastCheckout; let n = 0; let gets = 0;
const fake = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  res.setHeader('content-type', 'application/json');
  if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
    lastCheckout = new URLSearchParams(body); const id = `cs_test_${String(++n).padStart(8, '0')}`;
    sessions.set(id, { id, status: 'open', url: `https://checkout.stripe.com/pay/${id}`, livemode: false, payment_status: 'unpaid', payment_intent: `pi_${n}`, amount_total: 1499, currency: 'usd', customer_details: { email: 'Buyer@Example.com' }, metadata: { state: lastCheckout.get('metadata[state]'), segment: lastCheckout.get('metadata[segment]'), attempt: lastCheckout.get('metadata[attempt]') || undefined } });
    return res.end(JSON.stringify({ id, url: `https://checkout.stripe.com/pay/${id}` }));
  }
  const u = new URL(req.url, 'http://x'); const pi = u.pathname.match(/^\/v1\/payment_intents\/(.+)$/);
  if (pi) return res.end(JSON.stringify({ id: pi[1], amount_received: 1499 }));
  if (u.pathname === '/v1/refunds') return res.end(JSON.stringify({ data: refunds.get(u.searchParams.get('payment_intent')) || [] }));
  const m = u.pathname.match(/^\/v1\/checkout\/sessions\/(.+)$/);
  gets++; if (m && sessions.has(m[1])) return res.end(JSON.stringify(sessions.get(m[1])));
  if (req.url === '/emails') { if (mailDelay) await new Promise((r) => setTimeout(r, mailDelay)); if (mailFail) { res.statusCode = 500; return res.end('{}'); } mails.push(JSON.parse(body)); return res.end('{}'); }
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
// A new instance on a new day: the first visit runs the clean-up.
const cleanUp = async () => { await settle(); for (const k of await store.list('sweep/')) await store.del(k); const jobs = []; const other = createApp({ store, waitUntil: (p) => jobs.push(p), log: { error() {} } }); await other(new Request('https://site.test/api/health')); await Promise.all(jobs); };
const leads = async () => Promise.all((await store.list('lead/')).map((k) => store.get(k)));

test('free test page never contains the answers', async () => {
  const r = await new Browser().go(`/practice/${S}/${G}/`);
  assert.equal(r.status, 200); assert.match(r.headers.get('cache-control'), /public/);
  for (const q of freeForm(getPage(S, G)).questions) { assert.ok(r.body_.includes(q.q)); assert.ok(!r.body_.includes(q.why)); }
  assert.equal(r.headers.getSetCookie().length, 0);
});
test('nothing is stored, and no score is shown, until an email is given', async () => {
  await cleanUp(); await settle(); const b = new Browser(); const before = (await store.list('')).length; let r = await submit(b, { right: 5 });
  assert.match(r.loc, /^\/results\/pending\/\?k=[0-9a-f-]{36}$/); assert.equal((await store.list('')).length, before);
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
  await settle(); const all = JSON.stringify(await Promise.all((await store.list('lead/')).map(async (k) => [k, await store.get(k)])).then((r) => r.filter(([, v]) => v.email === 'private@x.co')));
  const l = (await leads()).find((x) => x.email === 'private@x.co'); assert.equal(l.test, '(private)'); assert.equal(l.score, null); assert.match(l.at, /^\d{4}-\d\d$/); assert.ok(!/suspended|testland|T\d\d:/.test(all));
  const mine = (await Promise.all((await store.list('attempt/')).map((k) => store.get(k)))).filter((a) => a.segment === 'suspended-license'); assert.ok(mine.every((a) => /T00:00:00\.000Z$/.test(a.at)), 'only the day is kept');
  const mail = mails.find((m) => m.to[0] === 'private@x.co'); assert.ok(!/suspended|testland/i.test(mail.subject + mail.text)); const tok = mail.text.match(/t=(\S+)/)[1]; assert.ok(JSON.parse(Buffer.from(tok.split('.')[0], 'base64url')).x < Date.now() / 1000 + 8 * 86400);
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
  g = await b.go(`/guide/${S}/${G}/`); assert.match(g.body_, /so that is a pass/); for (const q of missed) assert.ok(!g.body_.includes(`<summary>${q.q}</summary>`));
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
  const back = (pi, ...list) => refunds.set(pi, list.map(([id, status, amount = 1499]) => ({ id, status, amount })));
  let x = await mk(); back(x.pi, ['re_0', 'succeeded', 500]); await hook('charge.refunded', { refunded: false, payment_intent: x.pi }); assert.equal(await guide(x.b), 200, 'partial refund keeps access');
  back(x.pi, ['re_1', 'succeeded']); await hook('charge.refunded', { refunded: true, payment_intent: x.pi }); assert.equal(await guide(x.b), 302); await hook('checkout.session.completed', sessions.get(x.id)); assert.equal(await guide(x.b), 302, 'replay must not resurrect');
  await hook('charge.dispute.created', { id: 'dp', payment_intent: x.pi, status: 'needs_response' }); await hook('charge.dispute.closed', { id: 'dp', payment_intent: x.pi, status: 'won' }); assert.equal(await guide(x.b), 302, 'winning a dispute does not undo a refund');
  back(x.pi, ['re_1', 'failed']); await hook('refund.failed', { id: 're_1', payment_intent: x.pi, status: 'failed' }); assert.equal(await guide(x.b), 200, 'a bounced refund gives access back');
  back(x.pi, ['re_1', 'failed'], ['re_2', 'succeeded']); await hook('charge.refunded', { refunded: true, payment_intent: x.pi }); await hook('refund.updated', { id: 're_1', payment_intent: x.pi, status: 'failed' }); assert.equal(await guide(x.b), 302, 'a late event about the old refund changes nothing');
  x = await mk(); await hook('charge.dispute.created', { id: 'iq', payment_intent: x.pi, status: 'warning_needs_response' }); back(x.pi, ['re_3', 'succeeded']); const slow = store.get; store.get = async (k) => { const v = await slow.call(store, k); await new Promise((r) => setTimeout(r, 20)); return v; };
  await Promise.all([hook('charge.refunded', { refunded: true, payment_intent: x.pi }), hook('charge.dispute.closed', { id: 'iq', payment_intent: x.pi, status: 'warning_closed' })]); store.get = slow; assert.equal(await guide(x.b), 302, 'events that arrive together both count');
  x = await mk(); await hook('charge.dispute.created', { id: 'd1', payment_intent: x.pi, status: 'needs_response' }); assert.equal(await guide(x.b), 302); await hook('charge.dispute.closed', { id: 'd1', payment_intent: x.pi, status: 'won' }); assert.equal(await guide(x.b), 200); await hook('charge.dispute.created', { id: 'd1', payment_intent: x.pi, status: 'needs_response' }); assert.equal(await guide(x.b), 200, 'late event ignored');
  x = await mk(); await hook('charge.dispute.created', { id: 'd2', payment_intent: x.pi, status: 'warning_needs_response' }); assert.equal(await guide(x.b), 200, 'an inquiry is not a dispute');
  const c = new Browser(); const { id } = await start(c); pay(id); back(sessions.get(id).payment_intent, ['re_4', 'succeeded']); await hook('charge.refunded', { refunded: true, payment_intent: sessions.get(id).payment_intent }); assert.equal((await c.go(`/api/checkout/complete?session_id=${id}`)).status, 410); assert.equal(await guide(c), 302);
  assert.notEqual((await start(c)).id, id, 'after a refund the guide can be bought again');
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
  assert.equal((await b.post('/api/attempt', { state: S, segment: G, v: 'old', ids: f.questions.slice(1).map((q) => q.id).join(','), ...answersFor(page, 10) })).loc.slice(0, 17), '/results/pending/'); assert.match((await b.go('/results/pending/')).body_, /answered 9 of 9/);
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
const DEC = { others: { knowledge: 'required', road: 'required' }, rows: {}, languageList: 'complete', minutes: 'none', expired: { knowledge: 'conditional', road: 'conditional' }, puertoRico: { knowledge: 'unknown', road: 'unknown' }, territory: { knowledge: 'waived', road: 'waived' }, experienced: null, young: null, motorcyclePercent: null, countPublished: true, passPublished: true };
test('sign parts hold sign questions, with pictures first', () => {
  const st = stateFixture({ decisions: DEC }); st.knowledgeTest.sections = [{ name: 'Road signs', questions: 4, passCorrect: 4 }, { name: 'Rules', questions: 10, passCorrect: 7 }]; const e = examSpec({ state: st, def: {} }); assert.deepEqual(e.signTopics, ['signs']); assert.equal(isSign({ topic: 'signals-markings' }, e), false);
  assert.equal(isSign({ topic: 'signals-markings' }, examSpec({ state: { ...st, decisions: { ...DEC, signPart: 'signs-and-signals' } }, def: {} })), true);
  st.knowledgeTest.sections = [{ name: 'Road signs (4 of the 10)', questions: 4, passCorrect: 2 }]; assert.match(examSpec({ state: st, def: {} }).note, /10 questions and you need 8, including at least 2 of the 4 on road signs/);
});
test('versions, clocks and hedges follow the reviewed decisions', () => {
  const spec = (dec, def = {}, over = {}) => { const st = stateFixture({ decisions: { ...DEC, ...dec }, ...over }); return examSpec({ state: st, def }); };
  let e = spec({ young: { maxAge: 20, questions: 12, pass: 10, minutes: 75, where: 'office', published: true } }, { age: 18 }); assert.deepEqual([e.questions, e.minutes], [12, 75]); assert.match(e.note, /aged 20 and under/); assert.equal(spec({ young: { maxAge: 17, questions: 12, pass: 10, minutes: null, where: 'office', published: true } }, { age: 18 }).questions, 10);
  e = spec({ experienced: { who: 'people already licensed', questions: 25, pass: 20, minutes: null } }, { slug: 'new-resident-license-transfer' }); assert.equal(e.questions, 25); assert.match(e.note, /A first license is 10 questions/);
  assert.equal(spec({ passPublished: false }).official, false); assert.match(spec({ countPublished: false }).note, /publishes the pass mark \(80%\) but not the number/); const st = stateFixture({ decisions: { ...DEC, minutes: 'online' } }); st.knowledgeTest.timeLimitMinutes = 60; e = examSpec({ state: st, def: {} }); assert.equal(e.minutes, null); assert.match(e.note, /60-minute limit is for the online version/);
});
test('a motorcycle test keeps the state’s pass rate when only half of it is published', () => {
  const st = stateFixture({ decisions: { ...DEC, motorcyclePercent: 80 } }); st.motorcycle.knowledgeQuestions = null; st.motorcycle.knowledgePass = 16; let e = examSpec({ state: st, def: { exam: 'motorcycle' } }); assert.deepEqual([e.questions, e.pass, e.official], [20, 16, false]);
  st.motorcycle.knowledgePass = null; st.decisions = { ...DEC, motorcyclePercent: 75 }; e = examSpec({ state: st, def: { exam: 'motorcycle' } }); assert.deepEqual([e.questions, e.pass], [25, 19]); st.motorcycle.knowledgeQuestions = 16; assert.match(examSpec({ state: st, def: { exam: 'motorcycle' } }).note, /asks 16 questions/);
});
test('"Waived" is shown only for a firm agreement, and a dossier without one says what is required', async () => {
  const { testsFor, countryVerdict, situationTests } = await import('../lib/verdict.mjs'); const c = { slug: 'de', iso2: 'DE', demonym: 'German', name: 'Germany' }; const at = (status, who = null) => stateFixture({ decisions: { ...DEC, rows: { DE: { status, who } } } });
  assert.deepEqual([testsFor(at('firm'), c).knowledge, testsFor(at('partial'), c).knowledge, testsFor(at('unconfirmed'), c).knowledge], ['waived', 'conditional', 'unknown']);
  assert.match(countryVerdict(at('partial', 'green-card holders'), c), /only for green-card holders/); assert.match(countryVerdict(at('unconfirmed', 'the state does not list it'), c), /not settled: the state does not list it/); assert.match(countryVerdict(at('firm'), { ...c, iso2: 'GB', demonym: 'British', name: 'United Kingdom' }), /no published exchange agreement between Testland and the United Kingdom/);
  const st = stateFixture({ decisions: DEC, foreign: { ...stateFixture().foreign, knowledgeTest: 'conditional', roadTest: 'conditional' } }); assert.equal(testsFor(st, { ...c, iso2: 'GB' }).road, 'required');
  const t = (slug) => situationTests({ state: st, def: { slug, family: 'relocation' } }); assert.equal(t('new-resident-license-transfer').knowledge, 'waived'); assert.equal(t('expired-out-of-state-license').knowledge, 'conditional'); assert.equal(t('us-citizens-returning-from-abroad'), null);
  const bc = stateFixture(); bc.foreign.reciprocity = [{ country: 'Canada (British Columbia)', iso2: 'CA', waives: ['knowledge', 'road'], conditions: 'No other province is covered.', src: ['a'] }]; assert.equal(testsFor(bc, { ...c, iso2: 'CA' }).knowledge, 'conditional');
});
test('a language is called missing only where the state publishes its whole list', async () => {
  const { languageVerdict } = await import('../lib/verdict.mjs'); const def = { languages: [['Arabic']] }; const es = { languages: [['Spanish']] }; const at = (languageList) => stateFixture({ decisions: { ...DEC, languageList } });
  assert.match(languageVerdict(at('complete'), def), /not on Testland’s list/); assert.match(languageVerdict(at('partial'), def), /could not confirm an Arabic knowledge test.*We could confirm English and Spanish/); assert.match(languageVerdict(at('complete'), es), /^Yes\./); assert.match(languageVerdict(at('partial'), es), /is reported/);
});
test('{questions} and {pass} follow the test on the page, and say when a count is only usual', async () => {
  const { fill } = await import('../lib/tokens.mjs'); const text = '{State} asks {questions} questions and needs {pass} correct ({passPercent}).'; const on = (dec, def = {}, kt = {}) => { const st = stateFixture({ decisions: { ...DEC, ...dec } }); Object.assign(st.knowledgeTest, kt); return fill(text, { state: st, def: { slug: 'x', ...def } }); };
  assert.equal(on({}), 'Testland asks 10 questions and needs 8 correct (80%).'); assert.equal(on({ countPublished: false }), 'Testland asks about 10 questions and needs 8 correct (80%).');
  const x = { experienced: { who: 'licensed people', questions: 25, pass: 20, minutes: null, published: true, note: null } }; assert.match(on(x, { slug: 'suspended-license' }), /asks 25 questions and needs 20 correct/); const mixed = stateFixture({ decisions: { ...DEC, ...x } }); const e = examSpec({ state: mixed, def: { slug: 'h1b-and-work-visa', family: 'immigration' } }); assert.equal(e.questions, 10); assert.equal(e.official, false); assert.match(e.note, /25 questions, 20 to pass/);
  assert.equal(on({}, {}, { sections: [{ name: 'Rules', questions: 10, passCorrect: 8 }, { name: 'Signs', questions: 4, passCorrect: 3 }] }), 'Testland asks 10 questions and needs 8 correct (80%). The sign test is separate: 3 of 4.');
  const sep = { sections: [{ name: 'Rules', questions: 10, passCorrect: 8 }, { name: 'Signs', questions: 4, passCorrect: 3 }] }; const ssep = stateFixture({ decisions: { ...DEC, countPublished: false } }); Object.assign(ssep.knowledgeTest, sep); const say = (t, st = ssep) => fill(t, { state: st, def: { slug: 'x' } }); assert.equal(say('You need {pass} of {questions}. Then drive.'), 'You need 8 of 10. The sign test is separate: 3 of 4. Then drive.'); assert.equal(say('{questions} questions, the same {questions} items.'), 'About 10 questions, the same 10 items.'); assert.equal(say('Go. {permit} first, then a {permit}.'), 'Go. Learner permit first, then a learner permit.');
});
test('pages for excused drivers do not walk them through the tests they skip', async () => {
  const { guideModel } = await import('../lib/guide.mjs'); const page = getPage(S, 'leftish-drivers'); const text = (st) => JSON.stringify(guideModel({ ...page, state: st })); const st = stateFixture({ decisions: { ...DEC, rows: { GB: { status: 'firm', who: null } } } }); st.foreign.reciprocity = [{ country: 'Leftland', iso2: 'GB', waives: ['knowledge', 'road'], conditions: null, src: ['a'] }];
  assert.match(text(st), /is normally waived/); assert.ok(!/Vision screening and knowledge test/.test(text(st))); assert.ok(!/Before the road test/.test(text(st))); assert.match(text(stateFixture({ decisions: DEC })), /Vision screening and knowledge test/);
  const { oneEach, forTest } = await import('../lib/guide.mjs'); const q = (x) => ({ q: x, a: 'A' }); assert.equal(oneEach([q('How long after a seizure can I drive in Iowa?'), q('How long after a seizure can you drive?'), q('How much does a seizure report cost?')], 'Iowa').length, 2);
  assert.equal(forTest([q('What is the hardest part of the road test?'), q('Can I swap my license?')], { def: {}, state: { decisions: { noRoadTest: true } } }).length, 1); assert.equal(forTest([q('road test?')], { def: {}, state: {} }).length, 1);
  const none = text(stateFixture({ decisions: { ...DEC, others: { knowledge: 'required', road: 'waived' }, noRoadTest: true } })); assert.match(none, /gives no road test/);
});
test('a state’s own CDL counts replace the national ones', () => {
  const st = stateFixture({ decisions: { ...DEC, cdl: { joint: 'both as one test (70 questions)', 'cdl-airbrakes': { questions: 10, pass: 8, note: 'Ten here.' } } } }); const e = examSpec({ state: st, def: { exam: 'cdl', banks: ['cdl-airbrakes'] } }); assert.deepEqual([e.questions, e.pass, e.note], [10, 8, 'Ten here.']); const m = examSpec({ state: st, def: { exam: 'cdl', banks: ['cdl-general', 'cdl-combination', 'cdl-airbrakes'] } }).note; assert.match(m, /both as one test \(70 questions\) and Air Brakes \(10 questions\)/); assert.ok(!/General Knowledge \(/.test(m));
});
test('where a state gives no road test, a page for someone it may evaluate keeps the practice', async () => {
  const { guideModel } = await import('../lib/guide.mjs'); const page = getPage(S, G); const st = stateFixture({ decisions: { ...DEC, noRoadTest: true } }); const t = (family) => JSON.stringify(guideModel({ ...page, state: st, def: { ...page.def, family } })); assert.match(t('adult'), /Skip anything about one/); assert.match(t('medical'), /can order a driving evaluation/); assert.ok(!/Skip anything about one/.test(t('medical')));
});
test('our own practice lengths are never shown as the usual length, and no question is answered twice', () => {
  const tiles = (p) => renderLanding(p).match(/<dl class="exits">[\s\S]*?<\/dl>/)?.[0] || ''; assert.ok(!renderLanding(getPage(S, 'cdl-class-a')).includes('<dl class="exits"></dl>')); assert.ok(!/Usual length/.test(tiles(getPage(S, 'cdl-class-a')))); const st = stateFixture(); st.motorcycle.knowledgeQuestions = null; st.motorcycle.knowledgePass = null; assert.equal(examSpec({ state: st, def: { exam: 'motorcycle' } }).own, true);
  for (const p of allPages()) { const ld = [...renderLanding(p).matchAll(/"@type":"Question","name":"([^"]+)"/g)].map((m) => m[1]); assert.equal(new Set(ld).size, ld.length, p.path); }
});
test('a guide after a failed part names the part, and every link in it has a target', async () => {
  const { renderGuidePage } = await import('../lib/guide.mjs'); const { computeStats } = await import('../lib/stats.mjs'); const page = getPage(S, G); const form = freeForm(page); const a = (right) => { const g = grade(form.questions, Object.fromEntries(form.questions.map((q, i) => [q.id, i < right ? q.answer : (q.answer + 1) % 4])), form.exam); return { id: 'a', state: S, segment: G, at: '2026-11-28', ...g }; };
  const failed = { ...a(9), pass: false, sections: [{ name: 'Road signs', score: 3, total: 4, need: 4, pass: false }] }; const html = renderGuidePage(page, { stats: computeStats(page, [failed]) }); assert.match(html, /enough in total, but road signs was 3 of 4 and needs 4/); assert.ok(!/-\d+ short/.test(html));
  const all = buildPool(page).questions; const none = { ...a(0), ...grade(all, {}, form.exam), state: S, segment: G, at: '2026-11-28' }; const h2 = renderGuidePage(page, { stats: computeStats(page, [none]) }); for (const m of h2.matchAll(/href="#([a-z0-9-]+)"/g)) assert.ok(h2.includes(`id="${m[1]}"`), `dead link #${m[1]}`);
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
  const other = await hit({ path: `/practice/${S}/${G}/`, headers: { host: 'alias.fly.dev' } }); assert.equal(other.status, 302); assert.equal(other.loc, `https://site.test/practice/${S}/${G}/`);
  assert.equal((await hit({ path: `/practice/${S}/${G}/`, headers: { host: 'site.test:443' } })).status, 200);
  const { config } = await import('../site.config.mjs'); config.trustProxy = 'xff'; const via = (h) => hit({ path: `/practice/${S}/${G}/`, headers: { host: 'app:8080', ...h } });
  assert.equal((await via({ 'x-forwarded-host': 'site.test' })).status, 200, 'a proxy that renames Host'); assert.equal((await via({})).status, 200, 'no way to tell, so no redirect'); assert.equal((await via({ 'x-forwarded-host': 'www.site.test' })).status, 302); config.trustProxy = '';
  let blocked = 0; for (let i = 0; i < 70; i++) if ((await hit({ ...evil, path: '/api/attempt', headers: { ...evil.headers, origin: 'https://site.test', 'fly-client-ip': `1.2.3.${i}`, 'x-forwarded-for': `9.9.9.${i}` } })).status === 429) blocked++; assert.ok(blocked > 0, 'untrusted proxy headers must not reset the limit');
});
test('a Netlify alias sends readers to the real address and takes no forms', async () => {
  const { offSite } = await import('../server/app.mjs'); const at = (m, p, host = 'mysite.netlify.app') => offSite(new Request(`https://${host}${p}`, { method: m }));
  assert.equal(at('GET', '/practice/a/b/', 'site.test'), null); assert.equal(at('GET', '/practice/a/b/?x=1').headers.get('location'), 'https://site.test/practice/a/b/?x=1'); assert.equal(at('POST', '/api/checkout').status, 421); assert.equal(at('POST', '/api/stripe/webhook'), null);
});
test('a burst sends one email, a failed send can be tried again, and one marked test unlocks once', async () => {
  await settle(); const b = new Browser(); await submit(b); const jar = { ...b.jar }; mailDelay = 40; const n0 = mails.length; const rows0 = (await store.list('attempt/')).length;
  const rs = await Promise.all([...Array(12)].map(async (_, i) => { const c = new Browser(); c.jar = { ...jar }; return c.post('/api/unlock', { email: i < 8 ? 'burst@x.co' : `other${i}@x.co` }); })); await settle(); mailDelay = 0;
  assert.ok(rs.every((r) => r.status === 303)); assert.equal(mails.length, n0 + 1); assert.equal((await store.list('attempt/')).length, rows0 + 1); assert.equal((await leads()).filter((l) => /^(burst|other\d+)@x\.co$/.test(l.email)).length, 1);
  await buy(new Browser(), { email: 'slowmail@x.co' }); await settle(); mailDelay = 40; const n1 = mails.length; await Promise.all([...Array(6)].map(() => new Browser().post('/api/restore', { email: 'slowmail@x.co' }))); await settle(); mailDelay = 0; assert.equal(mails.length, n1 + 1);
  await buy(new Browser(), { email: 'retry@x.co' }); await settle(); mailFail = true; await new Browser().post('/api/restore', { email: 'retry@x.co' }); await settle(); mailFail = false; const n2 = mails.length; await new Browser().post('/api/restore', { email: 'retry@x.co' }); await settle(); assert.equal(mails.length, n2 + 1);
});
test('results mail has a daily ceiling, and old unbought attempts are cleared', async () => {
  const { config } = await import('../site.config.mjs'); await settle(); const keep = config.resultsMailsPerDay; config.resultsMailsPerDay = (await store.list('mailday/')).length; const n0 = mails.length; const b = new Browser(); await unlocked(b, { email: 'ceiling@x.co' }); await settle(); assert.equal(mails.length, n0); config.resultsMailsPerDay = keep;
  const old = `attempt/${(Math.floor(Date.now() / 864e5) - 300).toString(16).padStart(8, '0')}-0000-0000-0000-000000000000`; const nu = (await store.list('attempt/'))[0]; await store.set(old, {}); await cleanUp(); assert.equal(await store.get(old), null); assert.ok(await store.get(nu));
});
test('two tests waiting: each gate shows its own, and one email opens both', async () => {
  const b = new Browser(); const one = await submit(b, { right: 9 }); const two = await submit(b, { seg: 'general', right: 2 });
  assert.match((await b.go(one.loc)).body_, new RegExp(getPage(S, G).testName)); const k = one.loc.split('k=')[1]; const r = await b.post('/api/unlock', { k, email: 'both@x.co' }); assert.equal(r.loc, `/results/${k}/`); assert.match((await b.go(r.loc)).body_, /9 \/ 10/);
  const g2 = await b.go(two.loc); assert.match(g2.loc, /^\/results\/[0-9a-f-]{36}\/$/); assert.match((await b.go(g2.loc)).body_, /2 \/ 10/); assert.equal((await b.go('/results/pending/')).status, 303, 'Back to the gate leads to the results');
});
test('a friend’s results link is shown but does not change your guide, unless you say it was yours', async () => {
  const me = new Browser(); const mine = await unlocked(me, { right: 10 }); const friend = new Browser(); await unlocked(friend, { right: 1, email: 'friend@x.co' }); await settle();
  const link = mails.filter((m) => m.to[0] === 'friend@x.co').at(-1).text.match(/https:\/\/site\.test(\/results\S+)/)[1]; const r = await me.go(link); const page = await me.go(r.loc); assert.match(page.body_, /1 \/ 10/); assert.match(page.body_, /This was my test too/);
  await buy(me, { attempt: mine }); let g = await me.go(`/guide/${S}/${G}/`); assert.match(g.body_, /10 of 10/); assert.ok(!/Your attempts/.test(g.body_));
  await me.post('/api/mine', { id: r.loc.match(/[0-9a-f-]{36}/)[0] }); g = await me.go(`/guide/${S}/${G}/`); assert.match(g.body_, /Your attempts/); assert.equal((await new Browser().post('/api/mine', { id: mine })).status, 404);
});
test('a bounced bank debit can be paid again, with or without its webhook', async () => {
  let b = new Browser(); let { id } = await start(b); Object.assign(sessions.get(id), { status: 'complete' }); assert.match((await b.post('/api/checkout', { state: S, segment: G })).loc, /complete\?/, 'still processing'); await hook('checkout.session.async_payment_failed', { id }); assert.notEqual((await start(b)).id, id);
  b = new Browser(); ({ id } = await start(b)); Object.assign(sessions.get(id), { status: 'complete', payment_intent: { id: 'pi_x', status: 'requires_payment_method' } }); assert.equal((await b.go(`/api/checkout/complete?session_id=${id}`)).status, 402); assert.notEqual((await start(b)).id, id);
});
test('refunding the second of two payments points that device to the restore page, not to a third payment', async () => {
  const a = new Browser(); await buy(a, { email: 'two@x.co' }); const b = new Browser(); const two = await buy(b, { email: 'two@x.co' }); const pi = sessions.get(two.id).payment_intent; refunds.set(pi, [{ id: 're', status: 'succeeded', amount: 1499 }]); await hook('charge.refunded', { refunded: true, payment_intent: pi });
  assert.equal(await guide(a), 200); assert.equal((await b.go(`/guide/${S}/${G}/`)).loc, '/restore?dup=1'); assert.equal((await b.post('/api/checkout', { state: S, segment: G })).loc, '/restore?dup=1'); assert.match((await b.go('/restore?dup=1')).body_, /bought this guide twice/);
});
test('losing the Stripe key does not lock out real buyers', async () => {
  const { config } = await import('../site.config.mjs'); const k = config.stripeKey; const b = new Browser(); const { id } = await buy(b); await store.set(`purchase/${id}`, { ...(await store.get(`purchase/${id}`)), livemode: true });
  for (const x of ['', 'oops', 'sk_live_x', 'rk_live_x']) { config.stripeKey = x; assert.equal(await guide(b), 200, x); } config.stripeKey = 'oops'; assert.match((await b.go('/api/health')).body_, /does not look like/); config.stripeKey = k;
});
test('stopping mail stops results mail, and the list never hears of someone who did not join', async () => {
  const { config } = await import('../site.config.mjs'); const heard = []; const srv = http.createServer(async (q, r) => { let t = ''; for await (const c of q) t += c; heard.push(JSON.parse(t)); r.end('{}'); }); await new Promise((r) => srv.listen(0, r)); config.leadsWebhookUrl = `http://127.0.0.1:${srv.address().port}`;
  const b = new Browser(); await unlocked(b, { email: 'nostop@x.co' }); await settle(); const t = mails.filter((m) => m.to[0] === 'nostop@x.co').at(-1).text.match(/\/email\?t=(\S+)/)[1]; await b.post('/api/email', { t, action: 'stop' }); await settle(); assert.equal(heard.length, 0);
  for (const k of await store.list('mail/')) await store.del(k); const n0 = mails.length; await unlocked(new Browser(), { email: 'nostop@x.co' }); await settle(); assert.equal(mails.length, n0);
  await b.post('/api/email', { t, action: 'confirm' }); await b.post('/api/email', { t, action: 'stop' }); await settle(); assert.deepEqual(heard.map((x) => x.confirmed), [true, false]); config.leadsWebhookUrl = ''; srv.close();
});
test('tests taken before or after buying, here or on another device, all reach the purchase and stay', async () => {
  const a = new Browser(); await submit(a, { right: 3 }); const { id } = await buy(a, { email: 'late@x.co' }); await a.post('/api/unlock', { email: 'late@x.co' }); assert.equal((await store.list(`pa/${id}/`)).length, 1); await settle();
  const lap = new Browser(); await unlocked(lap, { right: 6, email: 'lap@x.co' }); const phone = new Browser(); const p = await buy(phone, { email: 'lap@x.co' }); await settle(); const claim = mails.filter((m) => m.to[0] === 'lap@x.co' && /ready/.test(m.subject)).at(-1).text.match(/https:\/\/site\.test(\/api\/restore\S+)/)[1];
  await lap.go(claim); assert.equal((await store.list(`pa/${p.id}/`)).length, 0, 'opening a link copies nothing by itself'); assert.match((await lap.go('/account')).body_, /action="\/api\/attach"/); await lap.post('/api/attach', {}); await lap.post('/api/attach', {}); assert.equal((await store.list(`pa/${p.id}/`)).length, 1); assert.ok(!/api\/attach/.test((await lap.go('/account')).body_)); assert.match((await phone.go(`/guide/${S}/${G}/`)).body_, /6 of 10/);
});
test('on a sensitive page the newest result still counts', async () => {
  const b = new Browser(); const seg = 'suspended-license'; const page = getPage(S, seg); await buy(b, { seg }); const full = buildPool(page).questions.slice(0, 10); await b.go('/api/attempt', { method: 'POST', json: { kind: 'full', state: S, segment: seg, answers: Object.fromEntries(full.map((q) => [q.id, [(q.answer + 1) % 4, q.h]])) } }); await new Promise((r) => setTimeout(r, 5));
  await submit(b, { seg, right: 10 }); assert.match((await b.go(`/guide/${S}/${seg}/`)).body_, /You scored <strong>10 of 10/);
});
test('on a sensitive page, two free tests on one day keep their order for the buyer, here and elsewhere', async () => {
  for (let i = 0; i < 9; i++) { const b = new Browser(); const seg = 'suspended-license'; const first = await unlocked(b, { seg, right: 0, email: `two${i}@x.co` }); const second = (await submit(b, { seg, right: 10 })).loc.match(/[0-9a-f-]{36}/)[0]; const { id } = await start(b, { seg, attempt: [first, second, undefined][i % 3] }); pay(id, `two${i}@x.co`); if (i > 4) await hook('checkout.session.completed', sessions.get(id)); else await b.go(`/api/checkout/complete?session_id=${id}`);
    if (i > 4) { await settle(); await b.go(mails.filter((m) => m.to[0] === `two${i}@x.co` && /ready/.test(m.subject)).at(-1).text.match(/https:\/\/site\.test(\/api\/restore\S+)/)[1]); await b.post('/api/attach', {}); }
 await settle(); assert.match((await b.go(`/guide/${S}/${seg}/`)).body_, /You scored <strong>10 of 10/);
    const claim = mails.filter((m) => m.to[0] === `two${i}@x.co` && /ready/.test(m.subject)).at(-1).text.match(/https:\/\/site\.test(\/api\/restore\S+)/)[1]; const d = new Browser(); await d.go(claim); assert.match((await d.go(`/guide/${S}/${seg}/`)).body_, /You scored <strong>10 of 10/); }
});
test('a write failure never blocks access that was paid for', async () => { const b = new Browser(); const att = await unlocked(b); const { id } = await start(b, { attempt: att }); pay(id, 'full@x.co'); const real = store.set; const radd = store.add; store.set = async (k, v) => { if (k.startsWith('pa/')) throw new Error('ENOSPC'); return real.call(store, k, v); }; store.add = async (k, v) => { if (k.startsWith('pa/')) throw new Error('ENOSPC'); return radd.call(store, k, v); }; assert.equal((await hook('checkout.session.completed', sessions.get(id))).status, 200); const r = await b.go(`/api/checkout/complete?session_id=${id}`); store.set = real; store.add = radd; assert.equal((await store.list(`pa/${id}/`)).length, 0); await hook('checkout.session.completed', sessions.get(id)); assert.equal((await store.list(`pa/${id}/`)).length, 1, 'made up for later'); assert.match(r.loc, /welcome/); assert.equal(await guide(b), 200); });
test('forgetting someone tells the study-tips list, and a kept stop still shows in the export', async () => {
  const { config } = await import('../site.config.mjs'); const heard = []; const srv = http.createServer(async (q, r) => { let t = ''; for await (const c of q) t += c; heard.push(JSON.parse(t)); r.end('{}'); }); await new Promise((r) => srv.listen(0, r)); config.leadsWebhookUrl = `http://127.0.0.1:${srv.address().port}`; const admin = { headers: { authorization: 'Bearer admin-token-123456' } }; const b = new Browser();
  for (const e of ['fa@x.co', 'fb@x.co']) { await unlocked(new Browser(), { email: e, marketing: true }); await settle(); const t = mails.filter((m) => m.to[0] === e).at(-1).text.match(/\/email\?t=(\S+)/)[1]; await b.post('/api/email', { t, action: 'confirm' }); if (e === 'fb@x.co') await b.post('/api/email', { t, action: 'stop' }); await settle(); await b.go(`/api/admin/forget?email=${e}`, { method: 'POST', ...admin }); }
  assert.deepEqual(heard.filter((x) => x.email === 'fa@x.co').map((x) => x.unsubscribed), [false, true]); await unlocked(new Browser(), { email: 'fb@x.co', marketing: true }); await settle(); assert.match((await b.go('/api/admin/leads.csv', admin)).body_.split('\r\n').find((l) => l.includes('fb@x.co')), /"stopped"/); const key = config.resendKey; config.resendKey = ''; await unlocked(new Browser(), { email: 'fc@x.co', marketing: true }); await settle(); const rr = JSON.parse((await b.go('/api/admin/forget?email=fc@x.co', { method: 'POST', ...admin })).body_); config.resendKey = key; assert.ok(rr.studyTipsServiceTold); assert.equal(heard.filter((x) => x.email === 'fc@x.co').at(-1).unsubscribed, true);
  config.leadsWebhookUrl = ''; srv.close(); await unlocked(new Browser(), { email: 'fd@x.co', marketing: true }); await settle(); assert.ok(!('studyTipsServiceTold' in JSON.parse((await b.go('/api/admin/forget?email=fd@x.co', { method: 'POST', ...admin })).body_)), 'nobody was told, so it does not say so');
});
test('what the privacy notice says is deleted, is deleted', async () => {
  await settle(); const day = Math.floor(Date.now() / 864e5); const h = 'f'.repeat(64); const ms = String((day - 300) * 864e5).padStart(13, '0'); await store.set(`lead/${h}/${ms}-x`, { email: 'aged@x.co', test: 'testland/general', score: 3, total: 10, pass: false, asked: true, at: '2026-01-31T10:00:00.000Z' }); await store.set(`mail/2026-01-31/results/${h}/1`, {}); await store.set('lead/ee/private', { email: 'p@x.co', test: '(private)', score: null, total: null, pass: null, asked: false, at: '2026-01' }); await store.set('lead/dd/private', { email: 'q@x.co', test: '(private)', score: null, total: null, pass: null, asked: false, at: new Date().toISOString().slice(0, 7) });
  const del = store.del; store.del = async () => { throw new Error('503'); }; await cleanUp().catch(() => {}); store.del = del; assert.ok((await store.list('mail/')).some((k) => k.includes(h))); await cleanUp(); assert.equal((await store.get('lead/ee/old')).test, null); assert.equal(await store.get('lead/ee/private'), null); assert.ok(await store.get('lead/dd/private')); assert.ok(!(await store.list('mail/')).some((k) => k.includes(h))); assert.deepEqual(await store.get(`lead/${h}/old`), { email: 'aged@x.co', test: null, score: null, total: null, pass: null, asked: true, at: '2026-01' }); assert.equal(await store.get(`lead/${h}/${ms}-x`), null);
  const auth = { method: 'POST', headers: { authorization: 'Bearer admin-token-123456', origin: '' } }; const fb = new Browser(); const fid = await unlocked(fb, { email: 'forget@x.co' }); await settle(); const r = JSON.parse((await new Browser().go('/api/admin/forget?email=forget@x.co', auth)).body_); assert.ok(r.deleted >= 3); assert.equal((await fb.go(`/results/${fid}/`)).status, 404, 'the result goes too'); assert.ok(!(await leads()).some((l) => l.email === 'forget@x.co')); assert.equal((await new Browser().go('/api/admin/forget?email=jane+x@x.co', auth)).status, 200); assert.equal((await new Browser().go('/api/admin/forget?email=forget@x.co', { method: 'POST' })).status, 401);
});
test('an outage does not use up the day’s results mail', async () => {
  const { config } = await import('../site.config.mjs'); await settle(); const keep = config.resultsMailsPerDay; config.resultsMailsPerDay = (await store.list('mailday/')).length + 1; mailFail = true; await unlocked(new Browser(), { email: 'out1@x.co' }); await settle(); mailFail = false; const n0 = mails.length; await unlocked(new Browser(), { email: 'out2@x.co' }); await settle(); assert.equal(mails.length, n0 + 1); config.resultsMailsPerDay = keep;
});
test('a price change starts a new checkout', async () => { const { config } = await import('../site.config.mjs'); const b = new Browser(); const one = await start(b); Object.assign(sessions.get(one.id), { amount_subtotal: 1499 }); config.priceCents = 999; const two = await start(b); config.priceCents = 1499; assert.notEqual(one.id, two.id); });
test('the file store removes emptied folders', async () => { const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-')); const s = fileStore(d); await s.set('mail/day/results/hash/1', {}); await s.del('mail/day/results/hash/1'); assert.ok(!fs.existsSync(path.join(d, 'mail'))); assert.equal(await s.add('a/b', 1), true); assert.equal(await s.add('a/b', 2), false); assert.equal(await s.get('a/b'), 1); await Promise.all([...Array(30)].flatMap((_, i) => [s.set(`x/y/${i % 3}`, i), s.del(`x/y/${(i + 1) % 3}`)])); });
test('without JavaScript, a test updated mid-way keeps its answers', async () => { const b = new Browser(); const page = getPage(S, G); assert.ok((await b.go(`/practice/${S}/${G}/`)).body_.includes('name="ids"')); assert.match((await b.post('/api/attempt', { state: S, segment: G, v: 'old', ...answersFor(page, 10) })).loc, /pending/); });
test('health does not depend on one state being published', async () => { const r = await new Browser().go('/api/health'); assert.equal(r.status, 200, r.body_); });
test('shutdown lets a request in progress finish', async () => {
  const { shutdown } = await import('../server/node.mjs'); const slow = { ...memoryStore(), async get() { await new Promise((r) => setTimeout(r, 150)); return null; } }; const srv = createServer({ store: slow, dist: '/nonexistent' }); await new Promise((r) => srv.listen(0, r));
  const got = fetch(`http://127.0.0.1:${srv.address().port}/api/health`, { headers: { host: 'site.test' } }).then((r) => r.status); await new Promise((r) => setTimeout(r, 40)); await shutdown(srv); assert.equal(await got, 200);
});
test('a server whose pages were built with another price or other states says so', async () => {
  const { buildProblems } = await import('../server/node.mjs'); const { buildInfo } = await import('../lib/buildinfo.mjs'); const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'd-'));
  assert.match(buildProblems(d)[0], /missing/); fs.writeFileSync(path.join(d, 'build.json'), JSON.stringify(buildInfo())); assert.deepEqual(buildProblems(d), []); fs.writeFileSync(path.join(d, 'build.json'), JSON.stringify({ ...buildInfo(), priceCents: 999 })); assert.match(buildProblems(d).join(), /priceCents was 999/);
});
test('articles agree with what follows', async () => {
  const { article, fill } = await import('../lib/tokens.mjs'); for (const x of ['Alabama', 'Ohio', 'MVD', '18', '80', 'instruction permit', 'unrestricted license', 'Indian']) assert.equal(article(x), 'an', x); for (const x of ['Utah', 'DMV', 'UAE', 'Ukrainian', 'Ugandan', '25', '110', 'European', 'one-way', 'uniform']) assert.equal(article(x), 'a', x);
  assert.equal(fill('Get a {State} permit. A {State} test, an {agency} form.', stateFixture({ name: 'Iowa', agency: { ...stateFixture().agency, short: 'DOT' } })), 'Get an Iowa permit. An Iowa test, a DOT form.');
});
test('config refuses to run unsafely', async () => { const { execFileSync } = await import('node:child_process'); const run = (env) => { try { return execFileSync('node', ['-e', "import('./site.config.mjs').then((m) => console.log(JSON.stringify(m.configProblems())))"], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' }); } catch (e) { return String(e.stderr); } }; assert.match(run({ URL: 'https://a.co' }), /SESSION_SECRET/); assert.match(run({ SITE_URL: 'a.co' }), /full address/); assert.match(run({ SITE_URL: 'https://a.co', SESSION_SECRET: 'x'.repeat(32), SITE_NAME: 'petsof' }), /^\[\]/); });
test('vault: round trip, refuses to drop files, protects unsealed edits', async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path'); const { execFileSync } = await import('node:child_process'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'v-')); fs.mkdirSync(path.join(d, 'scripts')); fs.copyFileSync('scripts/vault.mjs', path.join(d, 'scripts/vault.mjs')); fs.mkdirSync(path.join(d, 'content/a'), { recursive: true });
  const w = (f, v) => fs.writeFileSync(path.join(d, 'content', f), v); w('a/1.json', '{"x":"secret words"}'); w('a/2.json', '{"y":2}'); const run = (...a) => { try { return execFileSync('node', ['scripts/vault.mjs', ...a], { cwd: d, env: { PATH: process.env.PATH, CONTENT_KEY: 'ab'.repeat(32) }, encoding: 'utf8', stdio: 'pipe' }); } catch (e) { return `ERR ${e.stderr}`; } };
  assert.match(run('seal'), /sealed 2/); assert.ok(!fs.readFileSync(path.join(d, 'content.vault')).includes('secret')); fs.rmSync(path.join(d, 'content/a/2.json')); assert.match(run('seal'), /refusing to drop 1/); assert.match(run('open'), /not in the vault/); assert.match(run('open', '--force'), /wrote 2/); assert.ok(fs.readdirSync(d).some((f) => f.startsWith('content.bak-')), 'forced opening sets unsealed work aside');
  w('a/new.json', '{"draft":,}'); assert.match(run('open'), /not in the vault/); fs.rmSync(path.join(d, 'content/a/new.json')); w('notes.md', 'x'); assert.match(run('open'), /do not belong there \(notes\.md\)/); fs.rmSync(path.join(d, 'content/notes.md')); w('.DS_Store', 'x'); w('.notes.md', 'mine'); w('a/._1.json', 'junk'); w('a/1.json~', 'old'); assert.match(run('open'), /wrote 2/); assert.ok(fs.existsSync(path.join(d, 'content/.notes.md')) && fs.existsSync(path.join(d, 'content/a/1.json~')), 'personal files are carried over'); assert.ok(!fs.existsSync(path.join(d, 'content/a/._1.json'))); const vf = path.join(d, 'content.vault'); const mine = fs.readFileSync(vf); w('a/1.json', '{"x":"someone else"}'); run('seal'); const theirs = fs.readFileSync(vf); fs.writeFileSync(vf, mine); run('open', '--force'); w('a/2.json', '{"y":3}'); fs.writeFileSync(vf, theirs); assert.match(run('open'), /newer ones/); assert.match(run('seal'), /undo newer work/); assert.match(run('open', '--force'), /wrote 2/); const baks = () => fs.readdirSync(d).filter((f) => f.startsWith('content.bak-')).length;
  w('a/2.json', '{"y":4}'); run('seal'); fs.writeFileSync(vf, theirs); assert.match(run('open'), /newer ones/, 'sealed work that was then replaced is still work'); const b0 = baks(); assert.match(run('open', '--force'), /wrote 2/); assert.equal(baks(), b0 + 1);
  w('a/2.json', '{"y":6}'); run('seal'); assert.match(run('open'), /wrote 2/); fs.writeFileSync(vf, theirs); assert.match(run('open'), /newer ones/, 'opening one’s own sealed work does not make it disposable'); assert.match(run('open', '--force'), /wrote 2/); assert.equal(baks(), b0 + 2); fs.symlinkSync('nowhere', path.join(d, 'content/a/.#1.json')); assert.match(run('open'), /wrote 2/);
  fs.rmSync(path.join(d, 'content/.vault')); w('a/2.json', '{"y":5}'); assert.match(run('seal'), /undo newer work/, 'no stamp, no blind overwrite'); run('open', '--force'); w('a/1.json', '{"x":'); assert.match(run('seal'), /not valid/); assert.match(run('seal', '--wip'), /sealed 2/);
});
