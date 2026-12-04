const PATROL_BASE_FIRE_CD_MIN = 42;
const PATROL_BASE_FIRE_CD_MAX = 66;
const PATROL_FIRE_CD_FLOOR = 0.6;
const PATROL_FIRE_CD_STEP = 0.08;
const PATROL_MAX_ACCOMPLICES = 4;
const PATROL_OPENING_LEVELS = [
  { onFoot: 1, armedOnFoot: 0, vehicle: null },
  { onFoot: 2, armedOnFoot: 1, vehicle: null },
  { onFoot: 0, armedOnFoot: 0, vehicle: 'taxi' },
  { onFoot: 3, armedOnFoot: 3, vehicle: null },
  { onFoot: 0, armedOnFoot: 0, vehicle: 'armed' },
];

function patrolEndlessLevel(level) {
  const accomplices = Math.min(PATROL_MAX_ACCOMPLICES, Math.floor((level - PATROL_OPENING_LEVELS.length + 1) / 2));
  return { onFoot: accomplices, armedOnFoot: accomplices, vehicle: 'armed' };
}

function patrolFireCooldowns(level) {
  const levelsPastOpening = Math.max(0, level - PATROL_OPENING_LEVELS.length);
  const scale = Math.max(PATROL_FIRE_CD_FLOOR, 1 - PATROL_FIRE_CD_STEP * levelsPastOpening);
  return { fireCdMin: Math.round(PATROL_BASE_FIRE_CD_MIN * scale), fireCdMax: Math.round(PATROL_BASE_FIRE_CD_MAX * scale) };
}

function disarmPatrolLevel(crew) {
  return { ...crew, armedOnFoot: 0, vehicle: crew.vehicle ? 'taxi' : null };
}

function patrolLevel(completed, peaceful = false) {
  const level = Math.max(0, Math.floor(completed) || 0) + 1;
  const crew = level <= PATROL_OPENING_LEVELS.length ? { ...PATROL_OPENING_LEVELS[level - 1] } : patrolEndlessLevel(level);
  const rules = { level, ...crew, ...patrolFireCooldowns(level) };
  return peaceful ? disarmPatrolLevel(rules) : rules;
}

const patrolCriminalCount = rules => rules.onFoot + (rules.vehicle ? 1 : 0);

function patrolIntroKey(rules) {
  if (rules.level > PATROL_OPENING_LEVELS.length) return 'patrol.levelGang';
  if (rules.vehicle) return rules.vehicle === 'armed' ? 'patrol.levelArmedCar' : 'patrol.levelTaxi';
  if (rules.onFoot === 1) return 'patrol.levelOne';
  if (rules.armedOnFoot === 0) return 'patrol.levelThieves';
  return rules.armedOnFoot === rules.onFoot ? 'patrol.levelArmedGang' : 'patrol.levelTwo';
}

function patrolStopKey(rules) {
  if (patrolCriminalCount(rules) > 1) return 'patrol.stopGang';
  return rules.vehicle ? 'patrol.stopGetaway' : 'patrol.stopThief';
}

function resetPatrolLadder() {
  patrol.arrests = 0;
}

if (typeof module !== 'undefined') module.exports = { patrolLevel, patrolCriminalCount, PATROL_MAX_ACCOMPLICES };
