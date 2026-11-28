import { h } from './html.mjs';
import { priceLabel } from '../site.config.mjs';

export function mistakeItem(m, f) {
  return h`<li><span aria-hidden="true"></span><div><h3>${f(m.title)}</h3><p><span class="lbl">Habit:</span> ${f(m.habit)}</p><p><span class="lbl">Here:</span> ${f(m.reality)}</p><p><span class="lbl">Fix:</span> ${f(m.fix)}</p></div></li>`;
}
export function versusTable(items, country, state) {
  if (!items.length) return null;
  return h`<div class="scroll"><table class="versus"><thead><tr><th scope="col">Topic</th><th scope="col">${country.name}</th><th scope="col">${state.name}</th><th scope="col">The trap</th></tr></thead><tbody>${items.map((c) => h`<tr><th scope="row">${c.title}</th><td data-l="${country.name}">${c.home}</td><td data-l="${state.name}">${c.here}</td><td data-l="The trap">${c.trap || ''}</td></tr>`)}</tbody></table></div>`;
}
export function payBox(page, e, { compact = false, optional = false } = {}) {
  return h`<form class="gate pay" id="test" method="post" action="/api/checkout">
<input type="hidden" name="state" value="${page.state.slug}"><input type="hidden" name="segment" value="${page.segment.slug}">
<h2>${compact ? 'Mock test' : page.testName}</h2>
${optional ? h`<p><strong>You may not need this.</strong> ${optional}</p>` : ''}
<ul class="ticks"><li>${e.official ? `Real format: ${e.questions} questions, ${e.pass} to pass` : `${e.questions}-question practice format`}</li><li>Question pool weighted toward what ${page.segment.plural || page.country.plural} miss</li><li>An explanation for every answer</li><li>Unlimited attempts, one payment</li></ul>
<p><span class="price">${priceLabel()}</span></p><button class="btn yellow" type="submit">Buy the mock test</button>
<p class="small muted">Paid through Stripe. Already bought it? <a href="/restore">Restore your purchase</a>.</p></form>`;
}
export function unlockBox(page, partCount) {
  return h`<form class="gate" id="guide" method="post" action="/api/unlock">
<input type="hidden" name="state" value="${page.state.slug}"><input type="hidden" name="segment" value="${page.segment.slug}">
<h2>Read the full guide, free</h2><p>${partCount} sections written for this situation. Enter your email and it opens right away.</p>
<p class="err" id="email-error" role="alert">That email address does not look right. Please check it.</p>
<label for="email">Email</label><div class="row"><input id="email" type="email" name="email" required autocomplete="email" maxlength="254" aria-describedby="email-error"><button class="btn" type="submit">Open the guide</button></div>
<div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
<label class="check"><input type="checkbox" name="marketing"> <span>Also send me study tips and rule-change alerts. Optional; unsubscribe any time.</span></label>
<p class="small muted">We use your email to give you access. See the <a href="/privacy/">privacy notice</a>.</p></form>`;
}
export function sourceList(page) {
  const s = Object.values(page.state.sources).sort((a, b) => Number(b.official) - Number(a.official));
  const extra = Object.values((page.country || page.segment).sources || {});
  const seen = new Set();
  return h`<ul class="srcs">${[...s, ...extra].filter((x) => !seen.has(x.url) && seen.add(x.url)).map((x) => h`<li><a href="${x.url}" rel="nofollow noopener">${x.title}</a>${x.official ? h` <span class="tag">official</span>` : ''}</li>`)}</ul>`;
}
