// Renders every public page to dist/. Gated guides and tests are never written here; the server renders them on request.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(ROOT, 'content/states'))) {
  const { open } = await import('./vault.mjs');
  console.log(`opened vault: ${open()} files`);
}
const { config } = await import('../site.config.mjs');
const content = await import('../lib/content.mjs');
const pages = await import('../lib/pages.mjs');
const { renderLanding } = await import('../lib/landing.mjs');
const hubs = await import('../lib/hubs.mjs');

fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), DIST, { recursive: true });
const urls = {}; let n = 0; let bytes = 0;
function write(url, html, group) {
  const f = path.join(DIST, url.endsWith('/') ? `${url}index.html` : url);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, html); bytes += html.length;
  if (group) (urls[group] ??= []).push(url);
}
const t0 = Date.now();
const all = [...pages.allPages()];
for (const p of all) { write(p.path, renderLanding(p), p.state.slug); n++; }
for (const s of content.states()) write(`/${s.slug}/`, hubs.renderStateHub(s), 'hubs');
const segSlugs = [...new Set(all.map((p) => p.segment.slug))];
for (const s of segSlugs) write(`/guides/${s}/`, hubs.renderSegmentHub(s), 'hubs');
write('/', hubs.renderHome({ pages: n }), 'hubs');
write('/states/', hubs.renderStates(), 'hubs'); write('/guides/', hubs.renderGuides(), 'hubs');
write('/about/', hubs.renderAbout(), 'hubs'); write('/privacy/', hubs.renderPrivacy(), 'hubs'); write('/terms/', hubs.renderTerms(), 'hubs');
write('404.html'.replace(/^/, '/'), hubs.renderNotFound());

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const lastmod = (g) => { const s = content.state(g); return s ? s.verification.secondPass || s.verification.researched : null; };
for (const [g, list] of Object.entries(urls)) write(`/sitemaps/${g}.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list.map((u) => `<url><loc>${xml(config.siteUrl + u)}</loc>${lastmod(g) ? `<lastmod>${lastmod(g)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
write('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.keys(urls).map((g) => `<sitemap><loc>${config.siteUrl}/sitemaps/${g}.xml</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`);
write('/robots.txt', `User-agent: *\nDisallow: /api/\nDisallow: /test/\nDisallow: /guide/\nDisallow: /account\nDisallow: /restore\n\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
console.log(`${n} guide pages, ${content.states().length} state hubs, ${segSlugs.length} segment hubs, ${(bytes / 1e6).toFixed(0)} MB in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
if (config.isProduction && config.siteUrl.startsWith('http://localhost')) { console.error('SITE_URL is not set'); process.exit(1); }
