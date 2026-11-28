// Index pages: home, states, guides, one hub per state, one hub per segment, and the small print.
import { h, layout, crumbs, crumbsLd, plural } from './html.mjs';
import { config, priceLabel } from '../site.config.mjs';
import * as content from './content.mjs';
import { pagesIn, pagesFor, segmentList, countryList, countryPageSlug, groups, applies, getPage } from './pages.mjs';
import { testsFor } from './verdict.mjs';

const WORD = { required: 'Required', waived: 'Waived', conditional: 'Depends', unknown: 'Ask' };
const groupLinks = (pages) => [
  ...groups().map((g) => ({ ...g, pages: pages.filter((p) => !p.country && p.def.group === g.id) })),
  { id: 'countries', title: 'By country of your current license', pages: pages.filter((p) => p.country) },
].filter((g) => g.pages.length);

function picker() {
  const sts = content.states();
  return h`<form id="picker" class="picker" action="/states/"><div><label for="p-state">Your state</label><select id="p-state" name="state" required><option value="">Choose</option>${sts.map((s) => h`<option value="${s.slug}">${s.name}</option>`)}</select></div>
<div><label for="p-seg">You are</label><select id="p-seg" name="segment" required><option value="">Choose</option>${groups().map((g) => { const d = segmentList().filter((x) => x.group === g.id); return d.length ? h`<optgroup label="${g.title}">${d.map((x) => h`<option value="${x.slug}" data-not="${sts.filter((s) => !applies(x, s)).map((s) => s.slug).join(' ')}">${content.segmentContent(x.slug).label}</option>`)}</optgroup>` : ''; })}<optgroup label="A driver from…">${countryList().map((c) => h`<option value="${countryPageSlug(c)}">${c.name}</option>`)}</optgroup></select></div>
<button class="btn yellow" type="submit">Show my guide</button></form><p id="picker-msg" role="status"></p>`;
}

export function renderHome(counts) {
  const body = h`<div class="wrap"><div class="sign"><span class="sign-tab">ALL 50 STATES + DC</span><div class="sign-in"><div><h1>The driving test guide for your exact situation</h1><p class="lede">A British driver in New Jersey and a 16-year-old in Texas fail for different reasons. Pick your state and who you are.</p></div>${picker()}</div></div>
<section class="prose"><p>${counts.pages.toLocaleString('en-US')} guides: ${content.states().length} jurisdictions, ${segmentList().length} situations and ${countryList().length} countries of origin. Reading a guide takes an email address. The mock test that goes with it is ${priceLabel()}, once.</p></section>
${groups().map((g) => { const d = segmentList().filter((x) => x.group === g.id); return d.length ? h`<section><h2>${g.title}</h2><ul class="grid">${d.map((x) => { const s = content.segmentContent(x.slug); return h`<li><a href="/guides/${x.slug}/">${s.label}<span>${plural(content.states().filter((st) => applies(x, st)).length, 'state')}</span></a></li>`; })}</ul></section>` : ''; })}
<section><h2>Already licensed in another country</h2><ul class="pills">${countryList().map((c) => h`<li><a href="/guides/${countryPageSlug(c)}/">${c.name}</a></li>`)}</ul></section>
<section><h2>By state</h2><ul class="pills">${content.states().map((s) => h`<li><a href="/${s.slug}/">${s.name}</a></li>`)}</ul></section></div>`;
  return layout({ title: `${config.siteName}: every state, every kind of driver`, description: 'Driving test guides and mock tests written for your state and your situation: teens, seniors, new residents, foreign license holders, motorcycle, CDL and more.', path: '/', body, scripts: ['/js/site.js'] });
}
export function renderStates() {
  const trail = [{ label: 'Home', href: '/' }, { label: 'States', href: '/states/' }];
  return layout({ title: 'Driving test guides by state', description: 'Choose your state to see its knowledge test format and every guide and mock test written for it.', path: '/states/', head: crumbsLd(trail), scripts: ['/js/site.js'],
    body: h`<div class="wrap">${crumbs(trail)}<h1>Guides by state</h1><label for="fs" class="small muted">Filter</label><br><input id="fs" class="filter" data-filter="#states" autocomplete="off"><ul class="grid" id="states">${content.states().map((s) => h`<li><a href="/${s.slug}/">${s.name}<span>${s.knowledgeTest.questions} questions, ${s.knowledgeTest.passCorrect} to pass</span></a></li>`)}</ul></div>` });
}
export function renderGuides() {
  const trail = [{ label: 'Home', href: '/' }, { label: 'Guides', href: '/guides/' }];
  return layout({ title: 'Driving test guides by situation', description: 'Every kind of driver we write for: age, immigration status, country, vehicle, health, language and what went wrong last time.', path: '/guides/', head: crumbsLd(trail), scripts: ['/js/site.js'],
    body: h`<div class="wrap">${crumbs(trail)}<h1>Guides by situation</h1><label for="fg" class="small muted">Filter</label><br><input id="fg" class="filter" data-filter=".fgl" autocomplete="off">
${groups().map((g) => { const d = segmentList().filter((x) => x.group === g.id); return d.length ? h`<section data-group><h2>${g.title}</h2><ul class="grid fgl">${d.map((x) => h`<li><a href="/guides/${x.slug}/">${content.segmentContent(x.slug).label}</a></li>`)}</ul></section>` : ''; })}
<section data-group><h2>By country of your current license</h2><ul class="grid fgl">${countryList().map((c) => h`<li><a href="/guides/${countryPageSlug(c)}/">${c.name}</a></li>`)}</ul></section></div>` });
}
export function renderStateHub(s) {
  const pages = pagesIn(s.slug); const trail = [{ label: 'Home', href: '/' }, { label: 'States', href: '/states/' }, { label: s.name, href: `/${s.slug}/` }]; const k = s.knowledgeTest;
  return layout({ title: `${s.name} Driving Test Guides and Mock Tests`, description: `${s.name} ${s.agency.short} tests explained for ${pages.length} situations. Knowledge test: ${k.questions} questions, ${k.passCorrect} to pass.`, path: `/${s.slug}/`, head: crumbsLd(trail), scripts: ['/js/site.js'],
    body: h`<div class="wrap">${crumbs(trail)}<div class="sign"><span class="sign-tab">${s.abbr}</span><div class="sign-in"><div><h1>${s.name} driving test guides</h1><p class="lede">${pages.length} guides built on ${s.agency.name} rules. Find the one that describes you.</p></div><dl class="exits"><div><dt>Questions</dt><dd>${k.questions}</dd></div><div><dt>To pass</dt><dd>${k.passCorrect}</dd></div>${k.timeLimitMinutes ? h`<div><dt>Time</dt><dd>${k.timeLimitMinutes} min</dd></div>` : ''}<div><dt>Agency</dt><dd>${s.agency.short}</dd></div></dl></div></div>
<label for="fh" class="small muted">Filter</label><br><input id="fh" class="filter" data-filter=".fhl" autocomplete="off">
${groupLinks(pages).map((g) => h`<section data-group><h2>${g.title}</h2><ul class="grid fhl">${g.pages.map((p) => h`<li><a href="${p.path}">${p.label}</a></li>`)}</ul></section>`)}
<section><h2>Only in ${s.name}</h2><ul class="watch">${s.quirks.slice(0, 5).map((q) => h`<li><span aria-hidden="true"></span><div><h3>${q.title}</h3><p>${q.detail}</p></div></li>`)}</ul></section></div>` });
}
export function renderSegmentHub(slug) {
  const pages = pagesFor(slug); const p0 = pages[0]; if (!p0) return null;
  const c = p0.country; const label = p0.label; const trail = [{ label: 'Home', href: '/' }, { label: 'Guides', href: '/guides/' }, { label, href: `/guides/${slug}/` }];
  const missing = content.states().filter((s) => !getPage(s.slug, slug));
  const rows = c ? h`<div class="scroll"><table><thead><tr><th>State</th><th>Written test</th><th>Road test</th></tr></thead><tbody>${pages.map((p) => { const t = testsFor(p.state, c); return h`<tr><th scope="row"><a href="${p.path}">${p.state.name}</a></th><td>${WORD[t.knowledge]}</td><td>${WORD[t.road]}</td></tr>`; })}</tbody></table></div>` : h`<ul class="grid">${pages.map((p) => h`<li><a href="${p.path}">${p.state.name}</a></li>`)}</ul>`;
  const title = c ? `Which States Accept a ${c.demonym} Driver’s License?` : `${label}: Driving Test Guide for Every State`;
  return layout({ title, description: c ? `State-by-state table: which tests ${c.plural} must take, and where a ${c.demonym} license can be exchanged without one.` : `${label}: state rules, common mistakes and a mock test for each of ${pages.length} states.`, path: `/guides/${slug}/`, head: crumbsLd(trail),
    body: h`<div class="wrap">${crumbs(trail)}<section class="prose"><h1>${c ? title : label}</h1><p>${c ? c.intro.replace(/\{State\}/g, 'your state').replace(/\{[A-Za-z]+\}/g, 'the state agency') : ''}</p></section>${rows}${missing.length && !c ? h`<p class="muted">Not offered in ${missing.map((s) => s.name).join(', ')}.</p>` : ''}</div>` });
}

const doc = (title, path, description, inner) => layout({ title, path, description, body: h`<div class="wrap"><section class="prose"><h1>${title}</h1>${inner}</section></div>` });
export const renderAbout = () => doc('How we research', '/about/', 'Where the rules on this site come from and how they are checked.', h`<p>Each state has a rule file built from its licensing agency, its driver handbooks and its statutes. A second pass then tries to prove that file wrong before anything is published. Facts that could not be confirmed are left blank instead of guessed.</p><p>Every guide shows the date its rules were checked and links to the official sources. Questions are original; none are copied from a state test.</p><p>Research and drafting are done with AI tools. State rules change without notice, so confirm deadlines, fees and eligibility with the agency before you rely on them.${config.supportEmail ? h` Found a mistake? <a href="mailto:${config.supportEmail}">Tell us</a>.` : ''}</p>`);
export const renderPrivacy = () => doc('Privacy', '/privacy/', 'What we collect and why.', h`<p>${config.operator} runs this site.</p><h2>What we collect</h2><ul><li>Your email, when you open a guide, and which guides you opened. We use it to give you access.</li><li>Whether you ticked the box for study tips. If you did not, we do not send them.</li><li>If you buy a test: the email you gave Stripe, what you bought, and the amount. Card details go to Stripe and never reach us.</li><li>Your test progress, which stays in your browser.</li></ul><h2>Cookies</h2><p>We set sign-in cookies that remember that you opened a guide or bought a test. No advertising or analytics cookies.</p><h2>Who we share it with</h2><p>Stripe (payments), our hosting provider, and our email provider, only to run the service. We do not sell personal information.</p><h2>Your choices</h2><p>You can ask for a copy of your data or ask us to delete it.${config.supportEmail ? h` Write to <a href="mailto:${config.supportEmail}">${config.supportEmail}</a>.` : ''} Visitors in the UK and EU can also complain to their data protection authority.</p><p>This site is for people old enough to apply for a driving credential and is not directed at children under 13.</p>`);
export const renderTerms = () => doc('Terms and refunds', '/terms/', 'The terms for using the guides and buying a mock test.', h`<p>The guides and tests are study material, not legal advice, and we are not a government agency. We cannot promise you will pass.</p><h2>What you buy</h2><p>One payment of ${priceLabel()} gives one person unlimited use of one mock test for as long as we offer it. Do not resell it or republish the questions.</p><h2>Refunds</h2><p>Ask within 14 days of buying and we will refund you. Access ends when the refund is made.</p>`);
export const renderNotFound = () => layout({ title: 'Page not found', noindex: true, body: h`<div class="wrap"><section class="prose"><h1>No page at this address</h1><p><a class="btn" href="/">Find your guide</a></p></section></div>` });
