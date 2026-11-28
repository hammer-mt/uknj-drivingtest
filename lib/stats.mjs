// What a reader has shown us so far, from every attempt on one page. The latest answer to each question wins.
import { buildPool } from './mocktest.mjs';

export const TOPIC_NAMES = { signs: 'Signs', 'signals-markings': 'Signals and markings', 'right-of-way': 'Right of way', speed: 'Speed', parking: 'Parking', 'turns-lanes': 'Turns and lanes', 'sharing-road': 'Sharing the road', 'school-emergency': 'School buses and emergency vehicles', 'alcohol-drugs': 'Alcohol and drugs', 'phones-belts-kids': 'Phones, belts and child seats', 'night-weather': 'Night and weather', highway: 'Freeways', 'licensing-law': 'License law', gdl: 'Graduated licensing', 'points-penalties': 'Points and penalties', 'vehicle-crash': 'Vehicle and crashes', 'state-quirks': 'State quirks', 'seniors-medical': 'Health and aging', 'documents-process': 'Process and paperwork', motorcycle: 'Motorcycle', moped: 'Moped', 'cdl-general': 'CDL general', 'cdl-airbrakes': 'Air brakes', 'cdl-combination': 'Combination vehicles', 'cdl-hazmat': 'Hazmat', 'cdl-passenger': 'Passenger', 'cdl-schoolbus': 'School bus', 'cdl-tanker': 'Tank vehicles', 'cdl-doubles': 'Doubles and triples', 'cdl-pretrip': 'Pre-trip and skills', 'cdl-state': 'State CDL rules', 'rv-heavy': 'RV and towing', 'for-hire': 'Driving for hire' };

export function computeStats(page, attempts) {
  const list = attempts.filter((a) => a && a.state === page.state.slug && a.segment === page.segment.slug).sort((a, b) => a.at.localeCompare(b.at));
  if (!list.length) return null;
  const byId = new Map(buildPool(page).questions.map((q) => [q.id, q]));
  const latest = new Map();
  for (const a of list) for (const [id, pick, ok, h] of a.rows) if (byId.get(id)?.h === h) latest.set(id, { pick, ok }); // a question edited since is ignored
  if (!latest.size) return null;
  const topics = {};
  for (const [id, r] of latest) { const t = (topics[byId.get(id).topic] ??= { n: 0, c: 0 }); t.n++; t.c += r.ok; }
  const all = Object.entries(topics).map(([topic, v]) => ({ topic, name: TOPIC_NAMES[topic] || topic, ...v, rate: v.c / v.n }));
  const weak = all.filter((t) => t.c < t.n).sort((a, b) => (b.n - b.c) - (a.n - a.c) || a.rate - b.rate);
  const missed = [...latest].filter(([, r]) => !r.ok).map(([id, r]) => ({ q: byId.get(id), pick: r.pick }));
  return { seen: [...latest.keys()], last: list.at(-1), first: list[0], count: list.length, history: list.map((a) => ({ at: a.at, score: a.score, total: a.total, pass: a.pass })), topics: all.sort((a, b) => a.rate - b.rate), weak, missed, strong: all.filter((t) => t.c === t.n && t.n > 1) };
}
