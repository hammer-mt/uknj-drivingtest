// A small fictional content set, so tests never need the encrypted content.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const q = (id, topic, text, answer = 1, extra = {}) => ({ id, topic, q: text, options: [`${id} wrong a`, `${id} right`, `${id} wrong c`, `${id} wrong d`].map((o, i) => (i === answer ? `${id} right` : o === `${id} right` ? `${id} wrong b` : o)), answer, why: `Because rule ${id} says so, and the tempting answer is the old rule.`, traits: [], ...extra });
const TOPICS = ['speed', 'parking', 'right-of-way', 'alcohol-drugs', 'turns-lanes', 'school-emergency', 'night-weather', 'state-quirks'];
const many = (prefix, n, topics = TOPICS) => Array.from({ length: n }, (_, i) => q(`${prefix}-${String(i + 1).padStart(3, '0')}`, topics[i % topics.length], `Question ${prefix} number ${i + 1}: what must you do in this situation?`, i % 4));

export function stateFixture(over = {}) {
  const src = ['a'];
  return {
    slug: 'testland', name: 'Testland', abbr: 'TL',
    agency: { name: 'Testland Motor Agency', short: 'TMA', url: 'https://example.gov/', officeTerm: 'office', appointments: null, thirdPartyTesting: null, src },
    handbook: { title: 'Testland Driver Manual', url: 'https://example.gov/manual', edition: '2026' },
    terms: { permit: 'learner permit', intermediate: 'junior license', full: 'license', knowledgeTest: 'knowledge test', roadTest: 'road test', licenseClass: 'Class D' },
    knowledgeTest: { questions: 10, passCorrect: 8, passPercent: 80, timeLimitMinutes: null, sections: [], format: 'Computer', teenFormat: { questions: 12, passCorrect: 10, note: null }, onlineAvailable: false, onlineNote: null, languages: ['English', 'Spanish'], englishOnly: false, languageNote: null, audioAvailable: true, audioNote: null, attempts: '3', retakeWait: '1 day', retakeFee: null, validity: null, src },
    roadTest: { maneuvers: ['Parallel park'], notTested: [], scoring: null, autoFails: ['Crash'], vehicleRules: ['Insurance card'], retakeWait: '7 days', attempts: null, appointment: 'Online', testers: null, src },
    visionTest: { standard: '20/40', restricted: null, bioptic: 'allowed', biopticNote: null, src },
    fees: { permit: '$10', license: '$20', knowledge: null, road: null, note: null, src }, documents: { identity: 'Passport', ssn: 'Yes', residency: 'Two bills', note: null, src },
    gdl: { learner: { minAge: '15', requirements: ['Consent'], holdMonths: 6, practiceHours: 50, nightHours: 10, supervisor: 'Adult 21+', restrictions: [] }, intermediate: { name: 'Junior license', minAge: '16', requirements: [], curfew: 'No driving after 11 p.m.', passengers: 'One', phone: 'None', seatBelt: null, duration: null, exceptions: [] }, full: { minAge: '18', requirements: [] }, hardship: 'None', driverEd: null, parentTaught: null, decal: null, penalties: null, src },
    adultFirst: { summary: 'Adults take both tests.', age18to20: null, age21plus: null, courseRequired: null, permitRequired: null, practiceRule: null, src },
    newResident: { deadline: '30 days', knowledgeTest: 'waived', roadTest: 'waived', vision: 'required', note: null, documents: [], expiredLicense: null, src },
    foreign: { visitorRule: 'One year', residentDeadline: '60 days', idp: 'recommended', idpNote: 'Carry one', knowledgeTest: 'required', roadTest: 'required', note: null, translation: 'Certified', surrender: null, documents: [], canada: null, reciprocity: [{ country: 'Germany', iso2: 'DE', waives: ['knowledge', 'road'], conditions: null, src }], territories: null, src },
    immigration: { lawfulPresenceRequired: true, undocumentedEligible: false, undocumentedLicenseName: null, undocumentedNote: null, limitedTerm: null, students: null, dacaTpsParole: null, refugees: null, saveNote: null, src },
    senior: { ageTrigger: 70, renewalCycle: null, inPerson: null, vision: null, roadTest: null, knowledgeTest: null, medicalReview: null, report: null, src }, medical: { seizure: '6 months', physicianReporting: null, diabetes: null, review: null, restrictions: [], src },
    renewal: { cycleYears: '8 years', expiredGrace: null, retestAfter: null, online: null, src },
    reinstatement: { fee: '$100', duiFirst: null, sr22: null, ignitionInterlock: null, retest: null, points: '12 points', habitual: null, hardshipLicense: null, defensiveDriving: null, src },
    motorcycle: { credential: 'Class M', minAge: '16', permit: null, permitRestrictions: [], knowledgeQuestions: 25, knowledgePass: 20, skills: null, course: null, courseWaiver: null, helmet: null, eye: null, laneSplitting: 'illegal', laneNote: null, passengers: null, threeWheel: null, outOfState: null, fees: null, handbookUrl: null, src },
    moped: { credential: null, minAge: null, test: null, definition: null, restrictions: [], src },
    cdl: { minAgeIntrastate: 18, fees: null, generalQuestions: 50, generalPass: 40, clpHold: '14 days', skillsTest: null, thirdParty: null, languages: null, nonDomiciled: null, militaryWaiver: null, farmExemption: null, schoolBus: null, retake: null, stateSpecific: [], handbookUrl: null, src },
    forHire: { exists: false, name: null, note: null, src }, nonCommercialHeavy: { exists: false, name: null, note: null, src },
    accessibility: { oralTest: null, asl: null, interpreter: null, extendedTime: null, deaf: null, adaptive: null, communicationCard: null, src },
    roadRules: { speed: { residential: 25, business: 25, school: '20 when flashing', ruralTwoLane: 55, urbanInterstate: 65, ruralInterstate: 70, alley: null, note: null }, bac: { adult: 0.08, under21: 0.02, cdl: 0.04, impliedConsent: null, firstOffense: null }, cannabis: null, openContainer: 'Illegal', phone: { handheldBan: true, textingBan: true, under18: null, note: null }, seatBelt: { front: 'primary', rear: 'primary', note: null }, childSeat: null, rightOnRed: 'After a full stop unless posted.', leftOnRed: null, uTurn: null, headlights: null, highBeams: { oncomingFeet: 500, followingFeet: 200 }, turnSignalFeet: 100, followingDistance: null, parking: { hydrantFeet: 15, crosswalkFeet: 20, stopSignFeet: 30, railroadFeet: 50, fireStationFeet: 20, curbInches: 12, note: null }, schoolBus: 'Stop both ways.', moveOver: null, bicyclePassing: '3 feet', pedestrians: null, roundabouts: 'Yield to the left.', keepRight: null, railroad: null, emergencyVehicles: null, yellowLight: null, winter: null, crashReport: null, insurance: null, src },
    quirks: Array.from({ length: 6 }, (_, i) => ({ title: `Quirk ${i}`, detail: `Detail ${i}`, traits: ['everyone'], src })), commonFails: Array.from({ length: 4 }, (_, i) => ({ what: `Fail ${i}`, why: 'Why', traits: [] })), terrain: null, insiderTips: [], changes: [],
    sources: Object.fromEntries('abcdefg'.split('').map((k) => [k, { url: `https://example.gov/${k}`, title: `Source ${k}`, official: true, accessed: '2026-11-28' }])), unverified: [], verification: { researched: '2026-11-28', secondPass: '2026-11-28', corrections: [] }, ...over,
  };
}
const mistakes = Array.from({ length: 12 }, (_, i) => ({ title: `Mistake ${i} about ${TOPICS[i % 8]}`, habit: `Habit ${i}`, reality: `Reality ${i}`, fix: `Fix ${i}`, topic: TOPICS[i % 8], test: 'both' }));
const sources = { x: { url: 'https://example.org/x', title: 'X', official: false, accessed: '2026-11-28' } };
export const segmentFixture = (slug, family, over = {}) => ({ slug, family, traits: ['everyone'], noun: 'new driver', plural: 'new drivers', label: slug.replace(/-/g, ' '), title: `{State} ${slug} test`, h1: `${slug} in {State}`, meta: `A {State} practice test for ${slug} with the {agency} rules.`, keywords: ['a', 'b', 'c'], intro: 'An introduction for {State} drivers who need {questions} questions.', whoFor: ['You'], notFor: ['Others'], steps: [{ title: 'Go to the {office}', body: 'Bring things.' }], mistakes, studyPlan: [{ when: 'Day 1', what: 'Read' }], roadTest: [{ title: 'Park', body: 'Practice' }], testDay: ['Bring ID'], paperwork: ['ID'], myths: [{ myth: 'Myth', fact: 'Fact' }], vocabulary: [{ term: 'Yield', meaning: 'Give way' }], questions: many(slug.slice(0, 4), 24), faqs: [{ q: 'How many in {State}?', a: '{questions}' }], topicWeights: {}, sources, ...over });
export const countryFixture = () => ({ slug: 'leftland', iso2: 'GB', name: 'Leftland', demonym: 'Leftish', plural: 'Leftish drivers', licenceName: 'Card', facts: { side: 'left', speedUnit: 'km/h', bacGeneral: 0.05, bacNovice: 0.02, bacNote: null, speedUrban: 50, speedRural: 90, speedMotorway: 120, speedNote: null, minAge: 17, turnOnRed: 'never', turnOnRedNote: null, roundabouts: 'common', priorityRule: 'priority-to-right', allWayStop: 'none', schoolBusLaw: 'none', handheldBan: false, rearBelt: 'required', transmission: 'manual', centerLine: 'white', signFamily: 'vienna', headlightFlash: null, horn: null, passingOnRight: 'n/a-left-side', licenceInEnglish: false, script: null, idpTreaty: '1968', idpNote: null, signals: [] }, traits: ['left-side-driver', 'metric'], intro: 'Drivers from Leftland in {State}.', homeTest: 'The test at home is long.', habits: mistakes, vocabulary: [{ home: 'give way', us: 'yield' }], paperwork: ['Translation'], myths: [{ myth: 'M', fact: 'F' }], questions: many('gb', 24), faqs: [{ q: 'Can I drive in {State}?', a: 'Yes' }], sources });

export function writeContent(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtg-'))) {
  const w = (rel, data) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(data)); };
  w('states/testland.json', stateFixture());
  w('segments/general.json', segmentFixture('general', 'general'));
  w('segments/adult-first-license.json', segmentFixture('adult-first-license', 'adult'));
  w('segments/teen-learners-permit.json', segmentFixture('teen-learners-permit', 'teen'));
  w('segments/new-resident-license-transfer.json', segmentFixture('new-resident-license-transfer', 'relocation'));
  w('segments/undocumented-immigrants.json', segmentFixture('undocumented-immigrants', 'immigration'));
  w('segments/cdl-class-a.json', segmentFixture('cdl-class-a', 'cdl'));
  w('segments/suspended-license.json', segmentFixture('suspended-license', 'reinstatement'));
  w('segments/motorcycle-license.json', segmentFixture('motorcycle-license', 'motorcycle'));
  w('countries/leftland.json', countryFixture());
  w('overlays/testland.json', { state: 'testland', segments: { general: { verdict: 'Everyone in Testland takes ten questions.', intro: 'Intro text for everyone in Testland.', watch: [{ title: 'Watch speed', detail: 'It is 25.', topic: 'speed' }], faqs: [{ q: 'Q', a: 'A' }], questions: many('ogen', 4) } }, traits: { 'left-side-driver': { watch: [{ title: 'Left side', detail: 'Keep right.', topic: 'turns-lanes' }], questions: many('olsd', 3) } } });
  w('questions/states/testland.json', { bank: 'testland', questions: [...many('tl', 60), ...many('tlm', 6, ['motorcycle']), ...many('tlc', 4, ['cdl-state'])] });
  w('questions/core/signs.json', { bank: 'signs', questions: many('signs', 20, ['signs']) });
  w('questions/core/driving.json', { bank: 'driving', questions: many('drv', 20) });
  w('questions/core/motorcycle.json', { bank: 'motorcycle', questions: many('moto', 40, ['motorcycle']) });
  for (const b of ['cdl-general', 'cdl-combination', 'cdl-airbrakes']) w(`questions/core/${b}.json`, { bank: b, questions: many(b.slice(4), 60, [b]) });
  return dir;
}
