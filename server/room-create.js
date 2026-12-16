'use strict';

module.exports = { newRoom, createRoom };

const { HOST_MODE, MAX_ROOMS, MAX_ROOM_MINUTES, MAX_PLAYERS_CAP, MIN_ROOM_MINUTES } = require('./server-config');
const { clamp, now, log, sendRaw } = require('./server-util');
const { startSim } = require('./room-sim');
const { rooms } = require('./room-state');
const { normalizedPlayerName } = require('./player-fields');
const { startHostWatch } = require('./host-election');
const { scheduleEnd, liveRooms, scheduleReaper, destroyRoom } = require('./room-lifecycle');
const { addPlayer } = require('./room-join');
const { roomCodeAllowed } = require('./room-code');
const { roomArenaFields, recordArenaPlay } = require('./room-arena');

const ROOM_TITLE_MAX_LENGTH = 24;
function roomMinutes(rawMinutes) {
  const minutes = Math.max(0, +rawMinutes || 0);
  const flooredMinutes = minutes > 0 && minutes < MIN_ROOM_MINUTES ? MIN_ROOM_MINUTES : minutes;
  return Math.min(MAX_ROOM_MINUTES, flooredMinutes);
}
function sanitizeRoomTitle(rawTitle, fallbackName) {
  const title = String(rawTitle || '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, ROOM_TITLE_MAX_LENGTH).trim();
  return title || fallbackName;
}
function newRoom(code, settings) {
  return {
    code, startAt: now(), idSeq: 0, players: new Map(), endTimer: null, ended: false,
    hostId: null, hostLink: null, hostLinkBound: false, hostBindStartedAt: 0, hostLastFrameAt: 0, hostState: null, resigned: new Set(), hostWatchTimer: null,
    hostRttMs: null, hostPingSentAt: null, alwaysOn: false, idle: false, retiredTokens: null,
    ...settings,
  };
}
function createRoom(ws, m) {
  const code = String(m.code || '').toUpperCase();
  if (!roomCodeAllowed(code)) { sendRaw(ws, { t: 'no', r: 'badcode' }); return; }
  const existing = rooms.get(code);
  if (existing && existing.alwaysOn) { sendRaw(ws, { t: 'no', r: 'exists' }); return; }
  if (existing && !existing.ended && existing.players.size > 0) { sendRaw(ws, { t: 'no', r: 'exists' }); return; }
  const arenaFields = roomArenaFields(m);
  if (!arenaFields) { sendRaw(ws, { t: 'no', r: 'noarena' }); return; }
  if (existing) destroyRoom(existing);
  const isPublic = m.public === true;
  const room = newRoom(code, {
    pass: isPublic ? '' : String(m.pass || ''), title: sanitizeRoomTitle(m.title, normalizedPlayerName(m)), public: isPublic, max: clamp(+m.max || 4, 2, MAX_PLAYERS_CAP),
    minutes: roomMinutes(m.minutes), police: typeof m.police === 'boolean' ? m.police : true, dayNight: typeof m.dayNight === 'boolean' ? m.dayNight : true,
    ...arenaFields,
  });
  if (room.arenaId) recordArenaPlay(room.arenaId, ws._ip || 'unknown');
  rooms.set(code, room);
  scheduleEnd(room);
  scheduleReaper(room);
  if (HOST_MODE) startHostWatch(room);
  else startSim(room);
  log('room created', code, 'by', String(m.name || '?'),
      `(${room.minutes}min, max ${room.max}, sim ${room.sim ? 'on' : 'off'}, ${liveRooms()}/${MAX_ROOMS} vive)`);
  addPlayer(ws, room, m);
}
