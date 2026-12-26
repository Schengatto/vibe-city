'use strict';

const { createRoomSim } = require('./sim-loader');
const { HOST_MODE, HOST_STALL_MS, HOST_BIND_MS, HOST_STALL_CHECK_MS } = require('./server-config');
const { serverBuild } = require('./server-build');
const { now, log, quotedForLog, broadcast } = require('./server-util');
const { startSim } = require('./room-sim');
const { normalizedBuild, isBetterHost } = require('./player-fields');
const { reachableFor } = require('./reachability');

function hostModeActive(room) {
  return HOST_MODE && !room.sim && !room.ended;
}
function handshakeSimFields(room) {
  return HOST_MODE ? { sim: true, host: room.hostId } : { sim: !!room.sim };
}
function pickHost(room, excludeId, reachableMs) {
  let build;
  let best = null;
  for (const p of room.players.values()) {
    if (p.gone || p.id === excludeId || room.resigned.has(p.id)) continue;
    if (build === undefined) build = normalizedBuild(serverBuild());
    if (p.build !== build) continue;
    if (reachableMs !== undefined && !reachableFor(p, reachableMs)) continue;
    if (!best || isBetterHost(p, best)) best = p;
  }
  return best;
}
function pickHostNow(room, excludeId) {
  return pickHost(room, excludeId, 0) || pickHost(room, excludeId);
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
function electHost(room, excludeId, reason, detail) {
  installHost(room, pickHostNow(room, excludeId), reason, detail);
}
function installHost(room, next, reason, detail = '') {
  const cause = migrationCause(room, reason, detail);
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
  if (!hostModeActive(room)) return;
  const next = pickHostNow(room, room.hostId);
  if (next) installHost(room, next, reason, detail);
}
function replaceSilentHost(room) {
  if (!hostModeActive(room)) return;
  const next = pickHost(room, room.hostId, hostSilenceLimitMs(room));
  if (next) installHost(room, next, room.hostLastFrameAt ? 'stall' : 'bind');
}
function excludeHost(room, reason, detail) {
  room.resigned.add(room.hostId);
  electHost(room, room.hostId, reason, detail);
}
function ensureHost(room) {
  if (!hostModeActive(room)) return;
  const current = room.players.get(room.hostId);
  if (current && !current.gone) return;
  if (room.hostId === null) { electHost(room, null, 'first'); return; }
  const next = pickHostNow(room, null);
  if (next) installHost(room, next, 'disconnect');
}
function awaitFirstHostFrame(room) {
  room.hostBindStartedAt = now();
  room.hostLastFrameAt = 0;
}
function hostSilenceLimitMs(room) {
  return room.hostLastFrameAt ? HOST_STALL_MS : HOST_BIND_MS;
}
function hostStalled(room) {
  if (!room.hostId) return false;
  return now() - (room.hostLastFrameAt || room.hostBindStartedAt) >= hostSilenceLimitMs(room);
}
function startHostWatch(room) {
  room.hostWatchTimer = setInterval(() => {
    if (room.players.size > 1 && hostStalled(room)) replaceSilentHost(room);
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
