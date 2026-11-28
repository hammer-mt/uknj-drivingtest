import { h } from './html.mjs';
import { priceLabel } from '../site.config.mjs';

export function mistakeItem(m, f, hot) {
  return h`<li class="${hot ? 'hot' : ''}"><span aria-hidden="true"></span><div><h3>${f(m.title)}${hot ? h` <span class="tag hot">matches your results</span>` : ''}</h3><p><span class="lbl">Habit:</span> ${f(m.habit)}</p><p><span class="lbl">Here:</span> ${f(m.reality)}</p><p><span class="lbl">Fix:</span> ${f(m.fix)}</p></div></li>`;
}
export function versusTable(items, country, state) {
  if (!items.length) return null;
  return h`<div class="scroll"><table class="versus"><thead><tr><th scope="col">Topic</th><th scope="col">${country.name}</th><th scope="col">${state.name}</th><th scope="col">The trap</th></tr></thead><tbody>${items.map((c) => h`<tr><th scope="row">${c.title}</th><td data-l="${country.name}">${c.home}</td><td data-l="${state.name}">${c.here}</td><td data-l="The trap">${c.trap || ''}</td></tr>`)}</tbody></table></div>`;
}
export function guideBox(page, { heading, pitch, attempt, note, weak = [], parts, poolSize, compact = false } = {}) {
  const who = page.general ? `${page.state.name} drivers` : page.segment.plural || page.country.plural;
  const buy = h`<p><span class="price">${priceLabel()}</span> <span class="muted">once</span></p><p><button class="btn yellow" type="submit">Get the guide</button></p>`;
  return h`<form class="gate pay" id="guide" method="post" action="/api/checkout">
<input type="hidden" name="state" value="${page.state.slug}"><input type="hidden" name="segment" value="${page.segment.slug}">${attempt ? h`<input type="hidden" name="attempt" value="${attempt}">` : ''}
<h2>${heading || 'The full guide'}</h2>${compact ? buy : ''}${note ? h`<p><strong>You may not need this.</strong> ${note}</p>` : ''}${pitch || ''}
${weak.length ? h`<p><strong>Your guide starts with:</strong></p><ul>${weak.map((w) => h`<li>${w.name} (missed ${w.n - w.c} of ${w.n})</li>`)}</ul>` : ''}
<ul class="ticks"><li>${parts} sections for ${who}, reordered around your results</li><li>Every missed question explained</li><li>Unlimited retakes${poolSize ? ` from ${poolSize} questions` : ' with new questions'}</li><li>Updates after each retake</li></ul>
${compact ? '' : buy}
<p class="small muted">Paid through Stripe. Refund within 14 days. Already bought it? <a href="/restore">Restore your purchase</a>.</p></form>`;
}
export function testBox(page, e, n) {
  return h`<div class="gate" id="test"><h2>Free practice test</h2><p>${n} questions${e.official ? ', same length and pass mark as the real one' : ''}. ${e.sections || !e.official ? h`${e.note} ` : ''}Weighted toward what ${page.general ? `people miss in ${page.state.name}` : `${page.segment.plural || page.country.plural} miss`}.</p><p><a class="btn yellow" href="/practice/${page.state.slug}/${page.segment.slug}/">Start the test</a></p><p class="small muted">No sign-up to start. We ask for an email to show your results.</p></div>`;
}
export function sourceList(page) {
  const s = Object.values(page.state.sources).sort((a, b) => Number(b.official) - Number(a.official));
  const extra = Object.values((page.country || page.segment).sources || {});
  const seen = new Set();
  return h`<ul class="srcs">${[...s, ...extra].filter((x) => !seen.has(x.url) && seen.add(x.url)).map((x) => h`<li><a href="${x.url}" rel="nofollow noopener">${x.title}</a>${x.official ? h` <span class="tag">official</span>` : ''}</li>`)}</ul>`;
}
