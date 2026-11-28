// Everything an owner would want to change lives here or in an environment variable.
const env = process.env;
const trim = (u) => (u || '').replace(/\/+$/, '');

export const config = {
  siteName: env.SITE_NAME || 'Driving Test Guides',
  // Netlify sets URL at build time and in functions. Set SITE_URL anywhere else.
  siteUrl: trim(env.SITE_URL || env.URL || 'http://localhost:8080'),
  supportEmail: env.SUPPORT_EMAIL || '',
  operator: env.OPERATOR_NAME || env.SITE_NAME || 'Driving Test Guides',
  // What the guide plus unlimited retakes costs. The first practice test is free.
  priceCents: Number(env.GUIDE_PRICE_CENTS || 1499),
  currency: (env.GUIDE_CURRENCY || 'usd').toLowerCase(),
  // Optional: charge against a fixed Stripe Price instead of an inline amount.
  stripePriceId: env.STRIPE_PRICE_ID || '',
  stripeKey: env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
  stripeApiBase: trim(env.STRIPE_API_BASE || 'https://api.stripe.com'),
  stripeAutomaticTax: env.STRIPE_AUTOMATIC_TAX === 'true',
  // Optional: Resend (or anything that speaks its API) sends guide links and purchase-restore links.
  resendKey: env.RESEND_API_KEY || '',
  resendApiBase: trim(env.RESEND_API_BASE || 'https://api.resend.com'),
  emailFrom: env.EMAIL_FROM || '',
  // Optional: every captured lead is also POSTed here (Zapier, Make, your ESP's inbound hook).
  leadsWebhookUrl: env.LEADS_WEBHOOK_URL || '',
  adminToken: env.ADMIN_TOKEN || '',
  sessionSecret: env.SESSION_SECRET || '',
  dataDir: env.DATA_DIR || '.data',
  isProduction: env.NODE_ENV === 'production' || env.NETLIFY === 'true' || Boolean(env.FLY_APP_NAME),
};

export const priceLabel = (cents = config.priceCents, currency = config.currency) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
