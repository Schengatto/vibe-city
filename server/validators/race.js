'use strict';

const boards = require('../boards');
const ghostStore = require('../ghost-store');
const { registerValidator, framesToMs, checkElapsed } = require('../run-validate');
const { registerApiRoute } = require('../http-api');
const { raceCity, RACE_CODES } = require('../race-cities');
const { validateRaceLog } = require('../race-log-check');

const RACE_LOG_MAX_BYTES = 20_000;
const RACE_ELAPSED_OPTIONS = { leadMs: 3000, pauseBudgetMs: 300_000 };
const RACE_BOARD_IDS = Object.freeze(RACE_CODES.map((code, index) => `race:${code}:${index}`));

boards.defineBoardKind('race', { order: 'asc', maxEntries: 100 });

function isKnownRace(roomCode, race) {
  return Number.isInteger(race) && RACE_CODES[race] === roomCode && raceCity(race) !== null;
}

function hasMutators(mutators) { return Array.isArray(mutators) && mutators.length > 0; }

function checkStart({ roomCode, race, mutators }) {
  if (!isKnownRace(roomCode, race)) return { ok: false, error: 'race_unknown' };
  return hasMutators(mutators) ? { ok: false, error: 'mutators_not_allowed' } : { ok: true };
}

function becomesLeader(boardId, value) {
  const [leader] = boards.top(boardId, 1).entries;
  return !leader || value < leader.value;
}

function validateRace({ run, log, name, now }) {
  if (!isKnownRace(run.roomCode, run.race)) return { ok: false, reason: 'race_unknown' };
  if (hasMutators(run.mutators)) return { ok: false, reason: 'mutators' };
  const city = raceCity(run.race);
  const verdict = validateRaceLog(log, city.track, city.view);
  if (!verdict.ok) return verdict;
  if (checkElapsed(verdict.frames, run, now, RACE_ELAPSED_OPTIONS)) return { ok: false, reason: 'elapsed' };
  const boardId = RACE_BOARD_IDS[run.race];
  const ms = Math.round(framesToMs(verdict.frames));
  if (becomesLeader(boardId, ms)) ghostStore.storeGhost(boardId, { name, ms, at: now, ghost: log.ghost });
  return { ok: true, value: ms, ms, boards: [boardId], meta: { splits: verdict.splits } };
}

function readGhost(req, res, { query }) {
  const boardId = query.get('id');
  if (!RACE_BOARD_IDS.includes(boardId)) return { ok: false, error: 'bad_request' };
  const ghost = ghostStore.ghostFor(boardId);
  return ghost ? { ok: true, id: boardId, ...ghost } : { ok: false, error: 'not_found' };
}

registerValidator('race', { validate: validateRace, checkStart, maxLogBytes: RACE_LOG_MAX_BYTES });
registerApiRoute('GET', '/ghosts', readGhost, 'ghosts');

module.exports = { checkStart, validateRace, validateRaceLog, readGhost, RACE_BOARD_IDS, RACE_LOG_MAX_BYTES };
