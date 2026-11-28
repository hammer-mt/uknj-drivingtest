// Pages rendered by the server that are not guides: the test shell, account, restore and plain messages.
import { h, layout } from './html.mjs';
import { config } from '../site.config.mjs';

export function renderTestPage(page) {
  return layout({
    title: page.testName, noindex: true, scripts: ['/js/test.js'],
    body: h`<div class="wrap"><div id="test-app" class="test" data-state="${page.state.slug}" data-segment="${page.segment.slug}" data-landing="${page.path}"><p>Loading your questions…</p><noscript><p>Retakes need JavaScript.</p></noscript></div></div>`,
  });
}
export function renderAccountPage(rows, retired = 0, loose = 0) {
  return layout({
    title: 'My guides', noindex: true,
    body: h`<div class="wrap"><section class="prose"><h1>My guides</h1>${rows.length
      ? h`<ul class="grid">${rows.map((r) => h`<li><a href="/guide/${r.state}/${r.segment}/">${r.page.guideName}<span>Bought ${r.createdAt.slice(0, 10)}</span></a></li>`)}</ul>`
      : h`<p>No purchases on this device yet.</p>`}
${loose ? h`<form class="answer" method="post" action="/api/attach"><p>This browser has ${loose === 1 ? 'a test result' : `${loose} test results`} that ${loose === 1 ? 'is' : 'are'} not in your guide on other devices.</p><p><button class="btn ghost" type="submit">Add ${loose === 1 ? 'it' : 'them'}</button></p></form>` : ''}${retired ? h`<p>${retired} of your guides ${retired === 1 ? 'has' : 'have'} moved. ${config.supportEmail ? h`Write to <a href="mailto:${config.supportEmail}">${config.supportEmail}</a>` : 'Reply to your receipt'} and we will open ${retired === 1 ? 'it' : 'them'} for you.</p>` : ''}<p><a href="/restore">Restore a purchase made on another device</a></p></section></div>`,
  });
}
export function renderRestorePage({ sent, paid, dup, bad, canEmail }) {
  const contact = config.supportEmail ? h` Write to <a href="mailto:${config.supportEmail}">${config.supportEmail}</a> with your Stripe receipt.` : h` Reply to your Stripe receipt and we will sort it out.`;
  return layout({
    title: 'Restore a purchase', noindex: true,
    body: h`<div class="wrap"><section class="prose"><h1>Restore a purchase</h1>
${paid ? h`<p class="answer">Your payment went through. Because this is a different browser from the one that started it, ${canEmail ? 'open your guide with the link we email you.' : 'we need to send you a link.'}</p>` : ''}
${dup ? h`<p class="answer">You bought this guide twice, and the second payment was refunded. Your first purchase still stands: enter the email you paid with to open it here.</p>` : ''}
${bad ? h`<p class="err on" role="alert">That link has expired or the address was not valid. Request a new one.</p>` : ''}
${sent ? h`<p class="answer">${canEmail ? 'If that address has a purchase, a link is on its way. It works for 30 minutes.' : h`Automatic links are not switched on yet.${contact}`}</p>` : h`<form class="gate" method="post" action="/api/restore"><label for="email">The email you paid with</label><div class="row"><input id="email" type="email" name="email" required autocomplete="email" maxlength="254"><button class="btn" type="submit">Email me a link</button></div></form>`}
<p>Still stuck?${contact}</p></section></div>`,
  });
}
export function renderEmailPage({ token, email, done }) {
  const body = done ? h`<h1>${done === 'yes' ? 'Confirmed' : 'Stopped'}</h1><p>${done === 'yes' ? 'We will send you study tips and rule changes.' : 'We will not email you results or tips again. Receipts and links you ask for still arrive.'}</p>`
    : !token ? h`<h1>Link expired</h1><p>Use the link in a newer email from us.</p>`
    : h`<h1>Emails to ${email}</h1><form class="gate" method="post" action="/api/email"><input type="hidden" name="t" value="${token}"><p>Study tips and rule-change alerts, and copies of your practice test results:</p><div class="cta-row"><button class="btn" type="submit" name="action" value="confirm">Yes, send them</button><button class="btn ghost" type="submit" name="action" value="stop">No, send none</button></div></form>`;
  return layout({ title: 'Email preferences', noindex: true, body: h`<div class="wrap"><section class="prose">${body}</section></div>` });
}
export function renderMessagePage(title, text, href = '/') {
  return layout({ title, noindex: true, body: h`<div class="wrap"><section class="prose"><h1>${title}</h1><p>${text}</p><p><a class="btn" href="${href}">${href === '/' ? 'Go to the home page' : 'Go back'}</a></p></section></div>` });
}
