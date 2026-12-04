'use strict';

module.exports = {
  activeCount, roomLeftFrames, roster, scheduleEnd, liveRooms, roomFreeAt, scheduleReaper, destroyRoom,
  installIdleArena, startArenaRound, publicArenaHealth,
};

const { idleArenaSettings } = require('./public-arena');
const { HOST_MODE, MAX_ROOM_MS, MAX_ROOMS, END_LINGER_MS } = require('./server-config');
const { now, log, broadcast } = require('./server-util');
const { startSim, stopSim } = require('./room-sim');
const { rooms, PUBLIC_ARENA } = require('./room-state');
const { playerEntry } = require('./player-fields');
const { recordAll } = require('./room-scores');
const { startHostWatch, stopHostWatch } = require('./host-election');
const { pumpQueue } = require('./room-queue');
const { newRoom } = require('./room-create');

function activeCount(room) {
  let n = 0;
  for (const p of room.players.values()) if (!p.gone) n++;
  return n;
}
function roomLeftFrames(room) {
  if (!room.minutes) return 0;
  const remMs = room.minutes * 60_000 - (now() - room.startAt);
  return Math.max(0, Math.round((remMs / 1000) * 60));
}
function roster(room, exceptId) {
  const out = [];
  for (const p of room.players.values()) {
    if (p.gone || p.id === exceptId) continue;
    out.push(playerEntry(p));
  }
  return out;
}
function scheduleEnd(room) {
  clearTimeout(room.endTimer);
  if (!room.minutes) return;
  const ms = Math.max(0, room.minutes * 60_000 - (now() - room.startAt));
  room.endTimer = setTimeout(() => finishRoom(room), ms);
}
function finishRoom(room) {
  if (room.ended) return;
  room.ended = true;
  broadcast(room, { t: 'end' });
  recordAll(room);
  stopSim(room);
  stopHostWatch(room);
  clearTimeout(room.reaperTimer);
  room.reaperTimer = setTimeout(() => destroyRoom(room), END_LINGER_MS);
  log('room ended', room.code, `(posto liberato, ${liveRooms()}/${MAX_ROOMS} vive)`);
  pumpQueue();
  if (!room.alwaysOn) return;
  room.alwaysOn = false;
  installIdleArena(new Set([...room.players.values()].map(p => p.token)));
}
function liveRooms() {
  let n = 0;
  for (const r of rooms.values()) if (!r.ended && !r.alwaysOn) n++;
  return n;
}
function roomFreeAt(room) {
  if (room.ended) return 0;
  const byMatch = room.minutes ? room.startAt + room.minutes * 60_000 : Infinity;
  return Math.min(byMatch, room.startAt + MAX_ROOM_MS);
}
function scheduleReaper(room) {
  clearTimeout(room.reaperTimer);
  room.reaperTimer = setTimeout(() => {
    log('room reaped', room.code, `(vita > ${Math.round(MAX_ROOM_MS / 60_000)}min)`);
    broadcast(room, { t: 'end' });
    destroyRoom(room);
    pumpQueue();
  }, MAX_ROOM_MS);
}
function destroyRoom(room) {
  clearTimeout(room.endTimer);
  clearTimeout(room.reaperTimer);
  recordAll(room);
  stopSim(room);
  stopHostWatch(room);
  for (const p of room.players.values()) clearTimeout(p.dropTimer);
  if (rooms.get(room.code) === room) rooms.delete(room.code);
  log('room destroyed', room.code);
  if (room.alwaysOn) installIdleArena();
}
function installIdleArena(retiredTokens) {
  rooms.set(PUBLIC_ARENA.code, newRoom(PUBLIC_ARENA.code, idleArenaSettings(PUBLIC_ARENA, retiredTokens)));
  log('public arena idle', PUBLIC_ARENA.code);
}
function startArenaRound(room) {
  room.idle = false;
  room.startAt = now();
  scheduleEnd(room);
  if (HOST_MODE && !PUBLIC_ARENA.forceServerSim) startHostWatch(room);
  else startSim(room);
  log('public arena round started', room.code, `(${room.minutes}min, max ${room.max}, sim ${room.sim ? 'on' : 'off'})`);
}
function publicArenaHealth() {
  const room = PUBLIC_ARENA.enabled ? rooms.get(PUBLIC_ARENA.code) : null;
  if (!room) return null;
  return { code: room.code, state: room.idle ? 'idle' : 'running', players: activeCount(room) };
}
