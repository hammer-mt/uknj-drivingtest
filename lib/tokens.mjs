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
const cache = new WeakMap();
export function fill(text, page) {
  if (text == null || !String(text).includes('{')) return text;
  const st = page.state || page;
  let m = cache.get(st); if (!m) cache.set(st, (m = tokenMap(st)));
  return String(text).replace(/(\b[Aa]n? )?\{([A-Za-z]+)\}/g, (_, a, t) => {
    if (!(t in m)) throw new Error(`unknown token {${t}}`);
    return a ? `${a[0] === 'A' ? article(m[t])[0].toUpperCase() + article(m[t]).slice(1) : article(m[t])} ${m[t]}` : m[t];
  });
}
