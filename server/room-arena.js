'use strict';

const arenaStore = require('./arenas');
const { arenaOwnerKey } = require('./rate-limit');

const DAY_MS = 86_400_000;
const MAX_COUNTED_PLAYS = 20_000;
const countedPlays = new Set();
let countedDay = -1;

function roomArenaFields(hello) {
  const arenaId = hello.arenaId;
  if (arenaId === undefined || arenaId === null) return {};
  if (typeof arenaId !== 'string' || !arenaStore.ID_PATTERN.test(arenaId)) return null;
  const stored = arenaStore.lookup(arenaId);
  return stored ? { arenaId, arenaJson: stored.json } : null;
}

function arenaIdField(room) {
  return room.arenaId ? { arenaId: room.arenaId } : {};
}

function recordArenaPlay(arenaId, ip, nowMs = Date.now()) {
  const day = Math.floor(nowMs / DAY_MS);
  if (day !== countedDay) { countedPlays.clear(); countedDay = day; }
  const playKey = arenaId + ':' + arenaOwnerKey(ip);
  if (countedPlays.has(playKey)) return false;
  countedPlays.add(playKey);
  if (countedPlays.size > MAX_COUNTED_PLAYS) countedPlays.delete(countedPlays.values().next().value);
  return arenaStore.recordPlay(arenaId);
}

module.exports = { roomArenaFields, arenaIdField, recordArenaPlay };
