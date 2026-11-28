import { createApp } from '../../server/app.mjs';
import { netlifyStore } from '../../server/store.mjs';

let store;
export default async (req, context) => {
  store ??= await netlifyStore();
  const app = createApp({ store, waitUntil: (p) => context.waitUntil?.(p) });
  return app(req, { ip: context.ip });
};

export const config = { path: ['/practice/*', '/results/*', '/guide/*', '/test/*', '/api/*', '/account', '/account/', '/restore', '/restore/'] };
