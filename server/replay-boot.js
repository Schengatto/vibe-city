'use strict';

const { loadPureScript } = require('./pure-scripts');
const { SHIFT_JOBS } = require('./shift-jobs');

const { SHIFT_MINUTES, SHIFT_RULES_VERSION } = loadPureScript('missions/job-score.js', ['SHIFT_MINUTES', 'SHIFT_RULES_VERSION']);
const { CHALLENGE_JOB_IDS, CHALLENGE_KINDS, parseChallengeId } = loadPureScript('challenges/challenge-def.js', ['CHALLENGE_JOB_IDS', 'CHALLENGE_KINDS', 'parseChallengeId']);
const { MUTATOR_IDS } = loadPureScript('runs/mutators.js', ['MUTATOR_IDS']);

const REPLAY_BOOT_KEYS = ['roomCode', 'peace', 'minutes', 'police', 'mutators', 'mode', 'job', 'challengeId', 'rules', 'view', 'touch'];
const REPLAY_ROOM_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;
const REPLAY_VIEW_MIN = 64;
const REPLAY_VIEW_MAX = 8192;
const REPLAY_MODE_MINUTES = { shift: SHIFT_MINUTES, daily: CHALLENGE_KINDS.daily.minutes, weekly: CHALLENGE_KINDS.weekly.minutes };
const REPLAY_TICK_CAP_MARGIN = 600;
const REPLAY_CPU_BUDGET_MS = 20000;
const jobsForMode = mode => (mode === 'shift' ? SHIFT_JOBS : CHALLENGE_JOB_IDS);

const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const isViewSide = value => Number.isInteger(value) && value >= REPLAY_VIEW_MIN && value <= REPLAY_VIEW_MAX;

function bootKeysError(boot) {
  const keys = Object.keys(boot);
  if (keys.some(key => !REPLAY_BOOT_KEYS.includes(key))) return 'unknown_key';
  return REPLAY_BOOT_KEYS.every(key => keys.includes(key)) ? null : 'missing_key';
}

function mutatorsError(mutators) {
  if (!Array.isArray(mutators) || mutators.length > MUTATOR_IDS.length) return 'mutators';
  if (!mutators.every(id => MUTATOR_IDS.includes(id))) return 'mutators';
  return new Set(mutators).size === mutators.length ? null : 'mutators';
}

function challengeIdError(mode, challengeId) {
  if (mode === 'shift') return challengeId === null ? null : 'challengeId';
  const parsed = typeof challengeId === 'string' ? parseChallengeId(challengeId) : null;
  return parsed && parsed.kind === mode ? null : 'challengeId';
}

const REPLAY_BOOT_CHECKS = [
  ['roomCode', boot => typeof boot.roomCode === 'string' && REPLAY_ROOM_CODE_PATTERN.test(boot.roomCode)],
  ['mode', boot => typeof boot.mode === 'string' && Object.prototype.hasOwnProperty.call(REPLAY_MODE_MINUTES, boot.mode)],
  ['job', boot => jobsForMode(boot.mode).includes(boot.job)],
  ['minutes', boot => boot.minutes === REPLAY_MODE_MINUTES[boot.mode]],
  ['peace', boot => typeof boot.peace === 'boolean'],
  ['police', boot => typeof boot.police === 'boolean'],
  ['rules', boot => boot.rules === SHIFT_RULES_VERSION],
  ['view', boot => Array.isArray(boot.view) && boot.view.length === 2 && boot.view.every(isViewSide)],
  ['touch', boot => boot.touch === 0 || boot.touch === 1],
];

function replayBootError(boot) {
  if (!isPlainObject(boot)) return 'boot';
  const keysError = bootKeysError(boot);
  if (keysError) return keysError;
  const failed = REPLAY_BOOT_CHECKS.find(([, check]) => !check(boot));
  if (failed) return failed[0];
  return mutatorsError(boot.mutators) || challengeIdError(boot.mode, boot.challengeId);
}

const replayTickCap = boot => boot.minutes * 3600 + REPLAY_TICK_CAP_MARGIN;

module.exports = { replayBootError, replayTickCap, REPLAY_BOOT_KEYS, REPLAY_VIEW_MIN, REPLAY_VIEW_MAX, REPLAY_CPU_BUDGET_MS };
