// Every segment the site can publish. Editorial content lives in content/segments/<slug>.json; an entry without content is skipped.
//   family   drives the facts table and default guide sections
//   exam     which simulator: car (default), motorcycle, moped, cdl, rv, for-hire
//   applies  hides the page in states where the credential or route does not exist
import { SECTIONS } from './sections.mjs';
import { examSpec } from './mocktest.mjs';

export const GROUPS = [
  { id: 'teen', title: 'Teens and parents' },
  { id: 'adult', title: 'First license as an adult' },
  { id: 'moving', title: 'Moving to a new state' },
  { id: 'immigration', title: 'Visas, immigration and foreign licenses' },
  { id: 'back', title: 'Getting a license back' },
  { id: 'retake', title: 'Failed, nervous or retaking' },
  { id: 'senior', title: 'Seniors and health' },
  { id: 'ability', title: 'Learning, disability and access' },
  { id: 'language', title: 'By language' },
  { id: 'military', title: 'Military' },
  { id: 'two-wheels', title: 'Motorcycle and moped' },
  { id: 'cdl', title: 'CDL and commercial' },
  { id: 'work', title: 'Driving for work, RVs and trailers' },
];

const W = { required: 'Required', waived: 'Waived', conditional: 'Depends on your case' };
const yesNo = (b) => (b == null ? null : b ? 'Yes' : 'No');
const hours = (l) => (l.practiceHours == null ? null : `${l.practiceHours} hours${l.nightHours ? `, ${l.nightHours} at night` : ''}`);

// Public facts shown on the landing page, by family. Null values drop out.
const FACTS = {
  general: (s) => [['Minimum permit age', s.gdl.learner.minAge], ['The test', examSpec({ state: s, def: {} }).note], ['If you fail', s.knowledgeTest.retakeWait], ['Online', s.knowledgeTest.onlineNote], ['Languages', s.knowledgeTest.languages.join(', ')], ['Permit fee', s.fees.permit], ['Official handbook', s.handbook.title]],
  teen: (s) => [['Minimum permit age', s.gdl.learner.minAge], ['Hold the permit for', s.gdl.learner.holdMonths == null ? null : `${s.gdl.learner.holdMonths} months`], ['Supervised practice', hours(s.gdl.learner)], ['Supervisor', s.gdl.learner.supervisor], [`Minimum age for the ${s.gdl.intermediate.name.toLowerCase()}`, s.gdl.intermediate.minAge], ['Night limit', s.gdl.intermediate.curfew], ['Passengers', s.gdl.intermediate.passengers]],
  adult: (s) => [['Age 18 to 20', s.adultFirst.age18to20], ['Age 21 and over', s.adultFirst.age21plus], ['Course required', s.adultFirst.courseRequired], ['Permit required', s.adultFirst.permitRequired], ['Practice', s.adultFirst.practiceRule]],
  foreign: (s, page) => [['Visitors', s.foreign.visitorRule], ['Deadline after you move', s.foreign.residentDeadline], ['International Driving Permit', s.foreign.idpNote], ['Translation', page?.country?.facts.licenceInEnglish ? null : s.foreign.translation], ['Your foreign license', s.foreign.surrender]],
  immigration: (s) => [['Proof of lawful presence', s.immigration.lawfulPresenceRequired == null ? null : s.immigration.lawfulPresenceRequired ? 'Required for a standard license' : 'Not required for every license type'], ['Social Security number', s.documents.ssn], ['License expiration', s.immigration.limitedTerm], ['Status check', s.immigration.saveNote], ['Deadline after you move', s.foreign.residentDeadline]],
  relocation: (s, page) => [['Deadline', s.newResident.deadline], ...(page.def.slug === 'new-resident-license-transfer' ? [['Written test', W[s.newResident.knowledgeTest]], ['Road test', W[s.newResident.roadTest]]] : /territory|puerto/.test(page.def.slug) ? [['Licenses from the territories', s.foreign.territories]] : []), ['Vision', W[s.newResident.vision]], ['If the old license expired', s.newResident.expiredLicense]],
  senior: (s) => [['Rules change at', s.senior.ageTrigger ? `Age ${s.senior.ageTrigger}` : null], ['Renewal cycle', s.senior.renewalCycle], ['In person', s.senior.inPerson], ['Vision', s.senior.vision], ['Road test', s.senior.roadTest]],
  medical: (s) => [['Vision standard', s.visionTest.standard], ['Seizures', s.medical.seizure], ['Doctors’ reports', s.medical.physicianReporting], ['Review', s.medical.review]],
  reinstatement: (s) => [['Reinstatement fee', s.reinstatement.fee], ['Retesting', s.reinstatement.retest], ['SR-22 or similar', s.reinstatement.sr22], ['Ignition interlock', s.reinstatement.ignitionInterlock], ['After a license expires', s.renewal.expiredGrace], ['Retest after', s.renewal.retestAfter]],
  retake: (s) => [['Wait after failing the written test', s.knowledgeTest.retakeWait], ['Attempts', s.knowledgeTest.attempts], ['Retake fee', s.knowledgeTest.retakeFee], ['Wait after failing the road test', s.roadTest.retakeWait], ['Road test attempts', s.roadTest.attempts]],
  language: (s) => [['Test languages', s.knowledgeTest.languages.join(', ')], ['Rule', s.knowledgeTest.languageNote], ['English only', yesNo(s.knowledgeTest.englishOnly)], ['Audio version', s.knowledgeTest.audioNote || yesNo(s.knowledgeTest.audioAvailable)], ['Interpreter', s.accessibility.interpreter]],
  accessibility: (s) => [['Oral or audio test', s.accessibility.oralTest || s.knowledgeTest.audioNote], ['Sign language', s.accessibility.asl], ['Extra time', s.accessibility.extendedTime], ['Adaptive equipment', s.accessibility.adaptive], ['Communication card', s.accessibility.communicationCard]],
  motorcycle: (s) => [['Credential', s.motorcycle.credential], ['Minimum age', s.motorcycle.minAge], ['Written test', s.motorcycle.knowledgeQuestions ? `${s.motorcycle.knowledgeQuestions} questions${s.motorcycle.knowledgePass ? `, ${s.motorcycle.knowledgePass} to pass` : ''}` : null], ['Course', s.motorcycle.course], ['What the course waives', s.motorcycle.courseWaiver], ['Helmet', s.motorcycle.helmet], ['Lane splitting', s.motorcycle.laneNote]],
  moped: (s) => [['What counts', s.moped.definition], ['Credential', s.moped.credential], ['Minimum age', s.moped.minAge], ['Test', s.moped.test]],
  cdl: (s) => [['Minimum age in state', s.cdl.minAgeIntrastate], ['Permit hold', s.cdl.clpHold], ['Skills test', s.cdl.skillsTest], ['Fees', s.cdl.fees], ['Languages', s.cdl.languages], ['Retakes', s.cdl.retake]],
  'for-hire': (s) => [['State license', s.forHire.exists ? s.forHire.name : 'No separate state class'], ['Rule', s.forHire.note], ['Insurance', s.roadRules.insurance]],
  'rv-heavy': (s) => [['License', s.nonCommercialHeavy.name], ['Rule', s.nonCommercialHeavy.note]],
  military: (s) => [['New residents', s.newResident.deadline], ['CDL waiver', s.cdl.militaryWaiver], ['Renewal', s.renewal.cycleYears], ['After a license expires', s.renewal.expiredGrace], ['Motorcycle', s.motorcycle.outOfState]],
};

// Dossier sections placed before "mistakes" in the guide.
const SECS = {
  general: ['learner', 'adult', 'newResident', 'knowledge', 'road'],
  teen: ['learner', 'intermediate', 'full', 'parentTaught'], adult: ['adult', 'learner'], foreign: ['foreign', 'reciprocity', 'immigration'],
  immigration: ['immigration', 'foreign', 'documents'], relocation: ['newResident', 'renewal'], senior: ['senior', 'vision', 'renewal'], medical: ['medical', 'vision'],
  reinstatement: ['reinstatement', 'renewal'], retake: ['knowledge', 'road'], language: ['language', 'knowledge', 'accessibility'], accessibility: ['accessibility', 'knowledge', 'road'],
  motorcycle: ['motorcycle'], moped: ['moped'], cdl: ['cdl'], 'for-hire': ['forHire'], 'rv-heavy': ['rv'], military: ['newResident', 'renewal'],
};

// One inner list per language: the name to show first, then other names agencies print for it.
export const LANGUAGES = {
  spanish: [['Spanish']], chinese: [['Chinese', 'Mandarin', 'Cantonese']], vietnamese: [['Vietnamese']], korean: [['Korean']], arabic: [['Arabic']], russian: [['Russian']], ukrainian: [['Ukrainian']],
  portuguese: [['Portuguese']], 'haitian-creole': [['Haitian Creole', 'Haitian', 'Creole']], french: [['French']], japanese: [['Japanese']], polish: [['Polish']], albanian: [['Albanian']], turkish: [['Turkish']], armenian: [['Armenian']],
  tagalog: [['Tagalog', 'Filipino']], 'farsi-dari-and-pashto': [['Farsi', 'Persian'], ['Dari'], ['Pashto']], 'hindi-punjabi-and-urdu': [['Hindi'], ['Punjabi'], ['Urdu']], 'bengali-and-nepali': [['Bengali', 'Bangla'], ['Nepali']],
  'somali-amharic-and-swahili': [['Somali'], ['Amharic'], ['Swahili', 'Kiswahili']], 'burmese-and-karen': [['Burmese'], ['Karen']], 'hmong-lao-and-khmer': [['Hmong'], ['Lao', 'Laotian'], ['Khmer', 'Cambodian']],
};

const seg = (slug, group, family, extra = {}) => ({ slug, group, family, sections: SECS[family], facts: FACTS[family], ...extra });
const cdl = (slug, banks, extra = {}) => seg(slug, 'cdl', 'cdl', { exam: 'cdl', banks, ...extra });
// Read one by one: the dossier says there is no early license for hardship, farm or school here, though it mentions those words.
const NO_HARDSHIP = new Set(['AZ', 'CO', 'DC', 'FL', 'GA', 'HI', 'IL', 'LA', 'MD', 'MA', 'MO', 'NM', 'NY', 'PA', 'SD', 'UT', 'VT', 'WV', 'NC', 'DE']);
const real = (v) => v != null && !/^(no|none|not)\b/i.test(v);

export const COUNTRY_DEF = { slug: '(country)', group: 'countries', family: 'foreign', sections: ['foreign', 'reciprocity', 'immigration'], facts: (s, page) => [['Deadline after you move', s.foreign.residentDeadline], ['International Driving Permit', s.foreign.idpNote], ['Translation', page?.country?.facts.licenceInEnglish ? null : s.foreign.translation], ['Test languages', s.knowledgeTest.languages.length ? `${s.knowledgeTest.languages.join(', ')}${s.decisions && s.decisions.languageList !== 'complete' ? ' (the ones we could confirm; not a full list)' : ''}` : null]], factsTitle: (s) => `Driving in ${s.name} on a foreign license`, topicWeights: { gdl: 0.2, 'seniors-medical': 0.5, 'documents-process': 1.5, 'state-quirks': 2, 'school-emergency': 1.6, 'turns-lanes': 1.5, 'right-of-way': 1.5, 'signals-markings': 1.5, parking: 1.4 } };

export const REGISTRY = [
  seg('general', null, 'general'),

  // Teens and parents
  seg('teen-learners-permit', 'teen', 'teen', { teen: true }),
  seg('teen-drivers-license', 'teen', 'teen', { teen: true, sections: ['intermediate', 'learner', 'road', 'full'], noRoad: { title: '{State} Teen Driver\'s License: From Permit to License', h1: 'First {State} driver\'s license for teens: permit time, log and limits', meta: 'Getting a first {State} license as a teen? There is no road test. Check the permit time, the hours log, the forms, and your night, passenger and phone limits.', label: 'Teen license', plural: 'teens getting a first license' } }),
  seg('full-license-after-probation', 'teen', 'teen', { teen: true, sections: ['full', 'intermediate'], optionalTest: () => 'Most states upgrade you without another test. Check the rules above before you buy anything.' }),
  seg('teens-on-visas-and-exchange-students', 'teen', 'teen', { teen: true, sections: ['learner', 'immigration', 'intermediate', 'foreign'] }),
  seg('teen-moving-to-a-new-state', 'teen', 'teen', { teen: true, sections: ['newResident', 'intermediate', 'learner'] }),
  seg('teen-after-gdl-violation', 'teen', 'teen', { teen: true, sections: ['intermediate', 'reinstatement'] }),
  seg('parent-taught-drivers-ed', 'teen', 'teen', { teen: true, sections: ['parentTaught', 'learner', 'intermediate'] }),
  seg('homeschool-teens', 'teen', 'teen', { teen: true, sections: ['parentTaught', 'learner', 'intermediate'] }),
  seg('foster-youth', 'teen', 'teen', { teen: true, sections: ['learner', 'documents', 'fees', 'intermediate'] }),
  seg('minors-without-a-parent-signature', 'teen', 'teen', { teen: true, sections: ['learner', 'documents', 'intermediate'] }),
  seg('hardship-farm-and-school-license', 'teen', 'teen', { teen: true, sections: ['hardship', 'learner', 'intermediate'], applies: (s) => !NO_HARDSHIP.has(s.abbr) && (real(s.gdl.hardship) || /farm|agricultur|school|class g|junior/i.test(s.gdl.hardship || '')) }),
  seg('parents-supervising-teens', 'teen', 'teen', { teen: true, sections: ['learner', 'intermediate', 'parentTaught'] }),

  // Adults
  seg('first-license-at-18-to-20', 'adult', 'adult', { age: 18 }),
  seg('adult-first-license', 'adult', 'adult'),
  seg('first-license-after-50', 'adult', 'adult', { sections: ['adult', 'vision', 'learner'] }),
  seg('expired-learners-permit', 'adult', 'adult', { sections: ['learner', 'adult', 'fees', 'knowledge'] }),
  seg('ticketed-for-driving-without-a-license', 'adult', 'adult', { sections: ['adult', 'reinstatement', 'road'] }),
  seg('college-students-out-of-state', 'adult', 'adult', { sections: ['adult', 'newResident', 'documents'], noRoad: { meta: 'In college in {State} with a home in another state? Who must switch, where to take the test, and the rules that change.' } }),
  seg('no-birth-certificate-or-address', 'adult', 'adult', { sections: ['documents', 'fees', 'adult'] }),
  seg('online-permit-test', 'adult', 'general', { sections: ['knowledge', 'learner', 'adult'], applies: (s) => s.knowledgeTest.onlineAvailable === true }),

  // Moving
  seg('new-resident-license-transfer', 'moving', 'relocation'),
  seg('expired-out-of-state-license', 'moving', 'relocation'),
  seg('suspended-in-another-state', 'moving', 'reinstatement', { sections: ['newResident', 'reinstatement'] }),
  seg('us-citizens-returning-from-abroad', 'moving', 'relocation', { sections: ['newResident', 'renewal', 'foreign'] }),
  seg('us-citizens-raised-abroad', 'moving', 'foreign', { sections: ['foreign', 'documents', 'adult'] }),
  seg('puerto-rico-license', 'moving', 'relocation', { sections: ['territories', 'newResident', 'language'] }),
  seg('us-territory-license', 'moving', 'relocation', { sections: ['territories', 'newResident'] }),

  // Immigration
  seg('foreign-license-holders', 'immigration', 'foreign'),
  seg('foreign-learner-permit-holders', 'immigration', 'foreign', { sections: ['foreign', 'learner', 'adult'] }),
  seg('international-students', 'immigration', 'immigration'),
  seg('h1b-and-work-visa', 'immigration', 'immigration'),
  seg('h4-l2-and-dependent-visas', 'immigration', 'immigration'),
  seg('au-pairs', 'immigration', 'immigration'),
  seg('j1-exchange-and-summer-work', 'immigration', 'immigration'),
  seg('j1-scholars-and-teachers', 'immigration', 'immigration'),
  seg('green-card-holders', 'immigration', 'immigration'),
  seg('k1-fiances-and-pending-green-cards', 'immigration', 'immigration'),
  seg('limited-term-license-lapsed', 'immigration', 'immigration', { sections: ['immigration', 'renewal', 'documents'] }),
  seg('refugees-and-asylum-seekers', 'immigration', 'immigration'),
  seg('tps-and-humanitarian-parole', 'immigration', 'immigration'),
  seg('daca-recipients', 'immigration', 'immigration'),
  seg('u-t-vawa-and-special-juvenile-status', 'immigration', 'immigration'),
  seg('diplomats-and-consular-families', 'immigration', 'immigration'),
  seg('nato-and-foreign-military', 'immigration', 'immigration', { sections: ['foreign', 'immigration', 'reciprocity'] }),
  seg('undocumented-immigrants', 'immigration', 'immigration', { applies: (s) => s.immigration.undocumentedEligible === true }),
  seg('privilege-card-holders-upgrading', 'immigration', 'immigration', { sections: ['immigration', 'newResident', 'documents'] }),
  seg('seasonal-and-farm-workers', 'immigration', 'immigration'),

  // Getting it back
  seg('expired-license', 'back', 'reinstatement', { sections: ['renewal', 'knowledge', 'road'] }),
  seg('returning-after-years-without-a-license', 'back', 'reinstatement', { sections: ['renewal', 'adult', 'road'] }),
  seg('suspended-license', 'back', 'reinstatement'),
  seg('revoked-license', 'back', 'reinstatement'),
  seg('habitual-traffic-offender', 'back', 'reinstatement'),
  seg('dui-reinstatement', 'back', 'reinstatement'),
  seg('repeat-dui-reinstatement', 'back', 'reinstatement'),
  seg('points-and-ordered-reexam', 'back', 'reinstatement'),
  seg('license-after-prison', 'back', 'reinstatement', { sections: ['reinstatement', 'documents', 'renewal'] }),

  // Retake
  seg('failed-written-test', 'retake', 'retake'),
  seg('failed-road-test', 'retake', 'retake', { sections: ['road', 'fails', 'knowledge'], applies: (s) => !s.decisions?.noRoadTest }),
  seg('driving-test-anxiety', 'retake', 'retake', { noRoad: { h1: 'Driving test anxiety in {State}: a plan for the written test' } }),
  seg('road-test-in-a-rental-ev-or-manual-car', 'retake', 'retake', { sections: ['road', 'fails'], applies: (s) => !s.decisions?.noRoadTest }),
  seg('failed-vision-test', 'retake', 'medical', { sections: ['vision', 'medical', 'renewal'] }),

  // Seniors and health
  seg('senior-license-renewal', 'senior', 'senior'),
  seg('senior-reexamination', 'senior', 'senior', { sections: ['senior', 'medical', 'vision', 'road'] }),
  seg('memory-loss-and-driving-evaluation', 'senior', 'medical', { sections: ['medical', 'senior', 'road'] }),
  seg('stroke-and-brain-injury', 'senior', 'medical'),
  seg('parkinsons-and-ms', 'senior', 'medical', { sections: ['medical', 'accessibility', 'road'] }),
  seg('seizures-and-blackouts', 'senior', 'medical'),
  seg('insulin-treated-diabetes', 'senior', 'medical'),
  seg('low-vision-and-bioptic', 'senior', 'medical', { sections: ['vision', 'medical', 'road'], applies: (s) => ['allowed', 'limited'].includes(s.visionTest.bioptic) }),
  seg('one-eye-monocular-vision', 'senior', 'medical', { sections: ['vision', 'medical', 'road'] }),
  seg('color-blind-drivers', 'senior', 'medical', { sections: ['vision', 'knowledge', 'road'] }),

  // Access
  seg('deaf-and-hard-of-hearing', 'ability', 'accessibility', { noRoad: { title: 'Deaf Drivers: {State} Permit Test', h1: 'Deaf or hard of hearing? Pass the {State} written test', meta: 'Deaf or hard of hearing in {State}? How to get ASL or an interpreter for the written test, drive by sight, and take a free practice test.' } }),
  seg('dyslexia', 'ability', 'accessibility'),
  seg('adhd', 'ability', 'accessibility', { noRoad: { title: 'ADHD and the {State} Permit Test', meta: 'Have ADHD and a {State} permit test ahead? Study in short sets, stop misreading questions, stay on task behind the wheel, and try a free test.' } }),
  seg('autistic-drivers', 'ability', 'accessibility', { noRoad: { title: 'Autistic Drivers: {State} Permit Test Guide' } }),
  seg('adaptive-controls', 'ability', 'accessibility', { sections: ['accessibility', 'medical', 'road'] }),
  seg('intellectual-disability', 'ability', 'accessibility'),
  seg('ptsd-and-crash-survivors', 'ability', 'accessibility', { sections: ['accessibility', 'road', 'medical'] }),
  seg('low-literacy-and-oral-test', 'ability', 'accessibility'),

  // Languages
  seg('english-learners', 'language', 'language'),
  ...Object.entries(LANGUAGES).map(([slug, names]) => seg(`${slug}-speakers`, 'language', 'language', { languages: names })),

  // Military
  seg('active-duty-military', 'military', 'military'),
  seg('military-spouses', 'military', 'military', { sections: ['newResident', 'renewal'] }),
  seg('military-to-cdl', 'military', 'cdl', { exam: 'cdl', banks: ['cdl-general', 'cdl-airbrakes', 'cdl-combination'] }),

  // Two wheels
  seg('motorcycle-license', 'two-wheels', 'motorcycle', { exam: 'motorcycle' }),
  seg('teen-motorcycle-license', 'two-wheels', 'motorcycle', { exam: 'motorcycle', sections: ['motorcycle', 'intermediate'] }),
  seg('returning-motorcycle-riders', 'two-wheels', 'motorcycle', { exam: 'motorcycle' }),
  seg('motorcycle-transfer', 'two-wheels', 'motorcycle', { exam: 'motorcycle', sections: ['motorcycle', 'newResident'] }),
  seg('three-wheel-motorcycle', 'two-wheels', 'motorcycle', { exam: 'motorcycle' }),
  seg('foreign-motorcycle-license', 'two-wheels', 'motorcycle', { exam: 'motorcycle', sections: ['motorcycle', 'foreign'] }),
  seg('failed-motorcycle-skills-test', 'two-wheels', 'motorcycle', { exam: 'motorcycle' }),
  seg('moped-and-scooter', 'two-wheels', 'moped', { exam: 'moped' }),

  // CDL
  cdl('cdl-class-a', ['cdl-general', 'cdl-combination', 'cdl-airbrakes']),
  cdl('cdl-class-b', ['cdl-general', 'cdl-airbrakes']),
  cdl('cdl-class-c', ['cdl-general', 'cdl-passenger', 'cdl-hazmat']),
  cdl('cdl-general-knowledge', ['cdl-general']),
  cdl('cdl-air-brakes', ['cdl-airbrakes']),
  cdl('cdl-combination-vehicles', ['cdl-combination']),
  cdl('cdl-doubles-triples', ['cdl-doubles']),
  cdl('cdl-hazmat', ['cdl-hazmat']),
  cdl('cdl-tanker', ['cdl-tanker']),
  cdl('cdl-passenger', ['cdl-passenger']),
  cdl('cdl-school-bus', ['cdl-schoolbus']),
  cdl('cdl-skills-test-and-pre-trip', ['cdl-pretrip']),
  cdl('cdl-under-21', ['cdl-general', 'cdl-airbrakes', 'cdl-combination']),
  cdl('cdl-upgrade-and-restriction-removal', ['cdl-airbrakes', 'cdl-combination', 'cdl-pretrip']),
  cdl('cdl-transfer', ['cdl-general', 'cdl-hazmat']),
  cdl('cdl-return-after-downgrade', ['cdl-general', 'cdl-pretrip']),
  cdl('cdl-for-immigrants', ['cdl-general', 'cdl-pretrip']),
  cdl('farm-truck-drivers', ['cdl-general', 'cdl-airbrakes']),
  cdl('hotshot-drivers', ['cdl-general', 'cdl-combination']),
  cdl('cdl-english-proficiency', ['cdl-general', 'cdl-pretrip']),
  cdl('deaf-cdl-drivers', ['cdl-general', 'cdl-pretrip']),
  cdl('cdl-vision-diabetes-and-limb-exemptions', ['cdl-general', 'cdl-pretrip']),
  cdl('cdl-for-utility-public-works-and-mechanics', ['cdl-general', 'cdl-airbrakes']),
  cdl('firefighters-and-emergency-vehicles', ['cdl-general', 'cdl-airbrakes']),

  // Work, RV
  seg('rideshare-and-delivery-drivers', 'work', 'for-hire', { exam: 'for-hire' }),
  seg('chauffeur-and-for-hire-license', 'work', 'for-hire', { exam: 'for-hire', applies: (s) => s.forHire.exists }),
  seg('church-camp-and-shuttle-van-drivers', 'work', 'for-hire', { exam: 'for-hire', sections: ['forHire', 'cdl'] }),
  seg('box-truck-no-cdl', 'work', 'for-hire', { exam: 'for-hire', sections: ['cdl', 'rv'] }),
  seg('rv-and-heavy-trailer-license', 'work', 'rv-heavy', { exam: 'rv', optionalTest: (s) => (s.nonCommercialHeavy.exists ? '' : `${s.name} has no special license or test for a private RV or trailer, so this is practice, not preparation for a state exam.`) }),
];

for (const d of [...REGISTRY, COUNTRY_DEF]) for (const k of d.sections) if (!SECTIONS[k]) throw new Error(`registry: ${d.slug} uses unknown section ${k}`);
