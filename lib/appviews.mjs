// Pages rendered by the server that are not guides: the test shell, account, restore and plain messages.
import { h, layout } from './html.mjs';
import { config } from '../site.config.mjs';

export function renderTestPage(page) {
  return layout({
    title: page.testName, noindex: true, scripts: ['/js/test.js'],
    body: h`<div class="wrap"><div id="test-app" class="test" data-state="${page.state.slug}" data-segment="${page.segment.slug}" data-landing="${page.path}"><p>Loading your questions…</p><noscript><p>The mock test needs JavaScript.</p></noscript></div></div>`,
  });
}
export function renderAccountPage(rows) {
  return layout({
    title: 'My tests', noindex: true,
    body: h`<div class="wrap"><section class="prose"><h1>My tests</h1>${rows.length
      ? h`<ul class="grid">${rows.map((r) => h`<li><a href="/test/${r.state}/${r.segment}/">${r.page.testName}<span>Bought ${r.createdAt.slice(0, 10)}</span></a></li>`)}</ul>`
      : h`<p>No purchases on this device yet.</p>`}
<p><a href="/restore">Restore a purchase made on another device</a></p></section></div>`,
  });
}
export function renderRestorePage({ sent, paid, bad, canEmail }) {
  const contact = config.supportEmail ? h` Write to <a href="mailto:${config.supportEmail}">${config.supportEmail}</a> with your Stripe receipt.` : h` Reply to your Stripe receipt and we will sort it out.`;
  return layout({
    title: 'Restore a purchase', noindex: true,
    body: h`<div class="wrap"><section class="prose"><h1>Restore a purchase</h1>
${paid ? h`<p class="answer">Your payment went through. Because this is a different browser from the one that started it, open your test with a link we email to you.</p>` : ''}
${bad ? h`<p class="err on" role="alert">That link has expired or the address was not valid. Request a new one.</p>` : ''}
${sent ? h`<p class="answer">${canEmail ? 'If that address has a purchase, a link is on its way. It works for 30 minutes.' : h`Automatic links are not switched on yet.${contact}`}</p>` : h`<form class="gate" method="post" action="/api/restore"><label for="email">The email you paid with</label><div class="row"><input id="email" type="email" name="email" required autocomplete="email" maxlength="254"><button class="btn" type="submit">Email me a link</button></div></form>`}
<p>Still stuck?${contact}</p></section></div>`,
  });
}
export function renderMessagePage(title, text, href = '/') {
  return layout({ title, noindex: true, body: h`<div class="wrap"><section class="prose"><h1>${title}</h1><p>${text}</p><p><a class="btn" href="${href}">${href === '/' ? 'Go to the home page' : 'Go back'}</a></p></section></div>` });
}
