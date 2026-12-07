'use strict';

const boards = require('../boards');
const ghostStore = require('../ghost-store');
const { registerValidator, framesToMs, checkElapsed } = require('../run-validate');
const { registerApiRoute } = require('../http-api');
const { raceCity, RACE_CODES } = require('../race-cities');
const { validateRaceLog } = require('../race-log-check');
const { loadPureScript } = require('../pure-scripts');

const { raceId } = loadPureScript('race/race-track.js', ['raceId']);
const RACE_LOG_MAX_BYTES = 20_000;
const RACE_ELAPSED_OPTIONS = { leadMs: 3000, pauseBudgetMs: 300_000 };
const WORLD_GHOSTS = 2;
const RACE_BOARD_IDS = Object.freeze(RACE_CODES.map((code, index) => raceId(code, index)));

boards.defineBoardKind('race', { order: 'asc', maxEntries: 100 });

function isKnownRace(roomCode, race) {
  return Number.isInteger(race) && RACE_CODES[race] === roomCode && raceCity(race) !== null;
}

function hasMutators(mutators) { return Array.isArray(mutators) && mutators.length > 0; }

function checkStart({ roomCode, race, mutators }) {
  if (!isKnownRace(roomCode, race)) return { ok: false, error: 'race_unknown' };
  return hasMutators(mutators) ? { ok: false, error: 'mutators_not_allowed' } : { ok: true };
}

function improvesOwnBest(boardId, name, value) {
  const { me } = boards.top(boardId, 1, name);
  return !me || value < me.value;
}

function worldGhostKeys(boardId, key, value) {
  const others = boards.top(boardId, WORLD_GHOSTS + 1).entries.filter(entry => boards.keyOf(entry.name) !== key);
  const ahead = others.filter(entry => entry.value <= value).map(entry => boards.keyOf(entry.name));
  const behind = others.filter(entry => entry.value > value).map(entry => boards.keyOf(entry.name));
  return [...ahead, key, ...behind].slice(0, WORLD_GHOSTS);
}

function recordWorldGhost(boardId, name, entry) {
  if (!improvesOwnBest(boardId, name, entry.ms)) return;
  const key = boards.keyOf(name);
  const keys = worldGhostKeys(boardId, key, entry.ms);
  if (keys.includes(key)) ghostStore.storeGhost(boardId, key, { name, ...entry });
  ghostStore.keepGhosts(boardId, keys);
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
  recordWorldGhost(boardId, name, { ms, at: now, ghost: log.ghost, splits: verdict.splits });
  return { ok: true, value: ms, ms, boards: [boardId], meta: { splits: verdict.splits } };
}

function readGhost(req, res, { query }) {
  const boardId = query.get('id');
  if (!RACE_BOARD_IDS.includes(boardId)) return { ok: false, error: 'bad_request' };
  const ghosts = ghostStore.ghostsFor(boardId).slice(0, WORLD_GHOSTS).map(({ name, ms, splits, ghost }) => ({ name, ms, splits, ghost }));
  return { ok: true, id: boardId, ghosts };
}

registerValidator('race', { validate: validateRace, checkStart, maxLogBytes: RACE_LOG_MAX_BYTES });
registerApiRoute('GET', '/ghosts', readGhost, 'ghosts');

module.exports = { checkStart, validateRace, validateRaceLog, readGhost, RACE_BOARD_IDS, WORLD_GHOSTS, RACE_LOG_MAX_BYTES };
