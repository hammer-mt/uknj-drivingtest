/* Mock test. Loads the paid question pool once, then runs entirely in the browser. */
(() => {
  const root = document.getElementById('test-app');
  if (!root) return;
  const { state, segment, landing } = root.dataset;
  const KEY = `dt:${state}/${segment}`;
  let pool, byId, run = null, ticker = null;

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.flat().filter((k) => k != null && k !== false));
    return n;
  };
  const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private window: carry on without history */ } };
  const load = () => { try { return { stats: {}, history: [], ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { stats: {}, history: [] }; } };
  let mem = load();
  const TOPIC = { signs: 'Signs', 'signals-markings': 'Signals and markings', 'right-of-way': 'Right of way', speed: 'Speed', parking: 'Parking', 'turns-lanes': 'Turns and lanes', 'sharing-road': 'Sharing the road', 'school-emergency': 'School buses and emergency vehicles', 'alcohol-drugs': 'Alcohol and drugs', 'phones-belts-kids': 'Phones, belts and child seats', 'night-weather': 'Night and weather', highway: 'Freeways', 'licensing-law': 'License law', gdl: 'Graduated licensing', 'points-penalties': 'Points and penalties', 'vehicle-crash': 'Vehicle and crashes', 'state-quirks': 'State quirks', 'seniors-medical': 'Health and aging', 'documents-process': 'Process and paperwork', motorcycle: 'Motorcycle', moped: 'Moped', 'cdl-general': 'CDL general', 'cdl-airbrakes': 'Air brakes', 'cdl-combination': 'Combination', 'cdl-hazmat': 'Hazmat', 'cdl-passenger': 'Passenger', 'cdl-schoolbus': 'School bus', 'cdl-tanker': 'Tank', 'cdl-doubles': 'Doubles and triples', 'cdl-pretrip': 'Pre-trip and skills', 'cdl-state': 'State CDL rules', 'rv-heavy': 'RV and towing', 'for-hire': 'Driving for hire' };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // Weighted draw without replacement. Unseen and previously missed questions come up more.
  function draw(list, n) {
    return list.map((q) => {
      const s = mem.stats[q.id];
      const boost = !s ? 1.6 : s.l ? 0.5 : 2;
      return [Math.pow(Math.random(), 1 / Math.max(0.01, q.w * boost)), q];
    }).sort((a, b) => b[0] - a[0]).slice(0, n).map((x) => x[1]);
  }
  function drawExam(n) {
    const g = { you: [], law: [], core: [] };
    pool.questions.forEach((q) => g[q.g].push(q));
    const want = { you: Math.round(n * pool.mix.you), law: Math.round(n * pool.mix.law) };
    want.core = n - want.you - want.law;
    const picked = [];
    for (const k of ['you', 'law', 'core']) picked.push(...draw(g[k], want[k]));
    if (picked.length < n) { const have = new Set(picked.map((q) => q.id)); picked.push(...draw(pool.questions.filter((q) => !have.has(q.id)), n - picked.length)); }
    return shuffle(picked);
  }
  const prep = (q) => { const order = shuffle(q.options.map((_, i) => i)); return { q, order, options: order.map((i) => q.options[i]), right: order.indexOf(q.answer), pick: null, flag: false }; };
  function remember(item) {
    if (item.pick == null) return;
    const s = mem.stats[item.q.id] || { n: 0, c: 0 };
    s.n++; const ok = item.pick === item.right; if (ok) s.c++; s.l = ok ? 1 : 0;
    mem.stats[item.q.id] = s;
  }

  function show(...nodes) { root.replaceChildren(...nodes.flat().filter(Boolean)); const f = root.querySelector('[data-focus]'); if (f) f.focus({ preventScroll: true }); window.scrollTo(0, 0); }
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  function home() {
    stop();
    const e = pool.exam; const missed = pool.questions.filter((q) => mem.stats[q.id] && !mem.stats[q.id].l);
    const seen = pool.questions.filter((q) => mem.stats[q.id]).length; const you = pool.questions.filter((q) => q.g === 'you').length;
    const mode = (title, text, label, fn, disabled) => el('div', { class: 'mode' }, el('h3', {}, title), el('p', {}, text), el('button', { class: 'btn', type: 'button', onclick: fn, disabled }, label));
    const last = mem.history.slice(-5).reverse();
    show(
      el('h1', { tabindex: '-1', 'data-focus': true }, pool.title),
      el('p', {}, `${e.note}${e.official ? '' : ' There is no single official format for this one.'} Your pool has ${pool.questions.length} questions, ${you} of them written for drivers in your situation.`),
      el('div', { class: 'modes' },
        mode('Exam simulation', `${e.questions} questions, ${e.pass} to pass${e.minutes ? `, ${e.minutes} minutes` : ''}. No feedback until the end.`, 'Start exam', () => start('exam')),
        mode('Your traps', 'Only the questions people like you miss, with an explanation after each answer.', 'Start drill', () => start('drill')),
        mode('Study everything', 'Work through the whole pool, unseen questions first.', 'Study', () => start('study')),
        mode('Fix mistakes', missed.length ? `${missed.length} questions you got wrong last time.` : 'Nothing to fix yet.', 'Review mistakes', () => start('missed'), !missed.length)),
      el('p', { class: 'muted' }, `Seen ${seen} of ${pool.questions.length}.`),
      last.length ? el('div', { class: 'panel' }, el('h2', {}, 'Recent exams'), el('ul', {}, last.map((r) => el('li', {}, `${new Date(r.at).toLocaleDateString()}: ${r.score} of ${r.total}, ${r.pass ? 'pass' : 'not yet'}`)))) : null,
      el('p', {}, el('a', { href: `/guide/${state}/${segment}/` }, 'Open my guide'), ' · ', el('button', { class: 'linkish btn ghost', type: 'button', onclick: () => { if (confirm('Clear your progress on this test?')) { mem = { stats: {}, history: [] }; save(mem); home(); } } }, 'Clear my progress')));
  }

  function start(mode) {
    const e = pool.exam; let qs;
    if (mode === 'exam') qs = drawExam(Math.min(e.questions, pool.questions.length));
    else if (mode === 'drill') qs = draw(pool.questions.filter((q) => q.g === 'you'), 20);
    else if (mode === 'missed') qs = shuffle(pool.questions.filter((q) => mem.stats[q.id] && !mem.stats[q.id].l));
    else { const un = pool.questions.filter((q) => !mem.stats[q.id]); qs = un.length ? shuffle(un) : shuffle([...pool.questions]); }
    run = { mode, items: qs.map(prep), i: 0, end: mode === 'exam' && e.minutes ? Date.now() + e.minutes * 60000 : null };
    if (run.end) ticker = setInterval(tick, 500);
    question();
  }
  function stop() { if (ticker) clearInterval(ticker); ticker = null; }
  function tick() {
    const left = Math.max(0, Math.ceil((run.end - Date.now()) / 1000));
    const t = document.getElementById('t-time'); if (t) { t.textContent = fmt(left); t.classList.toggle('low', left < 300); }
    if (left === 0) finish();
  }

  function question() {
    const it = run.items[run.i]; const exam = run.mode === 'exam'; const answered = it.pick != null; const reveal = !exam && answered;
    const bar = el('i'); bar.style.width = `${Math.round(100 * (run.i + 1) / run.items.length)}%`;
    const opts = el('div', { class: 'opts', role: 'group', 'aria-labelledby': 't-q' }, it.options.map((o, i) => el('button', {
      type: 'button', class: `opt${reveal && i === it.right ? ' right' : ''}${reveal && i === it.pick && i !== it.right ? ' wrong' : ''}`, 'aria-pressed': String(it.pick === i), disabled: reveal,
      onclick: () => { it.pick = i; if (!exam) { remember(it); save(mem); } question(); },
    }, el('b', { 'aria-hidden': 'true' }, 'ABCD'[i]), el('span', {}, o, reveal && i === it.right ? el('span', { class: 'tag' }, ' correct') : null))));
    show(
      el('div', { class: 't-bar' }, el('span', {}, `Question ${run.i + 1} of ${run.items.length}`, it.q.g === 'you' ? el('span', { class: 'tag' }, 'your trap') : null), run.end ? el('span', { id: 't-time', class: 't-time', role: 'timer' }, fmt(Math.max(0, Math.ceil((run.end - Date.now()) / 1000)))) : null, el('button', { class: 'btn ghost', type: 'button', onclick: () => { if (!exam || confirm('Leave this exam? Your answers will not be scored.')) home(); } }, 'Leave')),
      el('div', { class: 't-prog', 'aria-hidden': 'true' }, bar),
      it.q.sign ? el('img', { class: 't-img', src: `/images/signs/${it.q.sign}`, alt: 'Road sign shown in the question' }) : null,
      el('h1', { class: 't-q', id: 't-q', tabindex: '-1', 'data-focus': true }, it.q.q), opts,
      reveal ? el('div', { class: 'why', role: 'status' }, el('p', {}, el('strong', {}, it.pick === it.right ? 'Right. ' : 'Not quite. '), it.q.why)) : null,
      el('div', { class: 't-nav' },
        el('button', { class: 'btn ghost', type: 'button', disabled: run.i === 0, onclick: () => { run.i--; question(); } }, 'Back'),
        exam ? el('button', { class: 'btn ghost', type: 'button', 'aria-pressed': String(it.flag), onclick: () => { it.flag = !it.flag; question(); } }, it.flag ? 'Unflag' : 'Flag') : null,
        run.i < run.items.length - 1
          ? el('button', { class: 'btn', type: 'button', disabled: !exam && !answered, onclick: () => { run.i++; question(); } }, 'Next')
          : el('button', { class: 'btn yellow', type: 'button', disabled: !exam && !answered, onclick: () => { const blank = run.items.filter((x) => x.pick == null).length; if (exam && blank && !confirm(`${blank} unanswered. Submit anyway?`)) return; finish(); } }, exam ? 'Submit exam' : 'Finish')),
      exam ? el('div', { class: 't-map', 'aria-label': 'Jump to question' }, run.items.map((x, i) => el('button', { type: 'button', class: `${x.pick != null ? 'done' : ''}${x.flag ? ' flag' : ''}${i === run.i ? ' cur' : ''}`, 'aria-label': `Question ${i + 1}${x.pick != null ? ', answered' : ''}${x.flag ? ', flagged' : ''}`, onclick: () => { run.i = i; question(); } }, String(i + 1)))) : null);
  }

  function finish() {
    stop();
    const exam = run.mode === 'exam'; const total = run.items.length; const score = run.items.filter((x) => x.pick === x.right).length;
    const need = Math.min(total, Math.ceil(pool.exam.pass * total / pool.exam.questions)); const pass = score >= need;
    // Full exams go back to the server so the guide can rearrange itself. Drills stay in the browser.
    const note = el('p', { class: 'answer', role: 'status' }, exam ? 'Updating your guide…' : 'Drills do not change your guide. Take an exam to update it.');
    if (exam) {
      const answers = {}; run.items.forEach((x) => { answers[x.q.id] = x.pick == null ? null : x.order[x.pick]; });
      fetch('/api/attempt', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'full', state, segment, answers }) })
        .then((r) => { if (!r.ok) throw new Error(r.status); note.replaceChildren('Your guide has been rearranged around this result. ', el('a', { href: `/guide/${state}/${segment}/` }, 'Open it')); })
        .catch(() => { note.textContent = 'We could not save this result to your guide. Your score below is still correct.'; });
    }
    if (exam) { run.items.forEach(remember); mem.history.push({ at: Date.now(), score, total, pass }); mem.history = mem.history.slice(-50); save(mem); }
    const topics = {};
    run.items.forEach((x) => { const t = (topics[x.q.topic] ??= { n: 0, c: 0 }); t.n++; if (x.pick === x.right) t.c++; });
    const wrong = run.items.filter((x) => x.pick !== x.right);
    show(
      el('div', { class: `score ${exam ? (pass ? 'pass' : 'fail') : ''}` }, el('strong', {}, `${score} / ${total}`), el('h1', { tabindex: '-1', 'data-focus': true }, exam ? (pass ? 'You would have passed.' : `Not yet: you need ${need}.`) : 'Done.')),
      note,
      el('h2', {}, 'By topic'),
      el('div', {}, Object.entries(topics).sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n).map(([t, v]) => { const i = el('i', { class: v.c / v.n < 0.8 ? 'low' : '' }); i.style.width = `${Math.round(100 * v.c / v.n)}%`; return el('div', { class: 'barrow' }, el('span', {}, TOPIC[t] || t), el('div', { class: 'track' }, i), el('span', { class: 'num' }, `${v.c}/${v.n}`)); })),
      wrong.length ? el('h2', {}, 'What you missed') : null,
      wrong.map((x) => el('div', { class: 'q' }, x.q.sign ? el('img', { class: 't-img', src: `/images/signs/${x.q.sign}`, alt: 'Road sign' }) : null, el('p', { class: 'stem' }, x.q.q), el('p', {}, el('strong', {}, 'Your answer: '), x.pick == null ? 'blank' : x.options[x.pick]), el('p', {}, el('strong', {}, 'Correct: '), x.options[x.right]), el('div', { class: 'why' }, el('p', {}, x.q.why)))),
      el('div', { class: 't-nav' }, el('button', { class: 'btn', type: 'button', onclick: () => start(run.mode) }, 'Go again'), el('button', { class: 'btn ghost', type: 'button', onclick: home }, 'All modes')));
  }

  document.addEventListener('keydown', (ev) => {
    if (!run || ev.target.closest('input,textarea,select') || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const i = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 }[ev.key.toLowerCase()];
    if (i != null) root.querySelectorAll('.opt')[i]?.click();
  });

  fetch(`/api/test/${state}/${segment}`, { credentials: 'same-origin' }).then(async (r) => {
    if (r.status === 402) { location.href = `${landing}#guide`; return; }
    if (!r.ok) throw new Error(r.status);
    pool = await r.json(); byId = new Map(pool.questions.map((q) => [q.id, q])); for (const k of Object.keys(mem.stats)) if (!byId.has(k)) delete mem.stats[k];
    home();
  }).catch(() => show(el('h1', {}, 'The test did not load'), el('p', {}, 'Check your connection and reload the page. Your purchase is safe.')));
})();
