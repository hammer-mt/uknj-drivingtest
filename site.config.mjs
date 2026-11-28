// Everything an owner would want to change lives here or in an environment variable. See docs/OPERATIONS.md.
const env = process.env;
const trim = (u) => (u || '').trim().replace(/\/+$/, '');

// Netlify sets URL (and reserves SITE_NAME, which is why the brand has its own name). Set SITE_URL anywhere else.
const siteUrl = trim(env.SITE_URL || env.URL || `http://localhost:${env.PORT || 8080}`);
let parsed;
try { parsed = new URL(siteUrl); } catch { throw new Error(`SITE_URL must be a full address such as https://example.com (got "${siteUrl}")`); }
if (!/^https?:$/.test(parsed.protocol)) throw new Error('SITE_URL must start with https://');
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);

export const config = {
  siteName: env.BRAND_NAME || 'Driving Test Guides',
  siteUrl: parsed.origin,
  supportEmail: env.SUPPORT_EMAIL || '',
  operator: env.OPERATOR_NAME || env.BRAND_NAME || 'Driving Test Guides',
  // What the guide plus unlimited retakes costs. The first practice test is free.
  priceCents: Number(env.GUIDE_PRICE_CENTS || 1499),
  currency: (env.GUIDE_CURRENCY || 'usd').toLowerCase(),
  stripeKey: (env.STRIPE_SECRET_KEY || '').trim(),
  stripeWebhookSecret: (env.STRIPE_WEBHOOK_SECRET || '').trim(),
  stripeApiBase: trim(env.STRIPE_API_BASE || 'https://api.stripe.com'),
  stripeAutomaticTax: env.STRIPE_AUTOMATIC_TAX === 'true',
  // Only needed with a Stripe custom checkout domain.
  checkoutOrigin: trim(env.STRIPE_CHECKOUT_ORIGIN || 'https://checkout.stripe.com'),
  // Resend (or anything that speaks its API) sends results, purchase and restore links.
  resendKey: env.RESEND_API_KEY || '',
  resendApiBase: trim(env.RESEND_API_BASE || 'https://api.resend.com'),
  emailFrom: env.EMAIL_FROM || '',
  // Results emails are a copy of what is already on screen, so they stop first and leave room for purchase and restore links.
  resultsMailsPerDay: Number(env.RESULTS_MAILS_PER_DAY || 1000),
  // Optional: people who asked for emails are also POSTed here (Zapier, Make, your ESP's inbound hook).
  leadsWebhookUrl: env.LEADS_WEBHOOK_URL || '',
  adminToken: env.ADMIN_TOKEN || '',
  sessionSecret: env.SESSION_SECRET || '',
  dataDir: env.DATA_DIR || '.data',
  // "fly" trusts Fly-Client-IP, "xff" trusts the last X-Forwarded-For hop, "" trusts only the socket.
  trustProxy: env.TRUST_PROXY || (env.FLY_APP_NAME ? 'fly' : ''),
  isProduction: !isLocal,
};

// Problems that must stop a production server or build. Returned, not thrown, so every caller can report all of them.
export function configProblems({ serving = true } = {}) {
  const p = [];
  if (!config.isProduction) return p;
  if (serving && config.sessionSecret.length < 32) p.push('SESSION_SECRET must be set to at least 32 random characters');
  if (parsed.protocol !== 'https:') p.push('SITE_URL must be https in production');
  if (!Number.isInteger(config.priceCents) || config.priceCents < 50) p.push('GUIDE_PRICE_CENTS must be a whole number of at least 50');
  let digits = 2; try { digits = new Intl.NumberFormat('en-US', { style: 'currency', currency: config.currency.toUpperCase() }).resolvedOptions().maximumFractionDigits; } catch { digits = -1; }
  if (digits !== 2) p.push('GUIDE_CURRENCY must be a currency with two decimal places, such as usd');
  if (!Number.isInteger(config.resultsMailsPerDay) || config.resultsMailsPerDay < 0) p.push('RESULTS_MAILS_PER_DAY must be a whole number');
  return p;
}

export const csp = () => `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self' ${config.checkoutOrigin}; frame-ancestors 'none'; base-uri 'self'; object-src 'none'`;
export const priceLabel = (cents = config.priceCents, currency = config.currency) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
