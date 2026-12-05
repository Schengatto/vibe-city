'use strict';

const arenaStore = require('./arenas');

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

module.exports = { roomArenaFields, arenaIdField };
