'use strict';

const { createRoomSim } = require('./sim-loader');
const { HOST_MODE, HOST_STALL_MS, HOST_BIND_MS, HOST_STALL_CHECK_MS } = require('./server-config');
const { serverBuild } = require('./server-build');
const { now, log, quotedForLog, broadcast } = require('./server-util');
const { startSim } = require('./room-sim');
const { normalizedBuild, isBetterHost } = require('./player-fields');

function hostModeActive(room) {
  return HOST_MODE && !room.sim && !room.ended;
}
function handshakeSimFields(room) {
  return HOST_MODE ? { sim: true, host: room.hostId } : { sim: !!room.sim };
}
function pickHost(room, excludeId) {
  let build;
  let best = null;
  for (const p of room.players.values()) {
    if (p.gone || p.id === excludeId || room.resigned.has(p.id)) continue;
    if (build === undefined) build = normalizedBuild(serverBuild());
    if (p.build !== build) continue;
    if (!best || isBetterHost(p, best)) best = p;
  }
  return best;
}
function closeHostLink(room) {
  const link = room.hostLink;
  room.hostLink = null;
  if (link) { try { link.close(); } catch {} }
}
function migrationCause(room, reason, detail) {
  const silentMs = room.hostLastFrameAt ? now() - room.hostLastFrameAt : 'none';
  return `reason=${reason} prev=${room.hostId ?? 'none'} silentMs=${silentMs}${detail ? ' ' + detail : ''}`;
}
function fallbackToServerSim(room, cause) {
  if (!createRoomSim || room.sim || room.ended) return;
  startSim(room);
  if (!room.sim) return;
  const savedRowById = new Map((room.hostState?.players || [])
    .filter(row => row && typeof row.id === 'string').map(row => [row.id, row]));
  for (const p of room.players.values()) {
    const savedRow = savedRowById.get(p.id);
    if (savedRow) room.sim.restorePlayer(p.id, p.name, p.shirtIdx, savedRow);
    else room.sim.addPlayer(p.name, p.shirtIdx, p.id);
  }
  room.hostState = null;
  broadcast(room, { t: 'host', id: null });
  log('server sim fallback', room.code, cause);
}
function electHost(room, excludeId, reason, detail = '') {
  const cause = migrationCause(room, reason, detail);
  const next = pickHost(room, excludeId);
  closeHostLink(room);
  room.hostId = next ? next.id : null;
  room.hostLinkBound = false;
  room.hostRttMs = null;
  room.hostPingSentAt = null;
  awaitFirstHostFrame(room);
  if (!next) { fallbackToServerSim(room, cause); return; }
  broadcast(room, { t: 'host', id: next.id, name: next.name });
  log('host', room.code, next.id, quotedForLog(next.name), cause);
}
function migrateHostIfPossible(room, reason, detail) {
  if (hostModeActive(room) && pickHost(room, room.hostId)) electHost(room, room.hostId, reason, detail);
}
function excludeHost(room, reason, detail) {
  room.resigned.add(room.hostId);
  electHost(room, room.hostId, reason, detail);
}
function ensureHost(room) {
  if (!hostModeActive(room)) return;
  const current = room.players.get(room.hostId);
  if (current && !current.gone) return;
  if (room.hostId === null) electHost(room, null, 'first');
  else if (pickHost(room, null)) electHost(room, null, 'disconnect');
}
function awaitFirstHostFrame(room) {
  room.hostBindStartedAt = now();
  room.hostLastFrameAt = 0;
}
function hostStalled(room) {
  if (!room.hostId) return false;
  if (room.hostLastFrameAt) return now() - room.hostLastFrameAt >= HOST_STALL_MS;
  return now() - room.hostBindStartedAt >= HOST_BIND_MS;
}
function startHostWatch(room) {
  room.hostWatchTimer = setInterval(() => {
    if (room.players.size > 1 && hostStalled(room)) migrateHostIfPossible(room, room.hostLastFrameAt ? 'stall' : 'bind');
  }, HOST_STALL_CHECK_MS);
}
function stopHostWatch(room) {
  clearInterval(room.hostWatchTimer); room.hostWatchTimer = null;
  closeHostLink(room);
}

module.exports = {
  hostModeActive, handshakeSimFields, electHost, excludeHost, migrateHostIfPossible, ensureHost, awaitFirstHostFrame,
  startHostWatch, stopHostWatch,
};
