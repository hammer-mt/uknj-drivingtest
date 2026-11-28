/* Turns the free-test form into one question at a time. Without this file the form still works as one long page. */
(() => {
  const form = document.getElementById('practice');
  if (!form) return;
  const qs = [...form.querySelectorAll('.pq')]; let i = 0; let sent = false;
  const KEY = `dtf:${form.elements.state.value}/${form.elements.segment.value}/${form.elements.v.value}`;
  const el = (t, c, txt) => { const n = document.createElement(t); if (c) n.className = c; if (txt) n.textContent = txt; return n; };
  const btn = (txt, c, fn) => { const b = el('button', `btn ${c}`, txt); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const picked = (f) => f.querySelector('input:checked');

  // Restore an interrupted test in this tab.
  let saved = {}; try { saved = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { /* storage blocked */ }
  qs.forEach((f) => f.querySelectorAll('input').forEach((r) => { if (saved[r.name] === r.value) r.checked = true; }));
  const keep = () => { const d = {}; form.querySelectorAll('input[type=radio]:checked').forEach((r) => { d[r.name] = r.value; }); try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage blocked */ } };

  const bar = el('div', 't-bar'); const count = el('span'); const time = el('span', 't-time'); bar.append(count, time);
  const prog = el('div', 't-prog'); const fill = el('i'); prog.append(fill);
  const back = btn('Back', 'ghost', () => go(i - 1)); const next = btn('Next', '', () => go(i + 1)); const done = btn('Mark my test', 'yellow', () => submit(false));
  const nav = el('div', 't-nav'); nav.append(back, next, done);
  const map = el('div', 't-map'); qs.forEach((_, n) => { const b = el('button', '', String(n + 1)); b.type = 'button'; b.addEventListener('click', () => go(n)); map.append(b); });
  form.prepend(bar, prog); form.append(nav, map); form.classList.add('stepper');

  function go(n, focus = true) {
    i = Math.max(0, Math.min(qs.length - 1, n));
    qs.forEach((f, k) => f.classList.toggle('on', k === i));
    count.textContent = `Question ${i + 1} of ${qs.length}`; fill.style.width = `${Math.round(100 * (i + 1) / qs.length)}%`;
    back.disabled = i === 0; next.hidden = i === qs.length - 1; done.hidden = i !== qs.length - 1; paint();
    if (focus) { (picked(qs[i]) || qs[i].querySelector('input')).focus({ preventScroll: true }); form.scrollIntoView({ block: 'start' }); }
  }
  function paint() { [...map.children].forEach((b, k) => { const a = Boolean(picked(qs[k])); b.className = `${a ? 'done' : ''}${k === i ? ' cur' : ''}`; b.setAttribute('aria-label', `Question ${k + 1}${a ? ', answered' : ''}`); }); }
  function submit(force) {
    if (sent) return;
    const blank = qs.filter((f) => !picked(f)).length;
    if (!force && blank && !confirm(`${blank} unanswered. Mark the test anyway?`)) return;
    sent = true; try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
    form.submit();
  }
  form.addEventListener('change', () => { keep(); paint(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (i < qs.length - 1) go(i + 1); else submit(false); });

  const mins = Number(form.dataset.minutes);
  if (mins) {
    const end = Date.now() + mins * 60000;
    const tick = () => { const s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; time.classList.toggle('low', s < 300); if (!s) submit(true); };
    tick(); setInterval(tick, 1000);
  }
  go(0, false);
})();
