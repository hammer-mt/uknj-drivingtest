// Renders every public page to dist/. Gated guides and tests are never written here; the server renders them on request.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FINAL = path.join(ROOT, 'dist');
const DIST = path.join(ROOT, 'dist.next');
const { config, configProblems, csp } = await import('../site.config.mjs');
const problems = configProblems({ serving: process.env.NETLIFY === 'true' });
if (process.env.CI || process.env.NETLIFY === 'true') if (!config.isProduction) problems.push('SITE_URL is not set');
if (problems.length) { for (const p of problems) console.error(`config: ${p}`); process.exit(1); }

// Deploys always publish what is in the vault. Anywhere else, unsealed edits win and are announced.
if (!process.env.CONTENT_DIR && fs.existsSync(path.join(ROOT, 'content.vault'))) {
  const v = await import('./vault.mjs');
  if (process.env.NETLIFY === 'true' || !fs.existsSync(path.join(ROOT, 'content'))) console.log(`opened vault: ${v.open({ force: true })} files`);
  else if (v.stamp()?.vault !== v.vaultHash()) { try { console.log(`opened vault: ${v.open()} files`); } catch (e) { console.warn(`using local content/: ${e.message}`); } }
}
const content = await import('../lib/content.mjs');
const pages = await import('../lib/pages.mjs');
const { buildInfo } = await import('../lib/buildinfo.mjs');
const missing = [...content.PUBLISH()].filter((s) => !content.allStateSlugs().includes(s));
if (missing.length) { console.error(`config: PUBLISH_STATES has names that do not exist: ${missing.join(', ')}. Use slugs such as new-jersey.`); process.exit(1); }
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
const segSlugs = [...new Set(all.filter((p) => !p.general).map((p) => p.segment.slug))];
for (const s of segSlugs) write(`/guides/${s}/`, hubs.renderSegmentHub(s), 'hubs');
write('/', hubs.renderHome({ pages: n }), 'hubs');
write('/states/', hubs.renderStates(), 'hubs'); write('/guides/', hubs.renderGuides(), 'hubs');
write('/about/', hubs.renderAbout(), 'hubs'); write('/privacy/', hubs.renderPrivacy(), 'hubs'); write('/terms/', hubs.renderTerms(), 'hubs');
write('404.html'.replace(/^/, '/'), hubs.renderNotFound());

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const lastmod = (g) => { const s = content.state(g); return s ? s.verification.secondPass || s.verification.researched : null; };
for (const [g, list] of Object.entries(urls)) write(`/sitemaps/${g}.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list.map((u) => `<url><loc>${xml(config.siteUrl + u)}</loc>${lastmod(g) ? `<lastmod>${lastmod(g)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
write('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.keys(urls).map((g) => `<sitemap><loc>${config.siteUrl}/sitemaps/${g}.xml</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`);
write('/robots.txt', `User-agent: *\nDisallow: /api/\n\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
console.log(`${n} guide pages, ${segSlugs.length} segment hubs, ${(bytes / 1e6).toFixed(0)} MB in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
// Netlify serves static files itself, so it needs the same headers the app sends.
write('/_headers', `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n  Content-Security-Policy: ${csp()}\n/fonts/*\n  Cache-Control: public, max-age=31536000, immutable\n`);
// Netlify keeps <site>.netlify.app and deploy permalinks up beside the real domain.
const own = process.env.NETLIFY === 'true' && process.env.SITE_NAME ? `${process.env.SITE_NAME}.netlify.app` : null;
if (own && process.env.CONTEXT === 'production' && new URL(config.siteUrl).host !== own) write('/_redirects', `https://${own}/* ${config.siteUrl}/:splat 301!\n`);
write('/build.json', JSON.stringify(buildInfo()));
if (!n) { console.error('no pages were built; is there any second-checked content?'); process.exit(1); }
// Swap the finished site in, so a failed or slow build never takes the running one down.
const old = `${FINAL}.old`;
fs.rmSync(old, { recursive: true, force: true });
if (fs.existsSync(FINAL)) fs.renameSync(FINAL, old);
fs.renameSync(DIST, FINAL);
fs.rmSync(old, { recursive: true, force: true });
const unchecked = content.allStateSlugs().filter((s) => !content.isChecked(s)).length; const held = content.PUBLISH().size ? content.allStateSlugs().length - content.PUBLISH().size : 0;
if (unchecked && process.env.PREVIEW_UNCHECKED !== 'true') console.log(`${unchecked} states are not published because their second check has not happened`);
if (held) console.log(`${held} states are held back by PUBLISH_STATES`);
