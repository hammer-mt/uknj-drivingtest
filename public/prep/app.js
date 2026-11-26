(function () {
  "use strict";
  const B = window.NJ_BANK.map(r => ({ id: r[0], c: r[1], tier: r[2], m: r[3], p: r[4], q: r[5], o: r[6], uk: r[7], why: r[8], x: r[9] || {} }));
  const O = window.NJ_OFFICIAL.map(r => ({ id: r[0], q: r[1], o: r[2], a: r[3], off: true }));
  const C = window.NJ_CLUSTERS, ALL = {};
  B.concat(O).forEach(i => { ALL[i.id] = i; });
  const MODES = { R: "UK reflex", N: "NJ number", X: "No UK equivalent", A: "Paperwork", T: "Wording trap" };
  const KEY = "njprep1", HOUR = 3600e3;
  const el = document.getElementById("app");
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  /* ---------- state ---------- */
  const blank = () => ({ v: 1, upd: 0, tick: 0, ms: 0, msn: 0, items: {}, diag: {}, mocks: [], offSeen: {} });
  let S = blank(), run = null, remote = null, touched = false, timer = null, writing = false, again = false;
  try { const t = JSON.parse(localStorage.getItem(KEY)); if (t && t.v === 1) S = t; } catch (e) { /* no storage */ }

  function save() {
    S.upd = Date.now(); touched = true;
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* no storage */ }
    if (remote) { clearTimeout(timer); timer = setTimeout(push, 1500); }
  }
  async function push() {
    if (writing) { again = true; return; }
    writing = true;
    try { await remote.set({ json: JSON.stringify(S) }); } catch (e) { /* local copy stands */ }
    writing = false;
    if (again) { again = false; push(); }
  }
  async function connect() {
    if (!window.claude || !window.claude.use) return;
    try {
      const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
      const id = db && user && await user.id();
      if (!id) return;
      const doc = db.collection("data/users/" + id).doc("prep");
      const snap = await doc.get();
      const d = snap.exists && snap.data();
      const r = d && JSON.parse(d.json);
      remote = doc;
      if (r && r.v === 1 && r.upd > S.upd && !touched) { S = r; if (!run) route(); }
      else if (S.upd) push();
    } catch (e) { /* stays local */ }
  }

  /* ---------- learning logic ---------- */
  const st = id => S.items[id] || { n: 0, need: 1, done: false };
  const probes = B.filter(i => i.x.probe);
  const diagDone = () => probes.every(i => i.id in S.diag);
  const proven = c => probes.filter(i => i.c === c).every(i => S.diag[i.id] === 2);
  const weak = c => probes.filter(i => i.c === c).every(i => S.diag[i.id] === 0) || ((S.hole || {})[c] || 0) >= 2;
  /* Known topic: only the riskiest facts. Weak topic: everything. Otherwise: the core facts. */
  const risky = i => i.m === "R" || (i.x.err || 0) >= 40;
  const required = i => st(i.id).force || (st(i.id).n > 0 && !!st(i.id).missed) || (weak(i.c) ? true : i.tier === 1 && (!proven(i.c) || risky(i)));
  const pending = () => B.filter(i => required(i) && !st(i.id).done);
  const recheckable = () => B.filter(i => { const s = st(i.id); return s.done && s.missed && !s.re && Date.now() - s.t > 10 * HOUR; });

  function grade(item, ok, sure, ms) {
    const s = Object.assign({ n: 0, need: 1, done: false }, S.items[item.id]);
    s.n++;
    if (ok && sure) { s.need--; if (s.need <= 0) { s.need = 0; s.done = true; } }
    else if (ok) { s.need = Math.max(1, s.need); s.done = false; }
    else { s.need = Math.max(sure ? 2 : 1, s.need); s.done = false; s.missed = true; delete s.re; }
    s.at = ++S.tick; s.t = Date.now();
    S.items[item.id] = s;
    if (ms < 90000) { S.ms += ms; S.msn++; }
    save();
  }
  const rank = i => (i.m === "R" ? 4 : 0) + (i.x.err ? i.x.err / 12 : 0) + (i.tier === 1 ? 2 : 0);
  function nextDrill(prev) {
    const pend = pending().filter(i => !prev || i.id !== prev.id);
    if (!pend.length) return pending()[0] || null;
    const seen = pend.filter(i => st(i.id).n), due = seen.filter(i => S.tick - (st(i.id).at || 0) >= 6).sort((a, b) => st(a.id).at - st(b.id).at);
    const fresh = pend.filter(i => !st(i.id).n).sort((a, b) => rank(b) - rank(a));
    if (due.length && (S.tick % 2 || !fresh.length)) return due[0];
    if (fresh.length) return fresh.find(i => !prev || i.c !== prev.c) || fresh[0];
    return due[0] || seen.sort((a, b) => st(a.id).at - st(b.id).at)[0];
  }
  const secs = () => S.msn >= 8 ? Math.min(30, Math.max(6, S.ms / S.msn / 1000)) : 16;
  const mins = n => Math.max(1, Math.round(n * secs() / 60));
  const drillLoad = () => pending().reduce((t, i) => t + (st(i.id).n ? Math.max(1, st(i.id).need) : 1.6), 0);

  function shuffle(a) { a = a.slice(); for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; }
  function present(item) {
    if (item.off) {
      const fixed = /^(all|none) of the above$/i.test(item.o[3]) || item.id === "o10" || item.id === "o2";
      const ord = item.id === "o1" || item.id === "o2" ? [0, 1, 2, 3] : fixed ? shuffle([0, 1, 2]).concat(3) : shuffle([0, 1, 2, 3]);
      return { item, ord, right: item.a };
    }
    return { item, ord: shuffle([0, 1, 2, 3]), right: 0 };
  }
  function buildMock() {
    const off = shuffle(O).sort((a, b) => (S.offSeen[a.id] || 0) - (S.offSeen[b.id] || 0)).slice(0, 12);
    const keys = Object.keys(C), pick = [];
    const pool = c => shuffle(B.filter(i => i.c === c)).sort((a, b) => st(a.id).n - st(b.id).n);
    keys.forEach(c => pick.push(...pool(c).slice(0, 3)));
    const rest = shuffle(B.filter(i => !pick.includes(i))).sort((a, b) => st(a.id).n - st(b.id).n);
    pick.push(...rest.slice(0, 2));
    return shuffle(off.concat(pick)).map(i => { const p = present(i); return { id: i.id, ord: p.ord, right: p.right, pick: null }; });
  }
  /* posterior-predictive chance of 40+ on the next 50, uniform prior */
  function passChance(s, n) {
    const lg = z => { const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953]; let y = z, t = z + 5.5; t -= (z + .5) * Math.log(t); let r = 1.000000000190015; g.forEach(k => { r += k / ++y; }); return -t + Math.log(2.5066282746310005 * r / z); };
    const lb = (a, b) => lg(a) + lg(b) - lg(a + b), a = s + 1, b = n - s + 1; let p = 0;
    for (let k = 40; k <= 50; k++) p += Math.exp(lg(51) - lg(k + 1) - lg(51 - k) + lb(k + a, 50 - k + b) - lb(a, b));
    return Math.min(1, p);
  }
  const bestMock = () => S.mocks.length ? S.mocks[S.mocks.length - 1] : null;

  /* ---------- views ---------- */
  const nav = cur => `<nav class="nav" aria-label="Sections">${[["plan", "Plan"], ["sheet", "One-page sheet"], ["method", "How it works"]].map(([h, t]) => `<a href="#${h}"${cur === h ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>`;

  function stepState() {
    const d = diagDone(), left = pending().length, m = bestMock(), rc = recheckable().length;
    const ready = m && m.s >= 45;
    const steps = [
      { k: "diag", t: "Find your gaps", d: `${probes.length} questions, two per topic. Topics you already know get cut to their traps.`, done: d, n: probes.filter(i => !(i.id in S.diag)).length },
      { k: "drill", t: "Close the gaps", d: d ? (left ? `${left} facts left. Sure and wrong comes back twice.` : "Nothing left to clear.") : "The rules most likely to catch you, in order of risk.", done: d && !left, n: d ? drillLoad() : null },
      { k: "mock", t: "Sit a mock", d: m ? `Last score ${m.s}/50. ${ready ? "That is the bar." : "Aim for 45, then stop."}` : "50 questions, no feedback until the end. Stop studying at 45.", done: !!ready, n: 50 },
      { k: "recheck", t: "Morning recheck", d: rc ? `${rc} facts you once missed, then the one-page sheet.` : "Facts you missed, at least 10 hours later. Then read the one-page sheet.", done: !!ready && d && !left && !rc && B.some(i => st(i.id).re), n: rc || null }
    ];
    let cur = steps.findIndex((s, k) => !s.done && !(k === 3 && !rc));
    if (d && !left && rc && ready) cur = 3;
    return { steps, cur, ready };
  }
  function viewPlan() {
    const { steps, cur, ready } = stepState();
    const now = cur >= 0 ? steps[cur] : null;
    const resume = S.mock && S.mock.q.some(q => q.pick !== null);
    const label = !now ? null : now.k === "diag" ? (Object.keys(S.diag).length ? "Continue finding gaps" : "Start: find your gaps") : now.k === "drill" ? "Drill the next 15" : now.k === "mock" ? (resume ? "Resume the mock" : "Start the mock") : "Recheck your misses";
    const m = bestMock();
    el.innerHTML = nav("plan") + `
      <section class="plan">
        <ol class="steps">${steps.map((s, k) => `<li class="${s.done ? "done" : k === cur ? "now" : ""}"><span class="mark" aria-hidden="true">${s.done ? "&#10003;" : k + 1}</span><div><h2>${s.t}</h2><p>${esc(s.d)}</p></div><span class="est">${s.done ? "Done" : s.n ? "about " + mins(s.n) + " min" : k === 1 ? "20 to 45 min" : "about 5 min"}</span></li>`).join("")}</ol>
        <div class="go">${label ? `<button class="btn primary" id="go" type="button">${label}</button>` : `<p class="ready">You have cleared everything${ready ? " and scored 45 or better" : ""}. Book the test. Read the one-page sheet on the morning.</p>`}
        ${cur !== 2 && diagDone() ? `<button class="btn" id="mock" type="button">${resume ? "Resume the mock" : "Sit a mock now"}</button>` : ""}</div>
        ${m ? `<p class="odds"><strong>${m.s}/50</strong> on your last mock. If the real test is like it, that is about a <strong>${Math.round(passChance(m.s, 50) * 100)}%</strong> chance of passing.</p>` : ""}
      </section>
      <section>
        <h2 class="sec">Where a UK driver loses questions</h2>
        <div class="modes">${Object.keys(MODES).map(k => { const n = B.filter(i => i.m === k).length; return `<div><b>${n}</b><h3>${MODES[k]}</h3><p>${{ R: "The British answer is on the list, and it is wrong.", N: "Feet, points, dollars and days with nothing to anchor them.", X: "School buses, right on red, implied consent.", A: "MVC procedure. Six of the ten most-missed questions on one large practice site.", T: "EXCEPT, BASIC, ONCOMING. One word moves the answer." }[k]}</p></div>`; }).join("")}</div>
      </section>
      ${diagDone() ? `<section><h2 class="sec">Topics</h2><ul class="topics">${Object.keys(C).map(c => { const req = B.filter(i => i.c === c && required(i)), dn = req.filter(i => st(i.id).done).length; return `<li><span>${C[c]}</span><span class="bar" aria-hidden="true"><i style="width:${req.length ? dn / req.length * 100 : 100}%"></i></span><span class="num">${dn}/${req.length}${proven(c) ? " <em>known</em>" : ""}</span></li>`; }).join("")}</ul></section>` : ""}
      <p class="reset">${S.upd ? '<button class="link" id="reset" type="button">Start over</button>' : ""}</p>`;
    const go = document.getElementById("go"), mk = document.getElementById("mock"), rs = document.getElementById("reset");
    if (go) go.onclick = () => begin(now.k);
    if (mk) mk.onclick = () => begin("mock");
    if (rs) rs.onclick = () => {
      if (rs.dataset.sure) { S = blank(); run = null; save(); viewPlan(); }
      else { rs.dataset.sure = 1; rs.textContent = "Erase all progress? Press again to confirm"; }
    };
  }

  function begin(kind) {
    if (kind === "mock") {
      if (!S.mock) { S.mock = { q: buildMock(), k: 0 }; save(); }
      run = { kind, t0: Date.now() };
    } else {
      const q = kind === "diag" ? shuffle(probes.filter(i => !(i.id in S.diag))) : kind === "recheck" ? shuffle(recheckable()) : null;
      run = { kind, q, k: 0, len: q ? q.length : Math.min(15, Math.ceil(drillLoad())), right: 0, cur: null };
    }
    location.hash === "#run" ? advance() : (location.hash = "run");
  }
  function advance() {
    if (!run) { location.hash = "plan"; return; }
    if (run.kind === "mock") { run.sel = S.mock.q[S.mock.k].pick; return drawMock(); }
    if (run.k >= run.len) return drawRoundEnd();
    const item = run.q ? run.q[run.k] : nextDrill(run.cur && run.cur.item);
    if (!item) return drawRoundEnd();
    run.cur = present(item); run.sel = null; run.ans = null; run.t0 = Date.now();
    drawQ();
  }
  const head = (txt, k, n) => `<div class="qhead"><button class="link" id="quit" type="button">Save and exit</button><span>${txt}</span><span class="num">${k} / ${n}</span></div><div class="prog" aria-hidden="true"><i style="width:${(k - 1) / n * 100}%"></i></div>`;
  const signImg = i => i.x && i.x.sign ? `<img class="sign" src="signs/${i.x.sign}.png" alt="Road sign" width="148" height="134">` : "";

  function drawQ() {
    const { item, ord, right } = run.cur, a = run.ans;
    const name = { diag: "Find your gaps", drill: "Close the gaps", recheck: "Recheck" }[run.kind];
    el.innerHTML = head(name, run.k + 1, run.len) + `<article class="card">${signImg(item)}<h1 id="q" tabindex="-1">${esc(item.q)}</h1>
      <div class="opts">${ord.map((oi, k) => `<button type="button" class="opt${a ? (oi === right ? " right" : oi === a.pick ? " wrong" : "") : run.sel === oi ? " sel" : ""}" data-o="${oi}" aria-pressed="${run.sel === oi}"${a ? " disabled" : ""}><span class="key">${k + 1}</span><span>${esc(item.o[oi])}</span></button>`).join("")}</div>
      ${a ? feedback(item, a) : `<div class="lock" ${run.sel === null ? "hidden" : ""}><button class="btn primary" id="sure" type="button">I'm sure</button><button class="btn" id="guess" type="button">Guessing</button></div>`}
    </article>`;
    document.getElementById("quit").onclick = quit;
    el.querySelectorAll(".opt").forEach(b => { b.onclick = () => { if (!run.ans) { run.sel = +b.dataset.o; drawQ(); const s = document.getElementById("sure"); if (s) s.focus({ preventScroll: true }); } }; });
    if (a) { const n = document.getElementById("next"); n.onclick = () => { run.k++; advance(); }; n.focus({ preventScroll: true }); n.scrollIntoView({ block: "nearest" }); }
    else { document.getElementById("sure").onclick = () => lock(true); document.getElementById("guess").onclick = () => lock(false); }
  }
  function feedback(item, a) {
    const reflex = item.uk && a.pick === item.uk;
    const t = a.ok ? (a.sure ? "Correct" : "Correct, but you guessed. It will come back.") : reflex ? (a.sure ? "Sure, and wrong: that is the British answer" : "That is the British answer") : a.sure ? "Sure, and wrong. This is the dangerous kind." : "Not quite";
    const extra = item.x.err ? ` ${item.x.err}% of practice attempts got this wrong.` : "";
    return `<div class="fb ${a.ok ? "ok" : reflex ? "uk" : "no"}" role="status"><strong>${t}</strong><p>${esc(item.why)}${esc(extra)}</p><p class="src">${MODES[item.m]} &middot; 2026 NJ Driver Manual, p. ${item.p}</p></div><div class="lock"><button class="btn primary" id="next" type="button">Next</button></div>`;
  }
  function lock(sure) {
    if (run.sel === null || run.ans) return;
    const { item, right } = run.cur, ok = run.sel === right;
    run.ans = { pick: run.sel, ok, sure };
    if (ok) run.right++;
    if (run.kind === "diag") S.diag[item.id] = ok ? (sure ? 2 : 1) : 0;
    grade(item, ok, sure, Date.now() - run.t0);
    if (run.kind === "recheck" && ok && sure) { S.items[item.id].re = 1; save(); }
    drawQ();
  }
  function drawRoundEnd() {
    const k = run.kind, r = run.right, n = run.k; run = null;
    const left = pending().length, kn = Object.keys(C).filter(proven);
    const skipped = B.filter(i => !required(i)).length;
    el.innerHTML = `<article class="card end"><h1>${r} of ${n} right</h1>${k === "diag" ? `<p>${kn.length ? `You already know: ${kn.map(c => C[c].toLowerCase()).join(", ")}.` : "No topic is safe to skip yet."}</p><p>${skipped} of ${B.length} facts skipped. ${left} to clear, about ${mins(drillLoad())} minutes.</p>` : k === "drill" ? `<p>${left ? `${left} facts left, about ${mins(drillLoad())} minutes.` : "Every fact is cleared. Sit a mock."}</p>` : "<p>Read the one-page sheet, then go.</p>"}
      <div class="lock">${left && k !== "recheck" ? '<button class="btn primary" id="more" type="button">Drill the next 15</button>' : ""}<a class="btn" href="#plan">Back to the plan</a></div></article>`;
    const b = document.getElementById("more"); if (b) b.onclick = () => begin("drill");
  }
  function quit() { run = null; location.hash = "plan"; }

  function drawMock() {
    const M = S.mock, q = M.q[M.k], item = ALL[q.id];
    const last = M.k === M.q.length - 1, sel = run.sel;
    el.innerHTML = head("Mock test", M.k + 1, M.q.length) + `<article class="card">${signImg(item)}<h1>${esc(item.q)}</h1><div class="opts">${q.ord.map((oi, k) => `<button type="button" class="opt${sel === oi ? " sel" : ""}" data-o="${oi}" aria-pressed="${sel === oi}"><span class="key">${k + 1}</span><span>${esc(item.o[oi])}</span></button>`).join("")}</div>
      <div class="lock"><button class="btn primary" id="next" type="button"${sel === null ? " disabled" : ""}>${last ? "Finish the mock" : "Next"}</button></div></article>`;
    document.getElementById("quit").onclick = quit;
    el.querySelectorAll(".opt").forEach(b => { b.onclick = () => { run.sel = +b.dataset.o; drawMock(); document.getElementById("next").focus({ preventScroll: true }); }; });
    document.getElementById("next").onclick = () => { if (run.sel === null) return; q.pick = run.sel; if (last) return endMock(); M.k++; save(); advance(); };
  }
  function endMock() {
    const qs = S.mock.q, miss = qs.filter(q => q.pick !== q.right);
    qs.forEach(q => {
      const i = ALL[q.id];
      if (i.off) { S.offSeen[i.id] = (S.offSeen[i.id] || 0) + 1; return; }
      if (q.pick !== q.right) { S.hole = S.hole || {}; S.hole[i.c] = (S.hole[i.c] || 0) + 1; }
      const s = Object.assign({ n: 0, need: 1, done: false }, S.items[i.id]);
      s.n++; s.t = Date.now(); s.at = ++S.tick;
      if (q.pick !== q.right) { s.need = 2; s.done = false; s.missed = true; s.force = true; delete s.re; }
      S.items[i.id] = s;
    });
    const score = qs.length - miss.length;
    S.mocks.push({ s: score, n: qs.length, t: Date.now() });
    delete S.mock; save(); run = null;
    el.innerHTML = `<article class="card end"><h1>${score} / ${qs.length}</h1><p>${score >= 45 ? "That is the bar. Stop studying, do the morning recheck and go." : score >= 40 ? "A pass, with little margin. Clear the misses below, then sit one more." : "Below 40. The misses are back in your drill. Clear those before another mock."} If the real test is like this one, you would pass about ${Math.round(passChance(score, 50) * 100)} times in 100.</p>
      ${miss.length ? `<h2 class="sec">Missed</h2><ul class="miss">${miss.map(q => { const i = ALL[q.id]; return `<li><b>${esc(i.q)}</b><span class="was">You: ${esc(i.o[q.pick])}</span><span class="is">Answer: ${esc(i.o[q.right])}</span>${i.why ? `<p>${esc(i.why)} <em>p. ${i.p}</em></p>` : "<p>Official MVC sample question.</p>"}</li>`; }).join("")}</ul>` : ""}
      <div class="lock"><a class="btn primary" href="#plan">Back to the plan</a></div></article>`;
  }

  const N = (h, rows) => `<div class="tbl"><h3>${h}</h3><dl>${rows.map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join("")}</dl></div>`;
  function viewSheet() {
    el.innerHTML = nav("sheet") + `<section><h1 class="pg">One-page sheet</h1><p class="lead">Five minutes on the morning. The NJ rules and numbers are from the 2026 manual.</p>
    <h2 class="sec">Unlearn these</h2><div class="scroll"><table class="mirror"><thead><tr><th scope="col">Situation</th><th scope="col">UK instinct</th><th scope="col">NJ answer</th></tr></thead><tbody>${[
      ["Breakdown on a highway", "Get out, behind the barrier", "Stay in, belted, doors locked, hood up"],
      ["Dead traffic lights", "Unmarked junction", "Four-way stop"],
      ["Traffic circle", "Give way to traffic on it", "No set rules; in doubt, left yields to right"],
      ["Unsigned crossroads", "Nobody has priority", "Left yields to right"],
      ["Red light, turning right", "Wait", "Full stop, yield, go, unless signed"],
      ["Flashing red at a junction", "Stay stopped", "Treat as a stop sign"],
      ["Siren behind you", "Keep moving to a safe place", "Extreme right and stop"],
      ["Blue flashing light", "Police", "Volunteer fire or rescue"],
      ["Passing on the right", "Never", "Multi-lane roads, or past a left-turner"],
      ["Following distance", "2 seconds", "3-plus; wet 4; snow 6"],
      ["Inspection", "MOT every year", "Every 2 years; registration every year"],
      ["Documents at a stop", "7 days to produce", "License, registration, insurance on you"],
      ["Selling the car", "Plates stay", "Plates are yours"],
      ["Right-turn hand signal", "Arm straight out", "Arm up (left turn is straight out)"],
      ["Two drinks compared", "Units differ", "Beer 12 oz = wine 5 oz = liquor 1.5 oz"]
    ].map(r => `<tr><th scope="row">${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td></tr>`).join("")}</tbody></table></div>
    <h2 class="sec">Numbers</h2><div class="tbls">${
      N("Parking, feet", [["Hydrant", 10], ["Fire station, same side", 20], ["Safety zone end", 20], ["Crosswalk", 25], ["Stop sign", 50], ["Railroad crossing", 50], ["Fire station, opposite", 75], ["Working fire truck", 200], ["From curb, inches", 6]]) +
      N("Stopping and signaling, feet", [["Stop sign, from line", 5], ["Railroad, train coming", 15], ["School bus", 25], ["Signal before turn", 100], ["No passing near railroad", 100], ["Second flare", 300], ["Behind a fire truck", 300], ["Headlights, visibility", 500], ["Cyclist, pass by", 4]]) +
      N("Speed, mph", [["School bus, over median", 10], ["Bus in front of a school", 10], ["Ice cream truck, after stop", 15], ["School, business, residential", 25], ["Horse; cyclist under 4 ft", 25], ["Suburban business or residential", 35], ["Unposted rural", 50], ["Highest posted", 65]]) +
      N("Points", [["Leaving crash, injury", 8], ["Tailgate, reckless, racing, school bus", 5], ["Speed 30+ over", 5], ["Improper passing, ice cream truck", 4], ["Speed 15-29 over", 4], ["Improper turn or U-turn", 3], ["Handheld phone, third offense", 3], ["Speed 1-14, red light, stop sign, careless", 2]]) +
      N("Point totals", [["Surcharge, in 3 years", 6], ["Suspension notice, in 24 months", "12-14"], ["Clean year removes", 3], ["Defensive course removes", 2]]) +
      N("Alcohol and jail", [["BAC, 21 and over", "0.08"], ["BAC, commercial", "0.04"], ["BAC, under 21", "0.01"], ["First DUI, jail up to", "30 days"], ["Reckless, jail up to", "60 days"], ["Interlock, 0.08 to 0.10", "3 months"], ["DUI-suspended and caught", "+1-2 years"]]) +
      N("Ages and deadlines", [["Special learner permit", 16], ["Exam permit, probationary", 17], ["Basic license", 18], ["Supervisor, plus 3 years", 21], ["Under-21 curfew", "11:01-5"], ["Address change", "1 week"], ["Name change", "2 weeks"], ["Crash report to MVC", "10 days"]])
    }</div>
    <h2 class="sec">Reading the question</h2><ul class="plain"><li>On the official 19-question sample, "All of the above" is offered nine times and is right nine times. "None of the above" is offered three times and never right. It is a small sample, so use it to break a tie.</li><li>Find the qualifier before the options: EXCEPT, BASIC, first offense, oncoming, same side, park or stop.</li><li>Between two answers, take the more cautious driver. Between a broad penalty and an oddly specific one, take the broad one.</li><li>If a question says "two-second rule", it is older wording. In bad weather the answer is still to increase it.</li></ul></section>`;
  }
  function viewMethod() {
    el.innerHTML = nav("method") + `<section class="prose"><h1 class="pg">How it works</h1>
    <p class="lead">You need 40 of 50, so you can afford ten misses. The aim is to spend time only on questions you would otherwise get wrong.</p>
    <h2>Why it asks if you are sure</h2><p>The expensive miss is the one you were certain about, because you would never have revised it. Sure and wrong brings a fact back twice, spaced out, then once more the next day. A wrong guess comes back once, then the next day. Sure and right the first time retires it.</p><h2>How it decides what you see</h2><p>Every topic starts with two questions. Get both right and sure, and only its riskiest facts remain. Get both wrong, or miss two in a mock, and the whole topic opens up. Otherwise you see its core facts. Mocks favor questions you have never seen, so the score is not a memory test.</p>
    <h2>What to skip</h2><ul><li><b>Jughandles.</b> Every guide for visitors covers them. The word does not appear anywhere in the 2026 manual.</li><li><b>Chapter 10, motorcycles.</b> 48 of the manual's 243 pages.</li><li><b>Document checklists and MVC locations.</b> You need them for the visit, not the test.</li><li><b>Commercial licenses, small DUI fees, interstate compacts.</b></li><li><b>General good driving.</b> Drowsiness, seat belts and stopping at red lights carry over.</li><li><b>Reading the manual cover to cover.</b> If you read any of it, read pages 62 to 87 and the point chart on 138 to 140.</li></ul>
    <h2>What it is based on</h2><ul><li><b>Rules:</b> the <a href="https://www.nj.gov/mvc/pdf/license/drivermanual.pdf">2026 New Jersey Driver Manual</a>, read in full apart from the motorcycle chapter, MVC locations and document checklists. Page numbers are the printed ones.</li><li><b>Real wording:</b> the MVC's <a href="https://www.nj.gov/mvc/license/sample_knowledge_test.htm">sample test</a>, all 19 questions, used in the mocks.</li><li><b>Error rates:</b> NJ MVC Quiz's <a href="https://www.njmvcquiz.com/blog/hardest-nj-permit-test-questions">hardest questions</a> and <a href="https://www.njmvcquiz.com/blog/most-missed-questions-nj-driving-test">most missed</a> lists, fall 2026. Practice attempts by the general public, not exam results.</li><li><b>UK instincts:</b> a comparison of the manual with the Highway Code and British licensing rules. Nobody publishes error rates for UK drivers, so this part is judgement.</li></ul>
    <h2>Limits</h2><ul><li>The MVC does not publish how the 50 questions are divided by topic. The mock spreads them evenly.</li><li>The mock leans toward traps, so it should feel harder than the real thing. The pass estimate assumes the two are alike.</li><li>The live test may still carry older wording. The sample test says two seconds where the manual says three.</li><li>The time estimates start as guesses and adjust to your own pace.</li></ul></section>`;
  }

  function route() {
    const h = location.hash.slice(1) || "plan";
    if (h === "run" && run) { advance(); } else if (h === "run") { location.hash = "plan"; return; }
    else { run = null; (h === "sheet" ? viewSheet : h === "method" ? viewMethod : viewPlan)(); }
    window.scrollTo(0, 0);
  }
  addEventListener("hashchange", route);
  addEventListener("keydown", e => {
    if (!run || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^[1-4]$/.test(e.key)) { const b = el.querySelectorAll(".opt")[e.key - 1]; if (b && !b.disabled) b.click(); }
    else if (e.key.toLowerCase() === "s" && document.getElementById("sure")) lock(true);
    else if (e.key.toLowerCase() === "g" && document.getElementById("guess")) lock(false);
  });
  window.__prep = { S: () => S, pending, nextDrill, passChance, buildMock, grade, ALL, B, proven, required };
  route(); connect();
})();
