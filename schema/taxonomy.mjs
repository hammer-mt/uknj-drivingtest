// Shared vocabularies. The validator and the site both import these.
export const TOPICS = [
  'signs', 'signals-markings', 'right-of-way', 'speed', 'parking', 'turns-lanes', 'sharing-road',
  'school-emergency', 'alcohol-drugs', 'phones-belts-kids', 'night-weather', 'highway', 'licensing-law',
  'gdl', 'points-penalties', 'vehicle-crash', 'state-quirks', 'seniors-medical', 'documents-process',
  'motorcycle', 'moped', 'cdl-general', 'cdl-airbrakes', 'cdl-combination', 'cdl-hazmat', 'cdl-passenger',
  'cdl-schoolbus', 'cdl-tanker', 'cdl-doubles', 'cdl-pretrip', 'cdl-state',
  'rv-heavy', 'for-hire',
];

// Why a question or fact bites. Tags drive which segments see which content.
export const TRAITS = [
  // driving-culture traits (assigned to countries)
  'left-side-driver', 'metric', 'roundabout-native', 'priority-right', 'no-turn-on-red', 'manual-transmission',
  'low-bac-home', 'no-school-bus-law', 'no-all-way-stop', 'two-wheeler-native', 'informal-lanes', 'horn-culture',
  'camera-enforcement', 'kmh', 'vienna-signs', 'flashing-green', 'rear-amber',
  // life-stage and status traits
  'teen', 'adult-novice', 'senior', 'out-of-state', 'reinstatement', 'lapsed', 'retaker', 'anxious', 'military',
  'esl', 'low-literacy', 'neurodivergent', 'deaf', 'physical-disability', 'low-vision', 'medical',
  'student-visa', 'work-visa', 'humanitarian', 'undocumented', 'au-pair', 'territory', 'parent',
  // vehicle traits
  'motorcycle', 'moped', 'cdl', 'rv', 'for-hire',
  // place traits
  'urban', 'rural', 'winter', 'desert', 'mountain', 'coastal', 'everyone',
];

export const FAMILIES = [
  'teen', 'adult-first', 'foreign', 'immigration', 'relocation', 'senior', 'medical', 'reinstatement',
  'retake', 'language', 'accessibility', 'motorcycle', 'moped', 'cdl', 'for-hire', 'rv-heavy', 'military', 'parent',
];
