// {State}, {agency} and friends inside authored text. Unknown tokens throw so a typo fails the build, not the reader.
export function tokenMap(state) {
  const k = state.knowledgeTest;
  return {
    State: state.name, abbr: state.abbr, agency: state.agency.short, agencyFull: state.agency.name, office: state.agency.officeTerm,
    permit: state.terms.permit, intermediate: state.terms.intermediate, fullLicense: state.terms.full,
    knowledgeTest: state.terms.knowledgeTest, roadTest: state.terms.roadTest,
    questions: k.questions, pass: k.passCorrect, passPercent: `${Math.round(k.passPercent)}%`, learnerAge: state.gdl.learner.minAge, handbook: state.handbook.title.replace(/^the\s+/i, ''),
  };
}
// "a UAE license", "an Indian license", "an 18-question test", "an MVD office", "a Utah license"
export function article(x) {
  const w = String(x).trim();
  if (/^(8|11|18)(?!\d)|^8\d(?!\d)/.test(w)) return 'an';
  if (/^[A-Z]{2,}\b/.test(w) && !/^(UAE|UK|US)\b/.test(w)) return /^[AEFHILMNORSX]/.test(w) ? 'an' : 'a'; // said letter by letter
  if (/^(eu|one\b|u\.?s\b|uk\b|ukr|uae\b|ugan|urug|ut|uni(?![nm])|use)/i.test(w)) return 'a';
  return /^[aeiou]|^hour|^honest/i.test(w) ? 'an' : 'a';
}
export const TOKENS = ['State', 'abbr', 'agency', 'agencyFull', 'office', 'permit', 'intermediate', 'fullLicense', 'knowledgeTest', 'roadTest', 'questions', 'pass', 'passPercent', 'learnerAge', 'handbook'];
const cache = new WeakMap(); const pageCache = new WeakMap();
// The test on a page can differ from the state's ordinary one (people already licensed, younger drivers), so {questions} and {pass} follow
// the page. mocktest.mjs hands over its examSpec, because importing it here would be a circle.
let specFor = null;
export const useSpec = (fn) => { specFor = fn; };
function mapFor(page) {
  const st = page.state || page;
  let m = cache.get(st); if (!m) cache.set(st, (m = tokenMap(st)));
  if (!page.def || !specFor || (page.def.exam && page.def.exam !== 'car')) return m;
  let p = pageCache.get(page);
  if (!p) {
    const e = specFor(page); const k = st.knowledgeTest; const base = e.questions === k.questions || e.sections; // separate sign tests are named, not added in
    const extra = e.sections && e.questions !== k.questions ? e.sections.filter((x) => x.kind === 'signs').map((x) => ` (plus ${x.pass} of ${x.questions} on a separate sign test)`).join('') : '';
    pageCache.set(page, (p = { ...m, ...(base ? {} : { questions: e.questions, pass: e.pass, passPercent: `${Math.round((100 * e.pass) / e.questions)}%` }), about: st.decisions && !st.decisions.countPublished && e.questions === k.questions, extra }));
  }
  return p;
}
// plain: question text, where a count stands alone.
export function fill(text, page, { plain = false } = {}) {
  if (text == null || !String(text).includes('{')) return text;
  const m = mapFor(page); let s = String(text);
  if (!plain && m.extra) s = s.replace(/\{pass\}( correct answers| correct| right| needed to pass| to pass)?(?! of )/, (x) => x + m.extra);
  return s.replace(/(\b[Aa]n? )?\{([A-Za-z]+)\}/g, (all, a, t, at, whole) => {
    if (!TOKENS.includes(t)) throw new Error(`unknown token {${t}}`);
    let v = m[t];
    if (!plain && t === 'questions' && m.about && !a && /^ (questions|multiple|items|written)/.test(whole.slice(at + all.length)) && !/about $/i.test(whole.slice(0, at))) v = `about ${v}`;
    return a ? `${a[0] === 'A' ? article(v)[0].toUpperCase() + article(v).slice(1) : article(v)} ${v}` : v;
  });
}
