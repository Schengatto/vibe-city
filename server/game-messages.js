'use strict';

const { GRACE_MS, HOST_MODE } = require('./server-config');
const { now, log, broadcast, sendRaw, acceptEmote, pongFor } = require('./server-util');
const { playedMs, recordPlayer } = require('./room-scores');
const { hostModeActive, electHost, excludeHost, migrateHostIfPossible } = require('./host-election');
const { forwardInputToHost, forwardHostPing, relayRtcSignal } = require('./host-relay');
const { activeCount, destroyRoom } = require('./room-lifecycle');
const { pumpQueue } = require('./room-queue');

function onGameMessage(ws, m) {
  const room = ws._room;
  const p = room && room.players.get(ws._pid);
  if (!room || !p) return;
  switch (m.t) {
    case 'i':
      if (room.sim) room.sim.applyInput(p.id, m);
      else if (HOST_MODE && p.id !== room.hostId) forwardInputToHost(room, m, p.id);
      break;
    case 'resign':
      if (!hostModeActive(room) || room.hostId !== p.id) break;
      excludeHost(room, 'resign');
      break;
    case 'rtc':
      relayRtcSignal(room, p, m);
      break;
    case 's': case 'shot': case 'punch': case 'rocket': case 'park': case 'gone':
      broadcast(room, { ...m, id: p.id }, p.id);
      break;
    case 'kill': {
      const target = room.players.get(m.to);
      if (target && !target.gone) sendRaw(target.ws, { t: 'kill', id: p.id });
      break;
    }
    case 'emo':
      if (acceptEmote(p, m.e, now())) broadcast(room, { t: 'emo', e: m.e, id: p.id }, p.id);
      break;
    case 'ping':
      sendRaw(ws, pongFor(m, room));
      break;
    case 'hping':
      forwardHostPing(room, p, m);
      break;
    case 'leave':
      if (p.ws !== ws || (activeCount(room) <= 1 && m.quit !== true)) break;
      markGone(p);
      removePlayer(room, p);
      break;
  }
}

function markGone(p) {
  p.gone = true;
  p.playedMs = playedMs(p); p.activeSince = 0;
}
function removePlayer(room, p) {
  clearTimeout(p.dropTimer); p.dropTimer = null;
  recordPlayer(room, p);
  room.players.delete(p.id);
  if (room.sim) room.sim.removePlayer(p.id);
  broadcast(room, { t: 'leave', id: p.id });
  sendRaw(room.hostLink, { t: 'leave', id: p.id });
  log('leave', room.code, p.id, p.name);
  if (room.players.size === 0) { const live = !room.ended; destroyRoom(room); if (live) pumpQueue(); }
  else if (room.hostId === p.id && hostModeActive(room)) electHost(room, p.id, 'leave');
}
function onDisconnect(ws, closeCode) {
  const room = ws._room;
  const p = room && room.players.get(ws._pid);
  if (!p || p.ws !== ws) return;
  if (p.gone) return;
  markGone(p);
  if (room.hostId === p.id) migrateHostIfPossible(room, 'disconnect', `code=${closeCode}`);
  p.dropTimer = setTimeout(() => removePlayer(room, p), GRACE_MS);
}

module.exports = { onGameMessage, onDisconnect };
