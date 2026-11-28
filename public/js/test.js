/* Paid retakes. Loads the question pool once, then runs in the browser; finished exams are sent back so the guide can update. */
(() => {
  const root = document.getElementById('test-app');
  if (!root) return;
  const { state, segment, landing } = root.dataset;
  const KEY = `dt:${state}/${segment}`;
  let pool; let run = null; let ticker = null;

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.flat().filter((k) => k != null && k !== false));
    return n;
  };
  const read = () => { try { return { stats: {}, history: [], ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { stats: {}, history: [] }; } };
  let mem = read();
  // Merge before writing, so two tabs do not erase each other.
  const save = () => {
    const d = read();
    for (const [k, v] of Object.entries(d.stats)) if (!mem.stats[k] || v.n > mem.stats[k].n) mem.stats[k] = v;
    const seen = new Set(mem.history.map((x) => x.at)); mem.history = [...mem.history, ...d.history.filter((x) => !seen.has(x.at))].sort((a, b) => a.at - b.at).slice(-50);
    try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* private window: carry on without history */ }
  };
  const TOPIC = { signs: 'Signs', 'signals-markings': 'Signals and markings', 'right-of-way': 'Right of way', speed: 'Speed', parking: 'Parking', 'turns-lanes': 'Turns and lanes', 'sharing-road': 'Sharing the road', 'school-emergency': 'School buses and emergency vehicles', 'alcohol-drugs': 'Alcohol and drugs', 'phones-belts-kids': 'Phones, belts and child seats', 'night-weather': 'Night and weather', highway: 'Freeways', 'licensing-law': 'License law', gdl: 'Graduated licensing', 'points-penalties': 'Points and penalties', 'vehicle-crash': 'Vehicle and crashes', 'state-quirks': 'State quirks', 'seniors-medical': 'Health and aging', 'documents-process': 'Process and paperwork', motorcycle: 'Motorcycle', moped: 'Moped', 'cdl-general': 'CDL general', 'cdl-airbrakes': 'Air brakes', 'cdl-combination': 'Combination', 'cdl-hazmat': 'Hazmat', 'cdl-passenger': 'Passenger', 'cdl-schoolbus': 'School bus', 'cdl-tanker': 'Tank', 'cdl-doubles': 'Doubles and triples', 'cdl-pretrip': 'Pre-trip and skills', 'cdl-state': 'State CDL rules', 'rv-heavy': 'RV and towing', 'for-hire': 'Driving for hire' };
  const isSign = (q) => (pool.exam.signTopics || ['signs']).includes(q.topic);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const missed = () => pool.questions.filter((q) => mem.stats[q.id] && !mem.stats[q.id].l);

  // Weighted draw without replacement. Unseen and previously missed questions come up more.
  const draw = (list, n) => list.map((q) => { const s = mem.stats[q.id]; const boost = !s ? 1.8 : s.l ? 0.4 : 2; return [Math.pow(Math.random(), 1 / Math.max(0.01, q.w * boost)), q]; }).sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, n)).map((x) => x[1]);
  function drawMix(n, list) {
    const picked = []; const have = new Set(); const take = (qs) => qs.forEach((q) => { if (!have.has(q.id)) { have.add(q.id); picked.push(q); } });
    for (const g of ['you', 'law', 'core']) take(draw(list.filter((q) => q.g === g), Math.round(n * pool.mix[g])));
    if (picked.length < n) take(draw(list.filter((q) => !have.has(q.id)), n - picked.length));
    return picked.slice(0, n);
  }
  function drawExam() {
    const e = pool.exam;
    if (!e.sections) return shuffle(drawMix(Math.min(e.questions, pool.questions.length), pool.questions));
    const n = e.sections.filter((s) => s.kind === 'signs').reduce((t, s) => t + s.questions, 0);
    // Pictures first in the sign part, as on the real one.
    const signs = pool.questions.filter(isSign); const part = draw(signs.filter((q) => q.sign), n); part.push(...draw(signs.filter((q) => !q.sign), n - part.length));
    return [...shuffle(part), ...shuffle(drawMix(e.questions - part.length, pool.questions.filter((q) => !isSign(q))))];
  }
  const prep = (q) => { const order = shuffle(q.options.map((_, i) => i)); return { q, order, options: order.map((i) => q.options[i]), right: order.indexOf(q.answer), pick: null, flag: false }; };
  function remember(item) {
    if (item.pick == null) return;
    const s = mem.stats[item.q.id] || { n: 0, c: 0 };
    s.n++; const ok = item.pick === item.right; if (ok) s.c++; s.l = ok ? 1 : 0;
    mem.stats[item.q.id] = s;
  }
  function show(...nodes) { root.replaceChildren(...nodes.flat().filter(Boolean)); const f = root.querySelector('[data-focus]'); if (f) f.focus({ preventScroll: true }); window.scrollTo(0, 0); }

  function home(flash) {
    stop(); run = null;
    const e = pool.exam; const wrong = missed(); const seen = pool.questions.filter((q) => mem.stats[q.id]).length; const you = pool.questions.filter((q) => q.g === 'you');
    const mode = (title, text, label, fn, disabled) => el('div', { class: 'mode' }, el('h2', {}, title), el('p', {}, text), el('button', { class: 'btn', type: 'button', onclick: fn, disabled }, label));
    const topics = [...new Set(pool.questions.map((q) => q.topic))].sort((a, b) => (TOPIC[a] || a).localeCompare(TOPIC[b] || b));
    const sel = el('select', { id: 'topic', class: 'filter' }, topics.map((t) => el('option', { value: t }, `${TOPIC[t] || t} (${pool.questions.filter((q) => q.topic === t).length})`)));
    show(
      el('h1', { tabindex: '-1', 'data-focus': true }, pool.title),
      flash ? el('p', { class: 'answer', role: 'status' }, flash) : null,
      el('p', {}, `${e.note} Your pool has ${pool.questions.length} questions, ${you.length} of them written for your situation.`),
      el('div', { class: 'modes' },
        mode('Exam', `${e.questions} questions, ${e.pass} to pass${e.sections ? ', with a minimum in each part' : ''}${e.minutes ? `, ${e.minutes} minutes` : ''}. No feedback until the end. Updates your guide.`, 'Start exam', () => start('exam')),
        mode('Your traps', 'Only the questions people like you miss, with an explanation after each answer.', 'Start drill', () => start('drill'), !you.length),
        mode('Fix mistakes', wrong.length ? `${wrong.length} questions you got wrong last time, including on your free test.` : 'Nothing to fix yet.', 'Review mistakes', () => start('missed'), !wrong.length),
        mode('Study everything', 'Work through the whole pool, unseen questions first.', 'Study', () => start('study'))),
      el('div', { class: 'panel' }, el('label', { for: 'topic' }, el('strong', {}, 'Drill one topic')), el('br'), sel, ' ', el('button', { class: 'btn', type: 'button', onclick: () => start('topic', sel.value) }, 'Start')),
      el('p', { class: 'muted' }, `Seen ${seen} of ${pool.questions.length}.`),
      mem.history.length ? el('div', { class: 'panel' }, el('h2', {}, 'Recent exams on this device'), el('ul', {}, mem.history.slice(-5).reverse().map((r) => el('li', {}, `${new Date(r.at).toLocaleDateString()}: ${r.score} of ${r.total}, ${r.pass ? 'pass' : 'not yet'}`)))) : null,
      el('p', {}, el('a', { href: `/guide/${state}/${segment}/` }, 'Open my guide'), ' · ', el('button', { class: 'btn ghost', type: 'button', onclick: () => { if (confirm('Clear your progress on this device?')) { mem = { stats: {}, history: [] }; try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } home(); } } }, 'Clear progress on this device')));
  }

  function start(mode, topic) {
    const e = pool.exam; let qs;
    if (mode === 'exam') qs = drawExam();
    else if (mode === 'drill') qs = draw(pool.questions.filter((q) => q.g === 'you'), 20);
    else if (mode === 'topic') qs = draw(pool.questions.filter((q) => q.topic === topic), 20);
    else if (mode === 'missed') qs = shuffle(missed());
    else { const un = pool.questions.filter((q) => !mem.stats[q.id]); qs = un.length ? shuffle(un) : shuffle([...pool.questions]); }
    if (!qs.length) return home(mode === 'missed' ? 'Nothing left to fix. Take an exam to find the next gap.' : 'No questions on that yet.');
    run = { mode, topic, items: qs.map(prep), i: 0, end: mode === 'exam' && e.minutes ? Date.now() + e.minutes * 60000 : null, said: new Set() };
    if (run.end) ticker = setInterval(tick, 500);
    question();
  }
  function stop() { if (ticker) clearInterval(ticker); ticker = null; }
  function tick() {
    if (!run?.end) return stop();
    const left = Math.max(0, Math.ceil((run.end - Date.now()) / 1000));
    const t = document.getElementById('t-time'); if (t) { t.textContent = fmt(left); t.classList.toggle('low', left < 300); }
    for (const [at, msg] of [[300, 'Five minutes left.'], [60, 'One minute left.']]) if (left <= at && left > 0 && !run.said.has(at)) { run.said.add(at); const l = document.getElementById('t-live'); if (l) l.textContent = msg; }
    if (left === 0) { stop(); if (confirm('Time is up. On the real test you would stop here. Mark it now? Choose Cancel to keep going without a clock.')) finish(); else { run.end = null; if (t) t.textContent = ''; } }
  }

  // Builds the question once. Choosing an answer updates it in place, so focus and scroll stay where the reader is.
  function question() {
    const it = run.items[run.i]; const exam = run.mode === 'exam'; const last = run.i === run.items.length - 1;
    const bar = el('i'); bar.style.width = `${Math.round(100 * (run.i + 1) / run.items.length)}%`;
    const why = el('div', { role: 'status', 'aria-live': 'polite' });
    const next = last
      ? el('button', { class: 'btn yellow', type: 'button', onclick: () => { const blank = run.items.filter((x) => x.pick == null).length; if (exam && blank && !confirm(`${blank} unanswered. Submit anyway?`)) return; finish(); } }, exam ? 'Submit exam' : 'Finish')
      : el('button', { class: 'btn', type: 'button', onclick: () => { run.i++; question(); } }, 'Next');
    const buttons = it.options.map((o, i) => el('button', { type: 'button', class: 'opt', onclick: () => choose(i) }, el('b', { 'aria-hidden': 'true' }, 'ABCD'[i]), el('span', {}, o)));
    const flag = exam ? el('button', { class: 'btn ghost', type: 'button', onclick: () => { it.flag = !it.flag; paint(); } }) : null;
    const map = exam ? el('div', { class: 't-map', 'aria-label': 'Jump to question' }, run.items.map((x, i) => el('button', { type: 'button', onclick: () => { run.i = i; question(); } }, String(i + 1)))) : null;
    function choose(i) {
      if (!exam && it.pick != null) return;
      it.pick = i;
      if (!exam) { remember(it); save(); why.replaceChildren(el('div', { class: 'why' }, el('p', {}, el('strong', {}, i === it.right ? 'Right. ' : `Not quite. The answer is: ${it.options[it.right]}. `), it.q.why))); }
      paint();
    }
    function paint() {
      const reveal = !exam && it.pick != null;
      buttons.forEach((b, i) => { b.setAttribute('aria-pressed', String(it.pick === i)); b.classList.toggle('right', reveal && i === it.right); b.classList.toggle('wrong', reveal && i === it.pick && i !== it.right); b.setAttribute('aria-disabled', String(reveal)); });
      next.disabled = !exam && it.pick == null;
      if (flag) { flag.textContent = it.flag ? 'Unflag' : 'Flag'; flag.setAttribute('aria-pressed', String(it.flag)); }
      if (map) [...map.children].forEach((b, i) => { const x = run.items[i]; b.className = `${x.pick != null ? 'done' : ''}${x.flag ? ' flag' : ''}${i === run.i ? ' cur' : ''}`; b.setAttribute('aria-label', `Question ${i + 1}${x.pick != null ? ', answered' : ''}${x.flag ? ', flagged' : ''}`); });
    }
    const opts = el('div', { class: 'opts', role: 'group', 'aria-labelledby': 't-q' }, buttons);
    // Letter and number keys work only while focus is on an answer.
    opts.addEventListener('keydown', (ev) => { if (ev.metaKey || ev.ctrlKey || ev.altKey) return; const i = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 }[ev.key.toLowerCase()]; if (i != null && buttons[i]) { buttons[i].focus(); choose(i); } });
    show(
      el('div', { class: 't-bar' }, el('span', {}, `Question ${run.i + 1} of ${run.items.length} `, it.q.g === 'you' && !exam ? el('span', { class: 'tag' }, 'your trap') : null), run.end ? el('span', { id: 't-time', class: 't-time' }, fmt(Math.max(0, Math.ceil((run.end - Date.now()) / 1000)))) : null, el('button', { class: 'btn ghost', type: 'button', onclick: () => { if (!exam || confirm('Leave this exam? Your answers will not be scored.')) home(); } }, 'Leave')),
      el('div', { id: 't-live', class: 'sr', 'aria-live': 'polite' }),
      el('div', { class: 't-prog', 'aria-hidden': 'true' }, bar),
      it.q.sign ? el('img', { class: 't-img', src: `/images/signs/${it.q.sign}`, alt: it.q.alt || 'Road sign shown in the question' }) : null,
      el('h1', { class: 't-q', id: 't-q', tabindex: '-1', 'data-focus': true }, it.q.q), opts, why,
      el('div', { class: 't-nav' }, el('button', { class: 'btn ghost', type: 'button', disabled: run.i === 0, onclick: () => { run.i--; question(); } }, 'Back'), flag, next), map);
    if (!exam && it.pick != null) why.replaceChildren(el('div', { class: 'why' }, el('p', {}, it.q.why)));
    paint();
  }

  function finish() {
    stop();
    const exam = run.mode === 'exam'; const e = pool.exam; const total = run.items.length; const score = run.items.filter((x) => x.pick === x.right).length;
    const need = Math.min(total, Math.ceil(e.pass * total / e.questions));
    const parts = exam && e.sections ? e.sections.map((s) => { const xs = run.items.filter((x) => (s.kind === 'signs') === isSign(x.q)); const c = xs.filter((x) => x.pick === x.right).length; const n = s.pass == null ? 0 : Math.min(xs.length, Math.ceil(s.pass * xs.length / s.questions)); return { name: s.name, c, n: xs.length, need: n, pass: c >= n }; }) : [];
    const pass = score >= need && parts.every((x) => x.pass);
    // Full exams go back to the server so the guide can rearrange itself. Drills stay in the browser.
    const note = el('p', { class: 'answer', role: 'status' }, exam ? 'Updating your guide…' : 'Drills do not change your guide. Take an exam to update it.');
    if (exam) {
      const answers = {}; run.items.forEach((x) => { answers[x.q.id] = [x.pick == null ? null : x.order[x.pick], x.q.h]; });
      const send = () => fetch('/api/attempt', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'full', state, segment, answers }) })
        .then((r) => { if (!r.ok) throw new Error(r.status); note.replaceChildren('Your guide has been rearranged around this result. ', el('a', { href: `/guide/${state}/${segment}/` }, 'Open it')); })
        .catch(() => note.replaceChildren('We could not save this result to your guide. Your score below is still correct. ', el('button', { class: 'btn ghost', type: 'button', onclick: send }, 'Try again')));
      send();
      run.items.forEach(remember); mem.history.push({ at: Date.now(), score, total, pass }); save();
    }
    const topics = {};
    run.items.forEach((x) => { const t = (topics[x.q.topic] ??= { n: 0, c: 0 }); t.n++; if (x.pick === x.right) t.c++; });
    const wrong = run.items.filter((x) => x.pick !== x.right); const { mode, topic } = run;
    const short = parts.filter((x) => !x.pass).map((x) => x.name);
    show(
      el('div', { class: `score ${exam ? (pass ? 'pass' : 'fail') : ''}` }, el('strong', {}, `${score} / ${total}`), el('h1', { tabindex: '-1', 'data-focus': true }, exam ? (pass ? 'You would have passed.' : score < need ? `Not yet: you need ${need}.` : `Not yet: ${short.join(' and ')} is below its minimum.`) : 'Done.'), parts.length ? el('p', {}, parts.map((x) => `${x.name}: ${x.c} of ${x.n}${x.need ? ` (need ${x.need})` : ''}`).join('. ')) : null),
      note,
      el('h2', {}, 'By topic'),
      el('div', {}, Object.entries(topics).sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n).map(([t, v]) => el('div', { class: 'barrow' }, el('span', {}, TOPIC[t] || t), el('progress', { class: v.c / v.n < 0.8 ? 'low' : '', max: String(v.n), value: String(v.c) }), el('span', { class: 'num' }, `${v.c}/${v.n}`)))),
      wrong.length ? el('h2', {}, 'What you missed') : null,
      wrong.map((x) => el('div', { class: 'q' }, x.q.sign ? el('img', { class: 't-img', src: `/images/signs/${x.q.sign}`, alt: x.q.alt || 'Road sign' }) : null, el('p', { class: 'stem' }, x.q.q), el('p', {}, el('strong', {}, 'Your answer: '), x.pick == null ? 'blank' : x.options[x.pick]), el('p', {}, el('strong', {}, 'Correct: '), x.options[x.right]), el('div', { class: 'why' }, el('p', {}, x.q.why)))),
      el('div', { class: 't-nav' }, el('button', { class: 'btn', type: 'button', onclick: () => start(mode, topic) }, 'Go again'), el('button', { class: 'btn ghost', type: 'button', onclick: () => home() }, 'All modes')));
  }

  fetch(`/api/test/${state}/${segment}`, { credentials: 'same-origin' }).then(async (r) => {
    if (r.status === 402) { location.href = `${landing}#guide`; return; }
    if (!r.ok) throw new Error(r.status);
    pool = await r.json();
    const known = new Set(pool.questions.map((q) => q.id)); for (const k of Object.keys(mem.stats)) if (!known.has(k)) delete mem.stats[k];
    // Start from what the guide knows: the free test and exams taken on other devices.
    const bad = new Set(pool.missed); for (const id of pool.seen) if (known.has(id) && !mem.stats[id]) mem.stats[id] = { n: 1, c: bad.has(id) ? 0 : 1, l: bad.has(id) ? 0 : 1 };
    const topic = new URLSearchParams(location.search).get('topic');
    if (topic && TOPIC[topic]) { history.replaceState(null, '', location.pathname); start('topic', topic); } else home();
  }).catch(() => show(el('h1', {}, 'The test did not load'), el('p', {}, 'Check your connection and reload the page. Your purchase is safe.')));
})();
