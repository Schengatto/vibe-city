'use strict';

const boards = require('../boards');
const { registerValidator, framesToMs, checkElapsed, clampPerMinute, isInt } = require('../run-validate');
const { loadPureScript } = require('../pure-scripts');

const { survivalScore, survivalWave } = loadPureScript('runs/survival.js', ['survivalScore', 'survivalWave']);

const SURVIVAL_LOG_VERSION = 1;
const SURVIVAL_LOG_MAX_BYTES = 512;
const SURVIVAL_MIN_FRAMES = 600;
const SURVIVAL_MAX_FRAMES = 3 * 60 * 60 * 60;
const SURVIVAL_MAX_KILLS = 100_000;
const SURVIVAL_END_KINDS = new Set(['dead', 'busted']);
const SURVIVAL_KILLS_PER_MINUTE = { cop: 30, soldier: 20 };
const SURVIVAL_ROOM_PATTERN = /^P[A-Z0-9]{3,11}$/;
const SURVIVAL_BOARD_ID = 'survival:all';

boards.defineBoardKind('survival', { order: 'desc', maxEntries: 100 });

const hasMutators = mutators => Array.isArray(mutators) && mutators.length > 0;
const isKillCount = count => isInt(count, 0, SURVIVAL_MAX_KILLS);

function hasValidKills(kills) {
  return Boolean(kills) && typeof kills === 'object' && isKillCount(kills.cop) && isKillCount(kills.soldier);
}

function survivalLogFailure(log) {
  if (!log || typeof log !== 'object' || log.v !== SURVIVAL_LOG_VERSION) return 'shape';
  if (!SURVIVAL_END_KINDS.has(log.end)) return 'end';
  if (!isInt(log.frames, SURVIVAL_MIN_FRAMES, SURVIVAL_MAX_FRAMES)) return 'frames';
  if (!hasValidKills(log.kills)) return 'kills';
  if (!Number.isInteger(log.score)) return 'shape';
  return null;
}

function clampedKills(kills, ms) {
  return {
    cop: clampPerMinute(kills.cop, SURVIVAL_KILLS_PER_MINUTE.cop, ms),
    soldier: clampPerMinute(kills.soldier, SURVIVAL_KILLS_PER_MINUTE.soldier, ms),
  };
}

function validateSurvival({ run, log, now }) {
  if (hasMutators(run.mutators)) return { ok: false, reason: 'mutators' };
  const logFailure = survivalLogFailure(log);
  if (logFailure) return { ok: false, reason: logFailure };
  if (checkElapsed(log.frames, run, now)) return { ok: false, reason: 'elapsed' };
  const reportedKills = { cop: log.kills.cop, soldier: log.kills.soldier };
  if (survivalScore(log.frames, reportedKills) !== log.score) return { ok: false, reason: 'score' };
  const ms = Math.round(framesToMs(log.frames));
  const kills = clampedKills(reportedKills, ms);
  return {
    ok: true,
    value: ms,
    ms,
    boards: [SURVIVAL_BOARD_ID],
    meta: { score: survivalScore(log.frames, kills), wave: survivalWave(log.frames), kills },
  };
}

const hasForeignStartFields = ({ job, challengeId, race }) => job != null || challengeId != null || race != null;

function checkSurvivalStart(body) {
  const { roomCode, mutators } = body;
  if (!SURVIVAL_ROOM_PATTERN.test(roomCode)) return { ok: false, error: 'bad_request' };
  if (hasForeignStartFields(body)) return { ok: false, error: 'bad_request' };
  return hasMutators(mutators) ? { ok: false, error: 'mutators_not_allowed' } : { ok: true };
}

registerValidator('survival', { validate: validateSurvival, checkStart: checkSurvivalStart, maxLogBytes: SURVIVAL_LOG_MAX_BYTES });

module.exports = {
  validateSurvival, checkSurvivalStart, SURVIVAL_BOARD_ID, SURVIVAL_LOG_MAX_BYTES, SURVIVAL_MIN_FRAMES, SURVIVAL_KILLS_PER_MINUTE,
};
