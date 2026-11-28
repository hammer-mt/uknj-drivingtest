import { createApp, offSite } from '../../server/app.mjs';
import { netlifyStore } from '../../server/store.mjs';

export default async (req, context) => {
  const ctx = context.deploy?.context || 'production';
  // <site>.netlify.app and deploy permalinks stay up beside the real domain. Cookies set there would be lost on the way back from Stripe.
  if (ctx === 'production') { const r = offSite(req); if (r) return r; }
  const store = await netlifyStore(ctx);
  const app = createApp({ store, waitUntil: (p) => context.waitUntil?.(p) });
  return app(req, { ip: context.ip, base: ctx === 'production' ? undefined : new URL(req.url).origin });
};

export const config = { path: ['/practice/*', '/results/*', '/guide/*', '/test/*', '/api/*', '/account', '/account/', '/restore', '/restore/', '/email', '/email/'] };
