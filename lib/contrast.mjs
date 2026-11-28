// Compares what a driver from a given country is used to with what one state requires.
// Pure functions over structured facts: no prose is invented, and a missing fact drops the comparison.
import { article } from './tokens.mjs';

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const kmhToMph = (k) => Math.round(k / 1.609344);
const mphToKmh = (m) => Math.round(m * 1.609344);
const ftToM = (f) => (f * 0.3048 < 10 ? Math.round(f * 3.048) / 10 : Math.round(f * 0.3048));
const bac = (n) => `${n.toFixed(Math.max(2, (String(Math.round(n * 1e4) / 1e4).split('.')[1] || '').length))}%`;
// Some states ask for a translation, some refuse one, some need none.
function translationTrap(country, state) {
  const t = state.foreign.translation || '';
  if (/not in English or Spanish/i.test(t) && SPANISH.has(country.iso2)) return 'Yours is in Spanish, so it should need no translation here.';
  return !t || /^(no\b|none|not )|does not (accept|require|list)|not required|none (is )?required|publishes? (no|a rule)|no (general |separate )?(translation )?rule/i.test(t) ? 'Check what this office accepts before you pay a translator.' : 'Sort out the translation before you book an appointment.';
}
const SPANISH = new Set(['MX', 'CO', 'VE', 'PE', 'EC', 'BO', 'CL', 'AR', 'UY', 'PY', 'CR', 'PA', 'NI', 'HN', 'GT', 'SV', 'DO', 'CU', 'ES']);
export const homeSpeed = (c, v) => (c.facts.speedUnit === 'mph' ? `${v} mph` : `${v} km/h (${kmhToMph(v)} mph)`);
const stateSpeed = (c, v) => (c.facts.speedUnit === 'mph' ? `${v} mph` : `${v} mph (${mphToKmh(v)} km/h)`);
// "the United Kingdom", but "Japan"
const THE = /^(United|Netherlands|Philippines|Bahamas|Dominican|Democratic|Czech Republic|Marshall|Federated|Freely)/;
export const inCountry = (c) => (THE.test(c.name) ? `the ${c.name}` : c.name);
const rorBanned = (s) => /^(illegal|not allowed|not permitted|prohibited|banned|no[,. ])/i.test(s.roadRules.rightOnRed || '');

// Each item: { key, title, home, here, trap, topic, weight }
export function contrasts(country, state) {
  const c = country.facts; const r = state.roadRules; const out = [];
  const add = (key, topic, weight, title, home, here, trap) => { if (home && here) out.push({ key, topic, weight, title, home, here, trap }); };
  const N = inCountry(country); const NN = N[0].toUpperCase() + N.slice(1); const S = state.name;

  add('side', 'turns-lanes', 10, 'Side of the road',
    c.side === 'left' ? `${NN} drives on the left.` : null,
    `${S} drives on the right. Right turns are the tight turn and left turns cross oncoming traffic.`,
    'Most wrong-side errors happen in the first seconds after leaving a parking lot, a one-way street or a fuel station, when there is no other traffic to copy.');
  if (r.speed.residential != null && c.speedUrban != null) {
    const homeMph = c.speedUnit === 'mph' ? c.speedUrban : kmhToMph(c.speedUrban);
    add('speed-urban', 'speed', homeMph !== r.speed.residential ? 8 : 4, 'Default limit on residential streets',
      `${homeSpeed(country, c.speedUrban)} is the usual built-up limit in ${N}.`,
      `${stateSpeed(country, r.speed.residential)} where nothing else is posted.`,
      homeMph > r.speed.residential ? `Driving at your usual speed puts you about ${homeMph - r.speed.residential} mph over the limit.` : homeMph < r.speed.residential ? 'You may be marked down for holding up traffic if you stay at your usual speed.' : c.speedUnit === 'mph' ? 'The limit is the same as at home. What changes is how often it is posted and how strictly school zones are enforced.' : 'It is about the same speed, but the number on the sign is lower because it is in miles per hour.');
  }
  if (r.speed.ruralInterstate != null) {
    add('speed-motorway', 'speed', 6, 'Freeway limit',
      c.speedMotorway != null ? `${homeSpeed(country, c.speedMotorway)} is the usual motorway limit in ${N}.` : c.speedNote ? `${c.speedNote}` : null,
      `Up to ${stateSpeed(country, r.speed.ruralInterstate)} on rural interstates${r.speed.urbanInterstate != null && r.speed.urbanInterstate !== r.speed.ruralInterstate ? `, up to ${r.speed.urbanInterstate} mph on urban ones` : ''}.`,
      'Posted signs control, and limits drop without warning near cities. There is no general right to drive faster than the sign.');
  }
  if (c.speedUnit === 'km/h') add('units', 'speed', 9, 'Units', `Signs and speedometers in ${N} use km/h and meters.`, `${S} signs are in mph, miles and feet. The written test asks for distances in feet.`, 'A “50” sign is 80 km/h. Learn the feet figures as plain numbers; do not convert during the test.');
  if (c.bacGeneral != null && r.bac.adult != null) {
    const lower = c.bacGeneral < r.bac.adult - 1e-9; const same = Math.abs(c.bacGeneral - r.bac.adult) < 1e-9;
    add('bac', 'alcohol-drugs', lower ? 8 : 5, 'Alcohol limit',
      c.bacGeneral === 0 ? `${NN} has a zero limit${c.bacNote ? ` (${c.bacNote.replace(/\.$/, '')})` : ''}.` : `${bac(c.bacGeneral)} is the general limit in ${N}${c.bacNote ? ` (${c.bacNote.replace(/\.$/, '')})` : ''}.`,
      `${bac(r.bac.adult)} for drivers 21 and over${r.bac.under21 != null ? `, ${r.bac.under21 === 0 ? 'zero' : bac(r.bac.under21)} under 21` : ''}. You can be convicted below the limit if you are impaired.`,
      lower ? `The test wants ${S}’s number, not the stricter one you know.` : same ? 'Same number, but the under-21 rule, implied consent and open-container rules are different.' : `${S} is stricter than you are used to.`);
  }
  if (c.turnOnRed === 'never' || c.turnOnRed === 'arrow-or-sign-only') {
    add('ror', 'turns-lanes', 9, 'Turning on a red light',
      c.turnOnRed === 'never' ? `A red light in ${N} means no movement at all.` : `${NN} only allows it where a sign or arrow says so.`,
      r.rightOnRed, rorBanned(state) ? null : 'Examiners watch for two opposite mistakes: rolling through without the full stop, and sitting still when the turn is legal and clear.');
  }
  if (c.schoolBusLaw !== 'similar-to-us') add('bus', 'school-emergency', 10, 'Stopped school buses', c.schoolBusLaw === 'none' ? `${NN} has no law making everyone stop for a school bus.` : `${NN} has only a limited rule for school buses.`, r.schoolBus, 'This is the single most expensive rule to learn by accident, and it is on nearly every test.');
  if (c.allWayStop !== 'common') add('allway', 'right-of-way', 9, 'All-way stops', c.allWayStop === 'none' ? `${NN} does not use all-way stops.` : `All-way stops are rare in ${N}.`, 'Every driver stops fully. First to stop goes first. If two stop together, the driver on the left yields to the driver on the right.', 'Slowing to a crawl is not stopping. A rolling stop is an automatic failure in many road tests.');
  if (c.priorityRule === 'priority-to-right') add('priority', 'right-of-way', 8, 'Who goes first at a junction', `Unmarked junctions in ${N} give priority to traffic from the right.`, 'At a junction with no signs or signals you yield to a vehicle already there, and to the vehicle on your right if you arrive together. A driver facing a stop or yield sign waits for everyone on the through road. A few states add rules for unpaved or larger roads.', 'Do not brake for side streets on your right when you are on the through road and they have a stop sign.');
  if (c.priorityRule === 'priority-to-left') add('priority', 'right-of-way', 8, 'Who goes first at a junction', `Priority in ${N} goes to traffic from the left.`, 'Arriving together at a junction with no signs, you yield to the vehicle on your right.', 'This is the reverse of your habit.');
  if (c.roundabouts === 'common' && r.roundabouts) add('roundabouts', 'right-of-way', 6, 'Roundabouts', `Roundabouts are everywhere in ${N}.`, r.roundabouts, c.side === 'left' ? 'Traffic circulates counterclockwise here and you yield to traffic coming from your left.' : 'Signal to the right before you leave, and choose your lane before you enter.');
  if (c.centerLine === 'white') add('paint', 'signals-markings', 7, 'Paint colors', `Center lines in ${N} are white.`, 'Yellow lines separate traffic going in opposite directions. White lines separate lanes going the same way.', 'A solid or broken yellow line on your left is normal. A yellow line on your right means you are on the wrong side of the road.');
  if (c.signFamily === 'vienna') add('signs', 'signs', 7, 'Sign shapes', `${NN} uses red-bordered triangles for warnings and red circles for prohibitions.`, 'Warnings are yellow diamonds, regulations are mostly white rectangles with words, and work zones are orange.', 'Many rules are written in English words on the sign, so reading speed matters.');
  if (c.handheldBan === true && r.phone.handheldBan === false) add('phone', 'phones-belts-kids', 5, 'Phones', `${NN} bans handheld phones.`, r.phone.note || 'No statewide handheld ban for adults, but texting rules still apply.', 'Keep your stricter habit, but answer the test with the state rule.');
  if (c.handheldBan === false && r.phone.handheldBan === true) add('phone', 'phones-belts-kids', 7, 'Phones', `${NN} has no general handheld ban.`, r.phone.note || 'Handheld phone use is illegal while driving.', 'Being stopped at a light still counts as driving in most cases.');
  if (c.transmission === 'manual' && !state.decisions?.noRoadTest) add('gearbox', 'licensing-law', 3, 'Automatic cars', `Most test cars in ${N} are manual.`, 'You can take the road test in an automatic, and an ordinary car license covers manual cars too. (An automatic-only code is added only for a physical condition.)', 'Your left foot has no job. Keep it away from the brake.');
  if (c.passingOnRight === 'illegal') add('passright', 'highway', 5, 'Passing on the right', `Passing on the inside is generally illegal in ${N}.`, r.keepRight || 'Other drivers may legally pass you on the right on multi-lane roads.', 'Check the right mirror and shoulder before every lane change, even from the fast lane.');
  if (c.headlightFlash) add('flash', 'night-weather', 3, 'Flashing your headlights', c.headlightFlash, 'There is no official “go ahead” flash. Use the right-of-way rules, not signals from other drivers.', state.decisions?.noRoadTest ? 'Do not move because someone flashed you.' : 'Do not move because someone flashed you during the road test.');
  if (r.parking.hydrantFeet != null) add('hydrant', 'parking', c.speedUnit === 'km/h' ? 6 : 5, 'Fire hydrants', c.speedUnit === 'km/h' ? 'Any hydrant distance you learned at home was in meters and will not match.' : 'You may never have been tested on hydrant distance.', `Stay at least ${r.parking.hydrantFeet} feet (${ftToM(r.parking.hydrantFeet)} m) from a hydrant.`, 'Curbs are often unpainted, so look for the hydrant itself.');
  if (!c.licenceInEnglish) add('language', 'documents-process', 6, 'License language', `Your ${country.demonym} license is not issued in English.`, state.foreign.translation || state.foreign.idpNote, translationTrap(country, state));
  if (r.openContainer) add('container', 'alcohol-drugs', 4, 'Open containers', 'Rules on passengers drinking in a moving car may be looser or stricter where you learned.', r.openContainer, 'US states treat an opened bottle in the car as its own question, separate from whether the driver has been drinking. Learn this state’s answer.');
  return out.sort((a, b) => b.weight - a.weight);
}

// Questions built from the same facts. `seed` only affects distractor order, which is shuffled again at run time.
export function contrastQuestions(country, state) {
  const c = country.facts; const r = state.roadRules; const out = [];
  const N = inCountry(country); const NN = N[0].toUpperCase() + N.slice(1); const D = country.demonym; const S = state.name;
  const push = (key, topic, q, correct, wrongs, why) => {
    const seen = new Set([correct]); const opts = [];
    for (const w of wrongs) if (w && !seen.has(w)) { seen.add(w); opts.push(w); }
    if (opts.length < 2) return;
    const options = [correct, ...opts.slice(0, 3)];
    const rot = (key.length + state.slug.length + country.slug.length) % options.length;
    const rotated = options.map((_, i) => options[(i + rot) % options.length]);
    out.push({ id: `x-${key}`, topic, q, options: rotated, answer: rotated.indexOf(correct), why, traits: [], group: 'contrast' });
  };
  const mph = (v) => `${v} mph`;

  if (r.speed.residential != null && c.speedUrban != null) {
    const v = r.speed.residential; const home = c.speedUnit === 'mph' ? c.speedUrban : kmhToMph(c.speedUrban);
    const homeRound = Math.round(home / 5) * 5;
    push('speed-res', 'speed', `You are used to ${article(homeSpeed(country, c.speedUrban))} ${homeSpeed(country, c.speedUrban)} town limit in ${N}. There is no speed sign on ${article(S)} ${S} residential street. What is the limit?`, mph(v), [homeRound !== v ? mph(homeRound) : null, mph(v + 10), v - 5 >= 15 ? mph(v - 5) : null, mph(v + 5), mph(v + 15)], `${S}’s default on residential streets is ${mph(v)}${c.speedUnit === 'km/h' ? `, about ${mphToKmh(v)} km/h` : ''}. ${homeRound !== v ? `The ${D} figure is close enough to feel right and is the usual wrong answer.` : c.speedUnit === 'mph' ? 'It matches the limit you know.' : 'It is about the same speed you know, written as a smaller number because signs are in miles per hour.'}`);
  }
  if (c.speedUnit === 'km/h' && r.speed.ruralInterstate != null) {
    const v = r.speed.ruralInterstate;
    push('units', 'speed', `${cap(article(S))} ${S} freeway sign reads “SPEED LIMIT ${v}”. Roughly what speed is that in the unit you are used to?`, `About ${mphToKmh(v)} km/h`, [`${v} km/h`, `About ${kmhToMph(v)} km/h`, `About ${mphToKmh(v) + 25} km/h`], `US signs are in miles per hour. ${v} mph is about ${mphToKmh(v)} km/h. Multiply by 1.6.`);
  }
  if (c.bacGeneral != null && r.bac.adult != null) {
    const v = r.bac.adult; const opts = [c.bacGeneral, 0.08, 0.05, 0.1, 0.02].filter((x) => Math.abs(x - v) > 1e-9).map((x) => (x === 0 ? '0.00% (zero)' : bac(x)));
    push('bac', 'alcohol-drugs', `A friend from ${N} who is 30 asks at what blood alcohol level ${article(S)} ${S} driver is automatically over the limit. What do you say?`, bac(v), opts, `${S}’s per se limit for drivers 21 and over in an ordinary vehicle is ${bac(v)}. ${Math.abs(c.bacGeneral - v) > 1e-9 ? `The ${c.bacGeneral === 0 ? 'zero limit' : bac(c.bacGeneral)} you know is the ${D} rule.` : 'It matches the figure you know, but you can still be convicted at a lower level if you are impaired.'}`);
  }
  if (r.bac.under21 != null) {
    const v = r.bac.under21; const f = (x) => (x === 0 ? '0.00% (any amount)' : bac(x));
    const opts = [r.bac.adult, c.bacNovice, c.bacGeneral, 0.02, 0.05, 0.04, 0.01].filter((x) => x != null && Math.abs(x - v) > 1e-9).map(f);
    push('bac21', 'alcohol-drugs', `A 19-year-old ${D} student is driving in ${S}. Which alcohol limit applies?`, f(v), opts, `Drivers under 21 are held to ${f(v)} in ${S}. The legal drinking age in the US is 21, whatever it is in ${N}.`);
  }
  if ((c.turnOnRed === 'never' || c.turnOnRed === 'arrow-or-sign-only') && r.rightOnRed && !rorBanned(state)) {
    const where = state.abbr === 'NY' ? ' outside New York City' : '';
    push('ror', 'turns-lanes', `You reach a steady red light in ${S}${where}, in the right lane, wanting to turn right. No sign forbids it. What is legal?`, 'Stop completely, yield to everyone, then turn right', ['Wait for green, because red always means stay stopped', 'Slow down and turn if no one is coming, without stopping', 'Turn only if a green arrow or a special sign allows it'], `In ${S} you may turn right on a steady red circle after a full stop and after yielding, unless a sign says otherwise. Waiting for green is the ${D} habit; rolling through is the ticket.`);
  }
  if (c.side === 'left') {
    push('side-exit', 'turns-lanes', `You pull out of an empty ${S} parking lot and turn left onto a two-way street. Where should you finish the turn?`, 'On the right half of the road, to the right of the yellow line', ['On the left half of the road, as close to the curb as you can', 'In the middle until you see which side other cars use', 'On the left half, then cross at the next intersection'], 'US traffic keeps right. A left turn is the wide turn across the oncoming lane. Empty roads are where drivers who learned on the left go wrong.');
    push('side-circle', 'right-of-way', `You enter a modern roundabout in ${S}. Which way do you look for the traffic you must yield to?`, 'To your left, because traffic circulates counterclockwise', ['To your right, because traffic circulates clockwise', 'Straight ahead, because entering traffic has priority', 'Both ways equally, because it works like an all-way stop'], 'With right-hand traffic, circulating vehicles come from your left. You yield to them before you enter.');
    if (state.abbr !== 'ME') push('side-park', 'parking', `On an ordinary two-way ${S} street, which way must your parked car face?`, 'The same direction as traffic on that side of the road', ['Either direction, as long as it is within the lines', 'Toward oncoming traffic, so you can see when leaving', 'Either direction in daylight, with traffic at night'], 'Parking against the flow is an offense on two-way streets. It is a common first ticket for drivers from places where it is tolerated.');
  }
  if (c.centerLine === 'white') push('paint', 'signals-markings', `On ${article(S)} ${S} road there is a double solid yellow line on your left and a broken white line on your right. What does that tell you?`, 'Oncoming traffic is to your left, and another lane going your way is to your right', ['You are on a one-way street with two lanes', 'The lane on your left is reserved for buses', 'You are driving on the wrong side of the road'], 'A double solid yellow line divides traffic moving in opposite directions. White separates lanes moving the same way. Where you learned, both would be white.');
  if (c.schoolBusLaw !== 'similar-to-us' && r.schoolBus) push('bus', 'school-emergency', `A school bus ahead of you on a two-lane undivided ${S} road stops with its red lights flashing. What must you do?`, 'Stop well back and stay stopped for as long as the red lights are flashing', ['Pass slowly if you can see that no child is crossing', 'Stop only if you are following, not if you are coming the other way', 'Sound the horn, then pass with extra clearance'], `On an undivided two-lane road everyone stops, in both directions. ${c.schoolBusLaw === 'limited' ? `The rule you know in ${N} is narrower, which is why new arrivals get caught.` : `${NN} has no equivalent rule, which is why new arrivals get caught.`}`);
  if (c.allWayStop !== 'common') push('allway', 'right-of-way', `You and another driver reach an all-way stop in ${S} at the same moment. They are on your left. Who goes first?`, 'You do, because you are the driver on the right', ['They do, because traffic from the left has priority', 'Whoever is on the wider road', 'Whoever flashes their headlights second'], 'When two vehicles arrive together, the driver on the left yields to the driver on the right. Otherwise first to stop is first to go.');
  if (c.priorityRule === 'priority-to-right') push('priority', 'right-of-way', `You are on ${article(S)} ${S} through road. A car waits at a stop sign on a side street to your right. What do you do?`, 'Continue, watching the car, because it must wait for you', ['Brake and let it out, because it is coming from your right', 'Stop at the junction and wave it through', 'Change lanes to the left so it can merge'], `The stop sign controls that driver. ${D} drivers sometimes stop for the car on the right out of habit and get hit from behind.`);
  if (r.highBeams.oncomingFeet != null) {
    const v = r.highBeams.oncomingFeet; const f = (x) => `${x} feet`;
    push('beams', 'night-weather', `At night in ${S}, how far from an oncoming vehicle must you switch from high beams to low beams?`, `Within ${f(v)}`, [`Within ${f(Math.round(v * 0.3048 / 10) * 10)}`, `Within ${f(v === 500 ? 1000 : 500)}`, `Within ${f(v === 200 ? 300 : 200)}`, `Within ${f(100)}`], `The ${S} figure is ${f(v)}${c.speedUnit === 'km/h' ? `, about ${ftToM(v)} meters` : ''}. The test asks in feet.`);
  }
  if (r.parking.hydrantFeet != null) {
    const v = r.parking.hydrantFeet; const f = (x) => `${x} feet`;
    push('hydrant', 'parking', `How close to a fire hydrant may you park in ${S}?`, `No closer than ${f(v)}`, [v !== 5 ? 'No closer than 5 feet' : null, v !== 10 ? 'No closer than 10 feet' : null, v !== 15 ? 'No closer than 15 feet' : null, v !== 25 ? 'No closer than 25 feet' : null, 'Any distance, if the curb is not painted red'], `${S} requires ${f(v)}${c.speedUnit === 'km/h' ? ` (${ftToM(v)} m)` : ''}. Most hydrants have no painted curb, so look for the hydrant itself.`);
  }
  if (r.turnSignalFeet != null) {
    const v = r.turnSignalFeet; const f = (x) => `${x} feet`;
    push('signal', 'turns-lanes', `How far before a turn must you signal on an ordinary ${S} street?`, `At least ${f(v)}`, [v !== 50 ? 'At least 50 feet' : null, v !== 100 ? 'At least 100 feet' : null, v !== 200 ? 'At least 200 feet' : null, v !== 300 ? 'At least 300 feet' : null, 'Only when other traffic is present'], `${S} requires the signal for at least ${f(v)}${c.speedUnit === 'km/h' ? `, about ${ftToM(v)} meters` : ''}, before you turn.`);
  }
  if (c.handheldBan === false && r.phone.handheldBan === true) push('phone', 'phones-belts-kids', `You are driving in ${S} and your phone rings. Which is legal for an adult driver?`, 'Answering with a hands-free system', ['Typing a short reply while moving slowly', 'Scrolling to find who called while moving', 'Holding the phone up to watch a video while moving'], `${S} bans handheld use. ${NN} does not, so this one is missed often.`);
  if (c.transmission === 'manual' && !state.decisions?.noRoadTest) push('gearbox', 'licensing-law', `You pass the ${S} road test in a rented automatic. Your license has no restriction codes. What may you drive?`, 'Cars with automatic or manual transmissions', ['Automatic cars only, until you retest', 'Automatic cars only, for the first two years', 'Manual cars only with a supervising driver'], `An ordinary US car license covers automatic and manual cars. In ${N} an automatic-only test may restrict you; here it does not.`);
  return out;
}
