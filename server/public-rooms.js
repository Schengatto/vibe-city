'use strict';

const { pinAlwaysOnFirst, arenaListing } = require('./public-arena');
const { now } = require('./server-util');
const { rooms } = require('./room-state');
const { publicHostRttMs } = require('./host-link');
const { activeCount, roomFreeAt } = require('./room-lifecycle');
const { arenaIdField } = require('./room-arena');

const PUBLIC_ROOM_MIN_LEFT_MS = 60_000;
function publicRoomList() {
  const nowMs = now();
  const listed = [];
  for (const room of rooms.values()) {
    if (room.alwaysOn) { listed.push(alwaysOnListing(room, nowMs)); continue; }
    if (!room.public || room.ended) continue;
    const players = activeCount(room);
    const leftMs = roomFreeAt(room) - nowMs;
    if (players === 0 || leftMs < PUBLIC_ROOM_MIN_LEFT_MS) continue;
    listed.push({
      code: room.code, title: room.title, players, max: room.max,
      leftSec: room.minutes ? Math.round(leftMs / 1000) : null,
      hostRttMs: publicHostRttMs(room), ...arenaIdField(room),
    });
  }
  const leftRank = room => room.leftSec === null ? Infinity : room.leftSec;
  return pinAlwaysOnFirst(listed.sort((a, b) =>
    (a.players >= a.max) - (b.players >= b.max) || b.players - a.players || leftRank(b) - leftRank(a)));
}
function alwaysOnListing(room, nowMs) {
  const leftSec = room.idle ? null : Math.max(0, Math.round((roomFreeAt(room) - nowMs) / 1000));
  return arenaListing(room, activeCount(room), leftSec, publicHostRttMs(room));
}

module.exports = { publicRoomList };
