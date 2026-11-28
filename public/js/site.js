/* Progressive touches only. Every page works without this file. */
(() => {
  // This test has been marked. At the email gate its answers are kept, so Back still works, but noted as finished; with the results on
  // screen they are no longer needed. Other tests left half done keep theirs.
  const marked = document.querySelector('[data-marked]');
  if (marked) { try { Object.keys(sessionStorage).filter((k) => k.startsWith(`dtf:${marked.dataset.marked}/`)).forEach((k) => { if (marked.tagName === 'FORM') sessionStorage.setItem(k, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(k)), marked: true, k: marked.elements.k.value, end: null })); else sessionStorage.removeItem(k); }); } catch { /* storage blocked */ } }

  // Home page picker
  const p = document.getElementById('picker');
  if (p) {
    const st = p.elements.state; const who = p.elements.segment; const msg = document.getElementById('picker-msg');
    p.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (!st.value) return;
      if (!who.value || who.value === 'general') { location.href = `/${st.value}/`; return; }
      const skip = (who.selectedOptions[0].dataset.not || '').split(' ');
      if (skip.includes(st.value)) { msg.textContent = `${st.selectedOptions[0].text} does not offer that. Here is every ${st.selectedOptions[0].text} guide instead.`; setTimeout(() => { location.href = `/${st.value}/`; }, 1600); return; }
      location.href = `/${st.value}/${who.value}/`;
    });
  }

  // Filter boxes on index pages
  document.querySelectorAll('input[data-filter]').forEach((inp) => {
    const items = [...document.querySelectorAll(`${inp.dataset.filter} > li`)]; const groups = [...document.querySelectorAll('[data-group]')];
    inp.addEventListener('input', () => {
      const q = inp.value.trim().toLowerCase();
      items.forEach((li) => { li.hidden = q && !li.textContent.toLowerCase().includes(q); });
      groups.forEach((g) => { g.hidden = ![...g.querySelectorAll('li')].some((li) => !li.hidden); });
    });
  });
})();
