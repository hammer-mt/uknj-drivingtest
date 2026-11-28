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
export const TOKENS = ['State', 'abbr', 'agency', 'agencyFull', 'office', 'permit', 'intermediate', 'fullLicense', 'knowledgeTest', 'roadTest', 'questions', 'pass', 'passPercent', 'learnerAge', 'handbook'];
const cache = new WeakMap();
export function fill(text, page) {
  if (text == null || !String(text).includes('{')) return text;
  const st = page.state || page;
  let m = cache.get(st); if (!m) cache.set(st, (m = tokenMap(st)));
  return String(text).replace(/\{([A-Za-z]+)\}/g, (_, t) => { if (!(t in m)) throw new Error(`unknown token {${t}}`); return m[t]; });
}
