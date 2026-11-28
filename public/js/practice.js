/* Turns the free-test form into one question at a time. Without this file the form still works as one long page. */
(() => {
  const form = document.getElementById('practice');
  if (!form) return;
  const qs = [...form.querySelectorAll('.pq')]; let i = 0; let sent = false; let timer = null;
  const KEY = `dtf:${form.elements.state.value}/${form.elements.segment.value}/${form.elements.v.value}`;
  const el = (t, c, txt) => { const n = document.createElement(t); if (c) n.className = c; if (txt) n.textContent = txt; return n; };
  const btn = (txt, c, fn) => { const b = el('button', `btn ${c}`, txt); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const picked = (f) => f.querySelector('input:checked');

  // Answers, position and deadline survive a reload or a failed send. They are cleared by the results page, not here.
  let saved = {}; try { saved = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { /* storage blocked */ }
  qs.forEach((f) => f.querySelectorAll('input').forEach((r) => { if (saved.a?.[r.name] === r.value) r.checked = true; }));
  const keep = () => { const a = {}; form.querySelectorAll('input[type=radio]:checked').forEach((r) => { a[r.name] = r.value; }); saved = { ...saved, a, i }; try { sessionStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* storage blocked */ } };

  // The question ids go along so that a test updated mid-way can still be marked.
  const ids = el('input'); ids.type = 'hidden'; ids.name = 'ids'; ids.value = [...new Set([...form.querySelectorAll('input[type=radio]')].map((r) => r.name.slice(2)))].join(','); form.append(ids);

  const bar = el('div', 't-bar'); const count = el('span'); const time = el('span', 't-time'); bar.append(count, time);
  const live = el('div', 'sr'); live.setAttribute('aria-live', 'polite');
  const prog = el('div', 't-prog'); const fill = el('i'); prog.setAttribute('aria-hidden', 'true'); prog.append(fill);
  const back = btn('Back', 'ghost', () => go(i - 1)); const next = btn('Next', '', () => go(i + 1)); const done = btn('Mark my test', 'yellow', () => submit());
  const nav = el('div', 't-nav'); nav.append(back, next, done);
  const map = el('div', 't-map'); qs.forEach((_, n) => { const b = el('button', '', String(n + 1)); b.type = 'button'; b.addEventListener('click', () => go(n)); map.append(b); });
  form.prepend(bar, prog, live); form.append(nav, map); form.classList.add('stepper');

  function go(n, focus = true) {
    i = Math.max(0, Math.min(qs.length - 1, n));
    qs.forEach((f, k) => f.classList.toggle('on', k === i));
    count.textContent = `Question ${i + 1} of ${qs.length}`; fill.style.width = `${Math.round(100 * (i + 1) / qs.length)}%`;
    back.disabled = i === 0; next.hidden = i === qs.length - 1; done.hidden = i !== qs.length - 1; paint();
    if (focus) { keep(); (picked(qs[i]) || qs[i].querySelector('input')).focus({ preventScroll: true }); form.scrollIntoView({ block: 'start' }); }
  }
  function paint() { [...map.children].forEach((b, k) => { const a = Boolean(picked(qs[k])); b.className = `${a ? 'done' : ''}${k === i ? ' cur' : ''}`; b.setAttribute('aria-label', `Question ${k + 1}${a ? ', answered' : ''}`); }); }
  function submit() {
    if (sent) return;
    const blank = qs.filter((f) => !picked(f)).length;
    if (blank && !confirm(`${blank} unanswered. Mark the test anyway?`)) return;
    sent = true; keep(); form.submit();
  }
  form.addEventListener('change', () => { keep(); paint(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (i < qs.length - 1) go(i + 1); else submit(); });
  // Back from the results gate restores this page from memory, with the old "sent" state.
  addEventListener('pageshow', (e) => { if (e.persisted) { sent = false; tick(); } });

  const mins = Number(form.dataset.minutes);
  const LATER = new Set();
  function tick() {
    if (!saved.end || saved.untimed || sent) return;
    const s = Math.max(0, Math.ceil((saved.end - Date.now()) / 1000));
    time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; time.classList.toggle('low', s < 300);
    for (const [at, msg] of [[300, 'Five minutes left.'], [60, 'One minute left.']]) if (s <= at && s > 0 && !LATER.has(at)) { LATER.add(at); live.textContent = msg; }
    if (!s) { clearInterval(timer); timeUp(); }
  }
  function timeUp() {
    if (form.querySelector('.timeup')) return;
    const box = el('div', 'timeup'); box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-label', 'Time is up'); box.tabIndex = -1;
    box.append(el('p', '', 'Time is up. On the real test you would stop here.'));
    const row = el('div', 'cta-row'); row.append(btn('Mark it now', 'yellow', () => { sent = true; keep(); form.submit(); }), btn('Keep going without a clock', 'ghost', () => { untime(); box.remove(); go(i); })); box.append(row); form.prepend(box); box.focus();
  }
  function untime() { saved.untimed = true; saved.end = null; time.textContent = ''; clearInterval(timer); keep(); }
  if (mins && !saved.untimed) {
    saved.end ??= Date.now() + mins * 60000; keep();
    const off = btn('Turn off the clock', 'ghost', () => { untime(); off.remove(); }); bar.append(off);
    tick(); timer = setInterval(tick, 1000);
  }
  go(saved.i || 0, false);
})();
