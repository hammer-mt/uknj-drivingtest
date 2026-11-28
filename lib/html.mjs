// Minimal HTML templating. Everything interpolated through h`` is escaped unless wrapped in raw().
import { config } from '../site.config.mjs';

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const part = (v) => (v == null || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(part).join('') : esc(v));
export const h = (strings, ...vals) => raw(strings.reduce((a, s, i) => a + s + (i < vals.length ? part(vals[i]) : ''), ''));

// JSON inside a <script> block: "<" must not be able to close the tag.
export const jsonLd = (obj) => raw(`<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`);

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const list = (items) => (items.length < 2 ? items.join('') : items.length === 2 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

export function layout({ title, description, path, body, head = '', noindex = false, bodyClass = '', scripts = [] }) {
  const canonical = path ? `${config.siteUrl}${path}` : null;
  return '<!doctype html>\n' + h`<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${description ? h`<meta name="description" content="${description}">` : ''}
${noindex ? h`<meta name="robots" content="noindex, nofollow">` : ''}
${canonical && !noindex ? h`<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website"><meta property="og:site_name" content="${config.siteName}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${canonical}">
<meta name="twitter:card" content="summary">` : ''}
<link rel="icon" href="/images/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/overpass.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/site.css">
${head}
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap top-in">
<a class="brand" href="/"><span class="brand-mark" aria-hidden="true"></span>${config.siteName}</a>
<nav aria-label="Main"><a href="/states/">States</a><a href="/guides/">Who it’s for</a><a href="/account">My guides</a></nav>
</div></header>
<main id="main">${body}</main>
<footer class="foot"><div class="wrap foot-in">
<p>Independent study material. Not affiliated with, or endorsed by, any state licensing agency. Rules change; check the official source linked on each page before you rely on it.</p>
<nav aria-label="Footer"><a href="/states/">All states</a><a href="/guides/">All guides</a><a href="/restore">Restore a purchase</a><a href="/about/">How we research</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms and refunds</a></nav>
</div></footer>
${scripts.map((s) => h`<script src="${s}" defer></script>`)}
</body></html>`.s;
}

export function crumbs(items) {
  return h`<nav class="crumbs" aria-label="Breadcrumb"><ol>${items.map((i) => h`<li>${i.href ? h`<a href="${i.href}">${i.label}</a>` : h`<span aria-current="page">${i.label}</span>`}</li>`)}</ol></nav>`;
}
export const crumbsLd = (items) => jsonLd({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map((i, n) => ({ '@type': 'ListItem', position: n + 1, name: i.label, ...(i.href ? { item: config.siteUrl + i.href } : {}) })),
});
