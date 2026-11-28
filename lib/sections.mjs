// Turns one part of a state dossier into readable HTML. Each returns { id, title, body } or null when there is nothing verified to show.
import { h, list } from './html.mjs';
import { testsFor, situationTests, isCase } from './verdict.mjs';

const has = (v) => v != null && v !== '' && !(Array.isArray(v) && !v.length);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const pctBac = (n) => (n === 0 ? 'Zero (any amount)' : `${n.toFixed(Math.round(n * 1000) % 10 ? 3 : 2)}%`);
const mph = (n) => (n == null ? null : `${n} mph`);
const ft = (n) => (n == null ? null : `${n} feet`);
const yes = (b, t = 'Yes', f = 'No') => (b == null ? null : b ? t : f);
const months = (n) => (n == null ? null : n === 0 ? 'No minimum' : n % 12 === 0 && n >= 12 ? `${n / 12} year${n === 12 ? '' : 's'}` : `${n} month${n === 1 ? '' : 's'}`);
const WAIVE = { required: 'Required', waived: 'Waived', conditional: 'Depends on your case', unknown: null };
const ASK = { ...WAIVE, unknown: 'Ask first' };

export function table(rows) {
  const r = rows.filter(([, v]) => has(v));
  if (!r.length) return null;
  return h`<div class="scroll"><table class="facts"><tbody>${r.map(([k, v]) => h`<tr><th scope="row">${k}</th><td>${Array.isArray(v) ? h`<ul>${v.map((x) => h`<li>${x}</li>`)}</ul>` : v}</td></tr>`)}</tbody></table></div>`;
}
const bullets = (title, items) => (has(items) ? h`<h3>${title}</h3><ul>${items.map((i) => h`<li>${i}</li>`)}</ul>` : '');
const para = (title, text) => (has(text) ? h`<h3>${title}</h3><p>${text}</p>` : '');
const sec = (id, title, ...parts) => { const p = parts.filter((x) => x != null && x !== '' && x !== false); return p.length ? { id, title, body: p } : null; };

// The law sheet, grouped by the same topics the test is scored on so a weak topic can link straight to its rules.
export function lawGroups(s) {
  const r = s.roadRules; const sp = r.speed; const p = r.parking;
  return [
    { topic: 'speed', title: 'Speed', rows: [['Residential', mph(sp.residential)], ['Business district', mph(sp.business)], ['School zone', sp.school], ['Two-lane rural', mph(sp.ruralTwoLane)], ['Urban interstate', mph(sp.urbanInterstate)], ['Rural interstate', mph(sp.ruralInterstate)], ['Alley', mph(sp.alley)], ['Note', sp.note]] },
    { topic: 'right-of-way', title: 'Right of way', rows: [['Pedestrians', r.pedestrians], ['Roundabouts', r.roundabouts], ['Yellow light', r.yellowLight]] },
    { topic: 'turns-lanes', title: 'Turns and lanes', rows: [['Right on red', r.rightOnRed], ['Left on red', r.leftOnRed], ['U-turns', r.uTurn], ['Signal before turning', ft(r.turnSignalFeet)]] },
    { topic: 'school-emergency', title: 'School buses, emergency vehicles and railroads', rows: [['School bus', r.schoolBus], ['Move over', r.moveOver], ['Emergency vehicles', r.emergencyVehicles], ['Railroad crossings', r.railroad]] },
    { topic: 'alcohol-drugs', title: 'Alcohol and drugs', rows: [['Limit, 21 and over', r.bac.adult == null ? null : pctBac(r.bac.adult)], ['Limit, under 21', r.bac.under21 == null ? null : pctBac(r.bac.under21)], ['Limit in a commercial vehicle', r.bac.cdl == null ? null : pctBac(r.bac.cdl)], ['Refusing a test', r.bac.impliedConsent], ['First offense', r.bac.firstOffense], ['Open containers', r.openContainer], ['Cannabis', r.cannabis]] },
    { topic: 'phones-belts-kids', title: 'Phones, belts and child seats', rows: [['Phones', r.phone.note || yes(r.phone.handheldBan, 'Handheld use banned', 'No statewide handheld ban')], ['Phones under 18', r.phone.under18], ['Seat belts', r.seatBelt.note], ['Child seats', r.childSeat]] },
    { topic: 'parking', title: 'Parking', rows: [['From a hydrant', ft(p.hydrantFeet)], ['From a crosswalk', ft(p.crosswalkFeet)], ['From a stop sign', ft(p.stopSignFeet)], ['From a railroad', ft(p.railroadFeet)], ['From a fire station drive', ft(p.fireStationFeet)], ['From the curb', p.curbInches == null ? null : `Within ${p.curbInches} inches`], ['Note', p.note]] },
    { topic: 'night-weather', title: 'Night and weather', rows: [['Dim high beams for oncoming traffic', ft(r.highBeams.oncomingFeet)], ['Dim high beams when following', ft(r.highBeams.followingFeet)], ['Headlights', r.headlights], ['Winter', r.winter]] },
    { topic: 'highway', title: 'Freeways', rows: [['Keep right', r.keepRight], ['Following distance', r.followingDistance]] },
    { topic: 'sharing-road', title: 'Sharing the road', rows: [['Passing a cyclist', r.bicyclePassing]] },
    { topic: 'vehicle-crash', title: 'Crashes and insurance', rows: [['Report a crash', r.crashReport], ['Insurance', r.insurance]] },
    { topic: 'points-penalties', title: 'Points and penalties', rows: [['Points', s.reinstatement.points], ['Defensive driving', s.reinstatement.defensiveDriving]] },
    { topic: 'licensing-law', title: 'License law', rows: [['Renewal', s.renewal.cycleYears], ['After it expires', s.renewal.expiredGrace], ['When you must retest', s.renewal.retestAfter]] },
  ];
}

function skips(s, row) {
  const t = list(row.waives.map((w) => (w === 'road' ? s.terms.roadTest : s.terms.knowledgeTest))) || 'nothing certain'; const d = s.decisions?.rows?.[row.iso2] || s.decisions?.rows?.['*'];
  return !d || d.status === 'firm' || !row.waives.length ? t : d.status === 'partial' ? `${t}, only for ${d.who}` : d.status === 'listed' ? `${t} (may be waived)` : `${t} (not confirmed)`;
}
export const SECTIONS = {
  knowledge(s) {
    const k = s.knowledgeTest;
    return sec('knowledge-test', `The ${s.name} ${s.terms.knowledgeTest}`, table([
      ['Questions', `${k.questions}${(s.decisions ? !s.decisions.countPublished : s.unverified.some((u) => /^knowledgeTest\.questions/.test(u))) ? ' (usually reported; not published by the state)' : ''}`], ['Correct to pass', !s.decisions || (s.decisions.passPublished && s.decisions.countPublished) ? `${k.passCorrect} (${Math.round(k.passPercent)}%)` : s.decisions.passPublished ? `${Math.round(s.decisions.passPercent ?? k.passPercent)}% is published; usually ${k.passCorrect} of ${k.questions}` : `${k.passCorrect} (usually reported; not published by the state)`], ['Younger drivers', k.teenFormat ? `${k.teenFormat.questions} questions, ${k.teenFormat.passCorrect} to pass. ${k.teenFormat.note || ''}` : null], ['Already licensed elsewhere', s.decisions?.experienced ? `${s.decisions.experienced.questions} questions, ${s.decisions.experienced.pass} to pass` : null],
      ['Time limit', k.timeLimitMinutes ? `${k.timeLimitMinutes} minutes${s.decisions?.minutes === 'online' ? ' for the online version' : ''}` : null], ['Separately scored parts', k.sections.length ? k.sections.map((x) => `${x.name}${x.questions ? `: ${x.questions} questions` : ''}${x.passCorrect ? `, ${x.passCorrect} to pass` : ''}`) : null],
      ['Format', k.format], ['Online option', k.onlineNote || yes(k.onlineAvailable)], ['Languages', k.languageNote || (k.languages.length ? list(k.languages) : null)], ['Audio version', k.audioNote || yes(k.audioAvailable)],
      ['If you fail', k.retakeWait], ['Attempts', k.attempts], ['Retake fee', k.retakeFee], ['How long a pass lasts', k.validity]]));
  },
  road(s) {
    const r = s.roadTest;
    return sec('road-test', `The ${s.name} ${s.terms.roadTest}`, bullets('What you will be asked to do', r.maneuvers), bullets('What ends the test on the spot', r.autoFails), para('How it is scored', r.scoring), bullets('Your car has to have', r.vehicleRules), bullets('Not on this test', r.notTested), table([['Who gives the test', r.testers], ['Booking', r.appointment], ['If you fail', r.retakeWait], ['Attempts', r.attempts]]));
  },
  vision(s) { const v = s.visionTest; return sec('vision', 'Vision standard', table([['To pass', v.standard], ['Restricted license', v.restricted], ['Bioptic lenses', v.biopticNote || (v.bioptic === 'unknown' ? null : cap(v.bioptic.replace('-', ' ')))]])); },
  fees(s) { const f = s.fees; return sec('fees', 'What it costs', table([[cap(s.terms.permit), f.permit], ['License', f.license], [cap(s.terms.knowledgeTest), f.knowledge], [cap(s.terms.roadTest), f.road], ['Note', f.note]])); },
  documents(s) { const d = s.documents; return sec('documents', `Documents ${s.agency.short} will ask for`, table([['Identity', d.identity], ['Social Security', d.ssn], ['Address', d.residency], ['Note', d.note]])); },
  learner(s) {
    const l = s.gdl.learner;
    return sec('learner', `${cap(s.terms.permit)} rules`, table([[`${s.agency.short} calls it`, s.termsFull && s.termsFull.permit !== s.terms.permit ? s.termsFull.permit : null], ['Minimum age', l.minAge], ['Hold it for', months(l.holdMonths)], ['Supervised practice', l.practiceHours == null ? null : `${l.practiceHours} hours${l.nightHours ? `, ${l.nightHours} of them at night` : ''}`], ['Who can supervise', l.supervisor], ['Driver education', s.gdl.driverEd]]), bullets('To get it', l.requirements), bullets('While you hold it', l.restrictions));
  },
  intermediate(s) {
    const i = s.gdl.intermediate;
    return sec('intermediate', `${cap(s.terms.intermediate)} rules`, table([[`${s.agency.short} calls it`, s.termsFull && s.termsFull.intermediate !== s.terms.intermediate ? s.termsFull.intermediate : null], ['Minimum age', i.minAge], ['Night driving', i.curfew], ['Passengers', i.passengers], ['Phones', i.phone], ['Seat belts', i.seatBelt], ['How long it lasts', i.duration], ['Decal', s.gdl.decal], ['Penalties', s.gdl.penalties]]), bullets('To get it', i.requirements), bullets('Exceptions', i.exceptions));
  },
  full(s) { const f = s.gdl.full; return sec('full', 'Moving to an unrestricted license', table([['Minimum age', f.minAge]]), bullets('To get it', f.requirements)); },
  hardship(s) { return sec('hardship', 'Hardship, farm and school licenses', para('What exists', s.gdl.hardship)); },
  parentTaught(s) { return sec('parent-taught', 'Driver education and parent-taught courses', table([['Driver education', s.gdl.driverEd], ['Parent-taught or homeschool', s.gdl.parentTaught]])); },
  adult(s) { const a = s.adultFirst; return sec('adult', 'First license as an adult', h`<p>${a.summary}</p>`, table([['Age 18 to 20', a.age18to20], ['Age 21 and over', a.age21plus], ['Course', a.courseRequired], ['Permit', a.permitRequired], ['Practice', a.practiceRule]])); },
  newResident(s, page) {
    const n = s.newResident; const t = page?.def && situationTests(page); const own = page?.def && !page.country && isCase(page); const w = own ? ASK : WAIVE; const tag = own ? '' : ' (adults with a valid license from another state)';
    const k = own ? t?.knowledge : n.knowledgeTest; const r = own ? t?.road : n.roadTest;
    return sec('new-resident', `Moving your license to ${s.name}`, table([['Deadline', n.deadline], [cap(s.terms.knowledgeTest) + tag, w[k]], [cap(s.terms.roadTest) + tag, w[r]], ['Vision', WAIVE[n.vision]], ['Detail', n.note], ['If the old license has expired', n.expiredLicense]]), bullets('Bring', n.documents));
  },
  foreign(s, page) {
    const f = s.foreign; const t = page?.country ? testsFor(s, page.country) : s.decisions?.others || { knowledge: f.knowledgeTest, road: f.roadTest }; const tag = page?.country ? '' : ' (countries without an agreement)';
    return sec('foreign', `Driving in ${s.name} on a foreign license`, table([['Visitors', f.visitorRule], ['New residents', f.residentDeadline], ['International Driving Permit', f.idpNote || (f.idp === 'unknown' ? null : cap(f.idp.replace('-', ' ')))], [cap(s.terms.knowledgeTest) + tag, ASK[t.knowledge]], [cap(s.terms.roadTest) + tag, ASK[t.road]], ['Detail', f.note], ['Translation', f.translation], ['Your foreign license', f.surrender], ['Canada', f.canada]]), bullets('Bring', f.documents));
  },
  reciprocity(s) {
    const r = s.foreign.reciprocity;
    if (!r.length) return sec('reciprocity', 'Exchange agreements', h`<p>We found no published list of countries whose licenses ${s.name} exchanges without testing. Ask ${s.agency.short} before you book.</p>`);
    return sec('reciprocity', 'Exchange agreements', h`<div class="scroll"><table><thead><tr><th>License from</th><th>Skips</th><th>Conditions</th></tr></thead><tbody>${r.map((x) => h`<tr><th scope="row">${x.country}</th><td>${skips(s, x)}</td><td>${x.conditions || ''}</td></tr>`)}</tbody></table></div>`);
  },
  territories(s) { return sec('territories', 'Licenses from US territories', para(`In ${s.name}`, s.foreign.territories)); },
  immigration(s) {
    const i = s.immigration;
    return sec('immigration', 'Immigration status and your license', table([['Proof of lawful presence', yes(i.lawfulPresenceRequired, 'Required for a standard license', 'Not required for every license type')], ['Students and exchange visitors', i.students], ['DACA, TPS and parole', i.dacaTpsParole], ['Refugees and asylum', i.refugees], ['Expiration', i.limitedTerm], ['Status checks (SAVE)', i.saveNote], ['Without lawful presence', i.undocumentedEligible ? [i.undocumentedLicenseName, i.undocumentedNote].filter(has).join(': ') : i.undocumentedNote]]));
  },
  senior(s) { const v = s.senior; return sec('senior', `Renewing as an older driver in ${s.name}`, table([['Rules change at', v.ageTrigger ? `Age ${v.ageTrigger}` : null], ['Renewal cycle', v.renewalCycle], ['In person', v.inPerson], ['Vision test', v.vision], ['Knowledge test', v.knowledgeTest], ['Road test', v.roadTest], ['Medical review', v.medicalReview], ['Reports about a driver', v.report]])); },
  medical(s) { const m = s.medical; return sec('medical', 'Medical rules', table([['Seizures', m.seizure], ['Diabetes', m.diabetes], ['Doctors’ reports', m.physicianReporting], ['How review works', m.review]]), bullets('Restrictions that may be added', m.restrictions)); },
  renewal(s) { const r = s.renewal; return sec('renewal', 'Renewal and expired licenses', table([['Normal cycle', r.cycleYears], ['After it expires', r.expiredGrace], ['When you must retest', r.retestAfter], ['Online renewal', r.online]])); },
  reinstatement(s) { const r = s.reinstatement; return sec('reinstatement', `Getting a suspended license back in ${s.name}`, table([['Fee', r.fee], ['Retesting', r.retest], ['First DUI', r.duiFirst], ['Ignition interlock', r.ignitionInterlock], ['SR-22 or similar', r.sr22], ['Points', r.points], ['Habitual offenders', r.habitual], ['Restricted license meanwhile', r.hardshipLicense], ['Defensive driving', r.defensiveDriving]])); },
  motorcycle(s) { const m = s.motorcycle; return sec('motorcycle', `${s.name} motorcycle rules`, table([['Credential', m.credential], ['Minimum age', m.minAge], ['Permit', m.permit], ['Written test', m.knowledgeQuestions ? `${m.knowledgeQuestions} questions${m.knowledgePass ? `, ${m.knowledgePass} to pass` : ''}` : null], ['Skills test', m.skills], ['Training course', m.course], ['What the course waives', m.courseWaiver], ['Helmet', m.helmet], ['Eye protection', m.eye], ['Lane splitting and filtering', m.laneNote || (m.laneSplitting === 'unknown' ? null : cap(m.laneSplitting.replace(/-/g, ' ')))], ['Passengers', m.passengers], ['Three wheels', m.threeWheel], ['Moving from another state', m.outOfState], ['Fees', m.fees]]), bullets('Permit restrictions', m.permitRestrictions)); },
  moped(s) { const m = s.moped; return sec('moped', `${s.name} moped and scooter rules`, table([['What counts', m.definition], ['Credential', m.credential], ['Minimum age', m.minAge], ['Test', m.test]]), bullets('Restrictions', m.restrictions)); },
  cdl(s) { const c = s.cdl; return sec('cdl', `${s.name} CDL rules`, table([['Minimum age in state', c.minAgeIntrastate], ['General knowledge', c.generalQuestions ? `${c.generalQuestions} questions, ${c.generalPass} to pass` : null], ['Permit hold', c.clpHold], ['Skills test', c.skillsTest], ['Third-party testing', c.thirdParty], ['Languages', c.languages], ['Retakes', c.retake], ['Fees', c.fees], ['Non-domiciled CDLs', c.nonDomiciled], ['Military', c.militaryWaiver], ['Farm exemption', c.farmExemption], ['School bus', c.schoolBus]]), bullets(`Only in ${s.name}`, c.stateSpecific)); },
  forHire(s) { return s.forHire.exists ? sec('for-hire', s.forHire.name || 'For-hire license', para('What it is', s.forHire.note)) : sec('for-hire', 'Driving for hire', para('In this state', s.forHire.note)); },
  rv(s) { return sec('rv', 'Heavy RVs and trailers', table([['License', s.nonCommercialHeavy.name], ['Rule', s.nonCommercialHeavy.note]])); },
  accessibility(s) { const a = s.accessibility; return sec('accessibility', 'Accommodations', table([['Oral or audio test', a.oralTest || s.knowledgeTest.audioNote], ['Sign language', a.asl], ['Interpreters', a.interpreter], ['Extra time', a.extendedTime], ['Deaf drivers', a.deaf], ['Adaptive equipment', a.adaptive], ['Communication cards', a.communicationCard]])); },
  language(s) { const k = s.knowledgeTest; return sec('language', 'Test languages', table([['Written in', k.languages.length ? list(k.languages) : null], ['Rule', k.languageNote], ['English only', yes(k.englishOnly)], ['Audio', k.audioNote || yes(k.audioAvailable)], ['Interpreter', s.accessibility.interpreter]])); },
  law(s, page, stats) {
    const groups = lawGroups(s).map((g) => ({ ...g, rows: g.rows.filter(([, v]) => has(v)) })).filter((g) => g.rows.length);
    const weak = new Map((stats?.weak || []).map((w, i) => [w.topic, { i, ...w }]));
    groups.sort((x, y) => (weak.get(x.topic)?.i ?? 99) - (weak.get(y.topic)?.i ?? 99));
    return sec('numbers', `${s.name} numbers and rules to know cold`, groups.map((g) => h`<h3 id="law-${g.topic}">${g.title}${weak.has(g.topic) ? h` <span class="tag hot">you missed ${weak.get(g.topic).n - weak.get(g.topic).c} of ${weak.get(g.topic).n}</span>` : ''}</h3>${table(g.rows)}`));
  },
  quirks(s, page) {
    const t = new Set([...(page.segment.traits || []), ...(page.country?.traits || [])]);
    const rank = (q) => (q.traits.some((x) => t.has(x)) ? 0 : q.traits.includes('everyone') ? 1 : 2);
    const q = [...s.quirks].sort((a, b) => rank(a) - rank(b));
    return sec('quirks', `Only in ${s.name}`, h`<ul class="watch">${q.map((x) => h`<li><span aria-hidden="true"></span><div><h3>${x.title}</h3><p>${x.detail}</p></div></li>`)}</ul>`);
  },
  fails(s) { return sec('fails', `Why people fail in ${s.name}`, h`<ul>${s.commonFails.map((f) => h`<li><strong>${f.what}.</strong> ${f.why}</li>`)}</ul>`, para('Roads and weather', s.terrain), bullets('Local tips', s.insiderTips)); },
  changes(s) { return s.changes.length ? sec('changes', 'Recent changes', h`<ul>${s.changes.map((c) => h`<li><strong>${c.date}:</strong> ${c.what}</li>`)}</ul>`) : null; },
};
