// The few Stripe calls this site makes, over plain HTTPS so it runs anywhere fetch does.
import crypto from 'node:crypto';
import { config } from '../site.config.mjs';

// Without the webhook secret, refunds and abandoned redirects would go unnoticed, so production refuses to sell.
export const stripeReady = () => Boolean(config.stripeKey) && (!config.isProduction || Boolean(config.stripeWebhookSecret));
export const isLiveKey = () => /^(sk|rk)_live_/.test(config.stripeKey);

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
  return call('GET', `/v1/checkout/sessions/${id}`);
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
