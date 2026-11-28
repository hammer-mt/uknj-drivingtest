// The few Stripe calls this site makes, over plain HTTPS so it runs anywhere fetch does.
import crypto from 'node:crypto';
import { config } from '../site.config.mjs';

// Without the webhook secret, refunds and abandoned redirects would go unnoticed, so production refuses to sell.
export const stripeReady = () => Boolean(config.stripeKey) && (!config.isProduction || (Boolean(config.stripeWebhookSecret) && knownKey()));
export const knownKey = () => /^(sk|rk)_(live|test)_/.test(config.stripeKey);
// Purchases made with a test key count only while a test key is in use. Real ones always count, even with no key at all.
export const acceptsTestRows = () => /^(sk|rk)_test_/.test(config.stripeKey);

function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out); else out.append(key, String(v));
  }
  return out;
}
async function call(method, path, body, idempotencyKey) {
  const res = await fetch(`${config.stripeApiBase}${path}`, {
    method,
    headers: { Authorization: `Bearer ${config.stripeKey}`, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
    body: body ? form(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Stripe ${method} ${path.split('/').slice(0, 4).join('/')}: ${res.status} ${json?.error?.message || ''}`);
  return json;
}

// The buyer types their own email on Stripe's page. The address from the results gate is unverified, so it is never passed on.
export function createCheckout({ name, description, state, segment, attempt, successUrl, cancelUrl }) {
  return call('POST', '/v1/checkout/sessions', {
    mode: 'payment',
    line_items: [{ quantity: 1, price_data: { currency: config.currency, unit_amount: config.priceCents, product_data: { name, description } } }],
    metadata: { state, segment, attempt },
    payment_intent_data: { metadata: { state, segment }, description: name },
    client_reference_id: `${state}/${segment}`,
    allow_promotion_codes: true,
    ...(config.stripeAutomaticTax ? { automatic_tax: { enabled: true } } : {}),
    success_url: successUrl,
    cancel_url: cancelUrl,
  }, crypto.randomUUID());
}
export const SESSION_ID = /^cs_[A-Za-z0-9_]{6,200}$/;
export function getCheckout(id) {
  if (!SESSION_ID.test(id)) throw new Error('bad session id');
  return call('GET', `/v1/checkout/sessions/${id}?expand[]=payment_intent`);
}
// So that a checkout nobody should use any more cannot be paid by mistake. Failure is harmless: it may have ended by itself.
export const expireCheckout = (id) => call('POST', `/v1/checkout/sessions/${encodeURIComponent(id)}/expire`).catch(() => null);
// A bank debit that bounced leaves the session "complete" but its payment intent waiting for another method.
export const paymentFailed = (s) => s?.payment_status === 'unpaid' && typeof s.payment_intent === 'object' && ['requires_payment_method', 'canceled'].includes(s.payment_intent?.status);
// Asks Stripe what is true now, so the order in which refund events arrive does not matter.
export async function isFullyRefunded(pi) {
  const id = encodeURIComponent(pi);
  const [intent, refunds] = await Promise.all([call('GET', `/v1/payment_intents/${id}`), call('GET', `/v1/refunds?payment_intent=${id}&limit=100`)]);
  const back = (refunds.data || []).filter((r) => r.status !== 'failed' && r.status !== 'canceled').reduce((t, r) => t + r.amount, 0);
  return intent.amount_received > 0 && back >= intent.amount_received;
}
// https://docs.stripe.com/webhooks#verify-manually
export function verifyWebhook(rawBody, header, secret = config.stripeWebhookSecret, toleranceSeconds = 300) {
  if (!secret || !header) return null;
  const parts = header.split(',').map((p) => p.trim().split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  if (!/^\d+$/.test(t || '') || Math.abs(Date.now() / 1000 - Number(t)) > toleranceSeconds) return null;
  const want = Buffer.from(crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex'));
  const ok = parts.some(([k, v]) => { if (k !== 'v1' || !v) return false; const got = Buffer.from(v); return got.length === want.length && crypto.timingSafeEqual(got, want); });
  if (!ok) return null;
  try { return JSON.parse(rawBody); } catch { return null; }
}
