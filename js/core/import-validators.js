const IMPORT_NAME_MAX_LENGTH = 14;
const IMPORT_SCORES_MAX_ENTRIES = 10;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isImportedName(value) {
  return typeof value === 'string' && value.length >= 1 && value.length <= IMPORT_NAME_MAX_LENGTH && value.trim() === value;
}

function isImportedScore(value) {
  return isPlainObject(value)
    && isImportedName(value.name)
    && Number.isFinite(value.score)
    && (value.min === undefined || Number.isFinite(value.min))
    && (value.date === undefined || Number.isFinite(value.date));
}

function sanitizeImportedScores(value) {
  if (!Array.isArray(value) || value.length > IMPORT_SCORES_MAX_ENTRIES) return null;
  const kept = value.filter(isImportedScore).map(({ name, score, min, date }) => ({ name, score, min, date }));
  return kept.length || !value.length ? kept : null;
}

const IMPORT_SHIFT_JOBS = ['taxi', 'pizza', 'ambulance', 'patrol', 'fire', 'trucker'];
const IMPORT_SHIFT_MEDALS = [null, 'bronze', 'silver', 'gold'];
const IMPORT_SHIFT_SCORE_MAX = 1000000;
const IMPORT_SHIFT_JOBS_MAX = 1000;

const isIntegerInRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function isImportedShiftBest(value) {
  return isPlainObject(value)
    && isIntegerInRange(value.score, 0, IMPORT_SHIFT_SCORE_MAX)
    && IMPORT_SHIFT_MEDALS.includes(value.medal)
    && isIntegerInRange(value.jobs, 0, IMPORT_SHIFT_JOBS_MAX)
    && Number.isInteger(value.rules) && value.rules >= 1
    && Number.isFinite(value.date);
}

function isImportedShiftBests(value) {
  return isPlainObject(value)
    && Object.keys(value).every(job => IMPORT_SHIFT_JOBS.includes(job) && isImportedShiftBest(value[job]));
}

const IMPORT_RACE_BESTS_MAX = 24;
const IMPORT_RACE_FRAMES_MAX = 21600;
const IMPORT_RACE_MS_MAX = 360000;
const IMPORT_RACE_SPLITS_MAX = 12;

function isImportedRaceBest(value) {
  return isPlainObject(value)
    && isIntegerInRange(value.ms, 1, IMPORT_RACE_MS_MAX)
    && Array.isArray(value.splits) && value.splits.length <= IMPORT_RACE_SPLITS_MAX
    && value.splits.every(frames => isIntegerInRange(frames, 0, IMPORT_RACE_FRAMES_MAX))
    && (value.medal === undefined || IMPORT_SHIFT_MEDALS.includes(value.medal))
    && Number.isFinite(value.at);
}

function isImportedRaceId(id) {
  return typeof RACE_CATALOGUE !== 'undefined' && RACE_CATALOGUE.some(({ code }, index) => id === raceId(code, index) || id === legacyRaceId(code, index));
}

function isImportedRaceBests(value) {
  return isPlainObject(value)
    && Object.keys(value).length <= IMPORT_RACE_BESTS_MAX
    && Object.keys(value).every(id => isImportedRaceId(id) && isImportedRaceBest(value[id]));
}

const IMPORT_MUTATORS_PICK_MAX = 6;
const IMPORT_MUTATOR_ID_MAX_LENGTH = 16;

const IMPORT_SANITIZERS = { scores: value => sanitizeImportedScores(value), achievements: value => achSanitizeImport(value), careerStats: value => sanitizeCareerRecord(value), careerGoals: value => sanitizeCareerGoals(value), careerStreak: value => sanitizeStreak(value), careerLook: value => ({ v: 1, shirt: value.shirt, title: value.title }) };

function isImportedCareerStats(value) {
  return typeof sanitizeCareerRecord === 'function' && sanitizeCareerRecord(value) !== null;
}

function isImportedCareerGoals(value) {
  return typeof sanitizeCareerGoals === 'function' && sanitizeCareerGoals(value) !== null;
}

function isImportedMutatorsPick(value) {
  return Array.isArray(value)
    && value.length <= IMPORT_MUTATORS_PICK_MAX
    && value.every(id => typeof id === 'string' && id.length <= IMPORT_MUTATOR_ID_MAX_LENGTH);
}

const IMPORT_CAREER_XP_MAX = 10000000;

function isImportedCareerXp(value) {
  return isPlainObject(value) && value.v === 1 && isIntegerInRange(value.xp, 0, IMPORT_CAREER_XP_MAX);
}

function isImportedCareerStreak(value) {
  return typeof sanitizeStreak === 'function' && sanitizeStreak(value) !== null;
}

function isImportedCareerLook(value) {
  return typeof careerIsStoredLook === 'function' && careerIsStoredLook(value);
}

const IMPORT_CAREER_VALIDATORS = { careerXp: isImportedCareerXp, careerStats: isImportedCareerStats, careerGoals: isImportedCareerGoals, careerStreak: isImportedCareerStreak, careerLook: isImportedCareerLook };

const SURVIVAL_BEST_MS_MAX = 86400000;
const SURVIVAL_BEST_SCORE_MAX = 100000000;
const SURVIVAL_BEST_WAVE_MAX = 1441;
const SURVIVAL_BEST_KILLS_MAX = 100000;

function isValidSurvivalKills(kills) {
  return isPlainObject(kills)
    && isIntegerInRange(kills.cop, 0, SURVIVAL_BEST_KILLS_MAX)
    && isIntegerInRange(kills.soldier, 0, SURVIVAL_BEST_KILLS_MAX);
}

function isValidSurvivalBest(value) {
  return isPlainObject(value)
    && isIntegerInRange(value.ms, 0, SURVIVAL_BEST_MS_MAX)
    && isIntegerInRange(value.score, 0, SURVIVAL_BEST_SCORE_MAX)
    && isIntegerInRange(value.wave, 1, SURVIVAL_BEST_WAVE_MAX)
    && isValidSurvivalKills(value.kills)
    && Number.isFinite(value.at);
}
