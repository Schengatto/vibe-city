const JOB_TRAVEL_PX_PER_FRAME = { taxi: 3.3, pizza: 3.4, ambulance: 3.3, patrol: 2.9, fire: 2.9, trucker: 2.2 };
const JOB_TIMER_STEP = 0.05;
const JOB_TIMER_FLOOR = 0.65;
const FIRE_HP_STEP = 0.12;
const FIRE_HP_CAP = 2;
const FRAGILE_PATIENT_LEVEL = 3;
const PATIENT_FRAGILITY_BASE = 1.5;
const PATIENT_FRAGILITY_STEP = 0.25;
const PATIENT_FRAGILITY_CAP = 3;

function jobLevel(completed) {
  return Math.max(0, Math.floor(completed) || 0) + 1;
}

function jobTimerFactor(level) {
  return Math.max(JOB_TIMER_FLOOR, 1 - JOB_TIMER_STEP * (level - 1));
}

function fireHpScale(level) {
  return Math.min(FIRE_HP_CAP, 1 + FIRE_HP_STEP * (level - 1));
}

function patientFragility(level) {
  if (level < FRAGILE_PATIENT_LEVEL) return 0;
  return Math.min(PATIENT_FRAGILITY_CAP, PATIENT_FRAGILITY_BASE + PATIENT_FRAGILITY_STEP * (level - FRAGILE_PATIENT_LEVEL));
}

if (typeof module !== 'undefined') module.exports = { JOB_TRAVEL_PX_PER_FRAME, jobLevel, jobTimerFactor, fireHpScale, patientFragility, FRAGILE_PATIENT_LEVEL };
