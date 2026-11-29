// The free test, the email gate in front of its results, and the results themselves.
import { h, layout, crumbs, list } from './html.mjs';
import { fill } from './tokens.mjs';
import { freeForm } from './mocktest.mjs';
import { guideBox } from './blocks.mjs';
import { guideModel } from './guide.mjs';
import { signAlt } from './signs.mjs';

const trail = (page, last) => [{ label: 'Home', href: '/' }, { label: page.state.name, href: `/${page.state.slug}/` }, ...(page.general ? [] : [{ label: page.label, href: page.path }]), { label: last }];
const base = (page) => `${page.state.slug}/${page.segment.slug}`;

// A plain form that works without JavaScript; practice.js turns it into one question at a time. Answers are never in the page.
export function renderPracticePage(page, { stale = false } = {}) {
  const f = freeForm(page); const e = f.exam;
  return layout({
    title: page.testName, noindex: true, scripts: ['/js/practice.js'],
    body: h`<div class="wrap">${crumbs(trail(page, 'Practice test'))}<div class="test">
<h1>${page.testName}</h1><p class="muted">${f.questions.length} questions, ${Math.min(e.pass, f.questions.length)} to pass${e.minutes ? `, ${e.minutes} minutes` : ''}. ${e.official && !e.sections ? 'Same length and pass mark as the real test.' : e.note}</p>
${stale ? h`<p class="answer" role="alert">This test was updated while you were taking it. Please take the new version.</p>` : ''}
<noscript><p>Answer as many as you like, then use the button at the end.</p></noscript>
<form id="practice" method="post" action="/api/attempt" ${e.minutes ? h`data-minutes="${e.minutes}"` : ''}>
<input type="hidden" name="state" value="${page.state.slug}"><input type="hidden" name="segment" value="${page.segment.slug}"><input type="hidden" name="v" value="${f.version}"><input type="hidden" name="ids" value="${f.questions.map((q) => q.id).join(',')}">
${f.questions.map((q, i) => h`<fieldset class="pq"><legend class="t-q"><span class="pq-n">${i + 1}.</span> ${q.q}</legend>${q.sign ? h`<img class="t-img" src="/images/signs/${q.sign}" alt="${signAlt(q.sign)}" loading="lazy">` : ''}${q.options.map((o, j) => h`<label class="opt"><input type="radio" name="q:${q.id}" value="${j}"><span>${o}</span></label>`)}</fieldset>`)}
<p class="pq-end"><button class="btn yellow" type="submit">Mark my test</button></p></form></div></div>`,
  });
}

export function renderGatePage(page, pending, { bad = false } = {}) {
  return layout({
    title: 'Your test is marked', noindex: true, scripts: ['/js/site.js'],
    body: h`<div class="wrap"><div class="test"><form class="gate" method="post" action="/api/unlock" data-marked="${base(page)}"><input type="hidden" name="k" value="${pending.id}">
<h1>Your test is marked</h1><p>You answered ${pending.answered} of ${pending.total} questions on the ${page.testName}. Enter your email to see your score, whether you passed, and every question you missed.</p>
${bad ? h`<p class="err on" id="email-error" role="alert">That email address does not look right. Please check it.</p>` : ''}
<label for="email">Email</label><div class="row"><input id="email" type="email" name="email" required autocomplete="email" maxlength="254" ${bad ? h`aria-invalid="true" aria-describedby="email-error" autofocus` : ''}><button class="btn yellow" type="submit">Show my results</button></div>
<div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
<label class="check"><input type="checkbox" name="marketing"> <span>Also send me study tips and rule-change alerts. Optional. We email you a link to confirm, and you can stop any time.</span></label>
<p class="small muted">We use your email to give you your results. See the <a href="/privacy/">privacy notice</a>.</p></form></div></div>`,
  });
}

export const bars = (topics) => h`<div>${topics.map((t) => h`<div class="barrow"><span>${t.name}</span><progress class="${t.rate < 0.8 ? 'low' : ''}" max="${t.n}" value="${t.c}">${t.c} of ${t.n}</progress><span class="num">${t.c}/${t.n}</span></div>`)}</div>`;

const FREE_EXPLANATIONS = 3;
const sectionTable = (sections) => (sections ? h`<section><h2>By part</h2><div class="scroll"><table><thead><tr><th>Part</th><th>Score</th><th>Needed</th><th>Result</th></tr></thead><tbody>${sections.map((x) => h`<tr><th scope="row">${x.name}</th><td class="num">${x.score} of ${x.total}</td><td class="num">${x.need || 'no minimum'}</td><td>${x.pass ? 'Pass' : 'Not yet'}</td></tr>`)}</tbody></table></div></section>` : '');
export function renderResultsPage(page, attempt, stats, { owned = false, viewing = false, note = '', freeWhy = new Set() } = {}) {
  let shown = 0; const reveal = (q) => owned || (freeWhy.has(q.id) && shown++ < FREE_EXPLANATIONS);
  const failed = (attempt.sections || []).filter((x) => !x.pass);
  const gap = attempt.need - attempt.score; const S = page.state.name;
  const weak = stats.weak.slice(0, 3); const weakNames = list(weak.map((w) => w.name.toLowerCase()));
  const f = (t) => fill(t, page);
  const mine = (page.country ? page.country.habits : page.segment.mistakes).filter((m) => weak.some((w) => w.topic === m.topic));
  const revealed = new Set(stats.missed.filter((m) => reveal(m.q)).map((m) => m.q.id));
  const rest = stats.missed.length - revealed.size;
  const headline = attempt.pass
    ? (stats.weak.length ? `You passed. Your weak spot is ${weak[0].name.toLowerCase()}.` : 'You passed with nothing wrong.')
    : gap > 0 ? `You missed the pass mark by ${gap} question${gap === 1 ? '' : 's'}.` : `You reached the total but not the ${failed.map((x) => x.name.toLowerCase()).join(' and ')} minimum.`;
  const pitch = attempt.pass
    ? h`<p>This was one test of ${attempt.total}. The real one draws different questions. The guide goes deeper on ${weakNames || 'the rules that change by situation'} and gives you unlimited new tests until you are sure.</p>`
    : h`<p>${weakNames ? `Your weakest ${weak.length > 1 ? 'topics were' : 'topic was'} ${weakNames}. ` : ''}Your guide opens with those rules for ${S}, explains every question you missed${mine.length ? `, and fixes the ${mine.length === 1 ? 'habit' : `${mine.length} habits`} behind them` : ''}. Then retake with new questions as often as you like; the guide updates each time.</p>`;
  return layout({
    title: `Results: ${page.testName}`, noindex: true, scripts: ['/js/site.js'],
    body: h`<div class="wrap">${crumbs(trail(page, 'Your results'))}${viewing ? h`<form class="answer" method="post" action="/api/mine"><input type="hidden" name="id" value="${attempt.id}"><p>You opened these results from an email link. This browser already has its own results or guide for this test, so these are only shown.</p><p><button class="btn ghost" type="submit">This was my test too</button></p></form>` : ''}<div class="res" ${viewing ? '' : h`data-marked="${base(page)}"`}><div class="res-a">
<div class="score ${attempt.pass ? 'pass' : 'fail'}"><strong>${attempt.score} / ${attempt.total}</strong><h1>${headline}</h1><p>You needed ${attempt.need}.</p></div>
${sectionTable(attempt.sections)}<section><h2>By topic</h2>${bars(stats.topics)}</section></div>
<aside class="res-b">${owned
      ? h`<div class="gate"><h2>Your guide is updated</h2><p>It now starts with ${weakNames || 'what to check before test day'}.</p><p><a class="btn" href="/guide/${base(page)}/">Open my guide</a></p><p><a href="/test/${base(page)}/">Take a new test</a></p></div>`
      : guideBox(page, { heading: attempt.pass ? 'Make sure of it' : 'Pass it next time', pitch, attempt: viewing ? undefined : attempt.id, note, weak, compact: true, parts: guideModel(page).length })}</aside>
<div class="res-c">${stats.missed.length ? h`<section><h2>What you missed</h2>${stats.missed.map((m) => h`<div class="q"><p class="stem">${m.q.sign ? h`<img src="/images/signs/${m.q.sign}" alt="${signAlt(m.q.sign)}" width="84" height="84">` : ''}<span>${m.q.q}</span></p><p><strong>Your answer:</strong> ${m.pick == null ? 'left blank' : m.q.options[m.pick]}</p><p><strong>Correct:</strong> ${m.q.options[m.q.answer]}</p>${revealed.has(m.q.id) ? h`<div class="why"><p>${m.q.why}</p></div>` : ''}</div>`)}${!owned && rest > 0 ? h`<p class="muted">Explanations for the other ${rest} are in your guide.</p>` : ''}</section>` : ''}
<p class="cta-row"><a class="btn ghost" href="/practice/${base(page)}/">Retake the same free test</a><a class="btn ghost" href="${page.path}">Back to the overview</a></p>
</div></div></div>`,
  });
}
