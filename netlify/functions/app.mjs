import { createApp } from '../../server/app.mjs';
import { netlifyStore } from '../../server/store.mjs';

export default async (req, context) => {
  const ctx = context.deploy?.context || 'production';
  const store = await netlifyStore(ctx);
  const app = createApp({ store, waitUntil: (p) => context.waitUntil?.(p) });
  return app(req, { ip: context.ip, base: ctx === 'production' ? undefined : new URL(req.url).origin });
};

export const config = { path: ['/practice/*', '/results/*', '/guide/*', '/test/*', '/api/*', '/account', '/account/', '/restore', '/restore/', '/email', '/email/'] };
