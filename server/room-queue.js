'use strict';

module.exports = { sendQueued, enqueue, removeFromQueue, onQueueDisconnect, pumpQueue };

const crypto = require('node:crypto');
const { GRACE_MS, MAX_ROOMS, MAX_QUEUE, QUEUE_TICK_MS, TYPICAL_MATCH_MS } = require('./server-config');
const { serverBuild } = require('./server-build');
const { now, log, sendRaw } = require('./server-util');
const { rooms, queue } = require('./room-state');
const { liveRooms, roomFreeAt } = require('./room-lifecycle');
const { createRoom } = require('./room-create');

let queueTimer = null;

function queueIndexOfWs(ws) { return queue.findIndex(e => e.ws === ws); }
function queueEtaMs(pos) {
  const frees = [];
  let minutesSum = 0;
  for (const r of rooms.values()) {
    if (r.ended || r.alwaysOn) continue;
    frees.push(roomFreeAt(r));
    minutesSum += r.minutes || 0;
  }
  if (!frees.length) return 0;
  frees.sort((a, b) => a - b);
  const matchMs = minutesSum ? (minutesSum / frees.length) * 60_000 : TYPICAL_MATCH_MS;
  const rounds = Math.floor(pos / frees.length);
  const at = frees[pos % frees.length] + rounds * matchMs;
  return Math.max(0, at - now());
}
function sendQueued(e, pos) {
  sendRaw(e.ws, {
    t: 'queued', pos: pos + 1, eta: queueEtaMs(pos), qtoken: e.qtoken,
    rooms: liveRooms(), max: MAX_ROOMS, waiting: queue.length, build: serverBuild(),
  });
}
function broadcastQueue() {
  queue.forEach((e, i) => { if (!e.gone) sendQueued(e, i); });
  if (queue.length && !queueTimer) queueTimer = setInterval(broadcastQueue, QUEUE_TICK_MS);
  else if (!queue.length && queueTimer) { clearInterval(queueTimer); queueTimer = null; }
}
function enqueue(ws, m) {
  if (queue.length >= MAX_QUEUE) { sendRaw(ws, { t: 'no', r: 'qfull' }); return; }
  const e = { ws, msg: m, qtoken: crypto.randomUUID(), gone: false, dropTimer: null, at: now() };
  queue.push(e);
  ws._q = true;
  log('queued', String(m.code || '?'), `pos ${queue.length}`, `(${liveRooms()}/${MAX_ROOMS} stanze vive)`);
  broadcastQueue();
}
function removeFromQueue(ws) {
  const i = queueIndexOfWs(ws);
  if (i < 0) return;
  clearTimeout(queue[i].dropTimer);
  queue.splice(i, 1);
  ws._q = false;
  broadcastQueue();
}
function onQueueDisconnect(ws) {
  const i = queueIndexOfWs(ws);
  if (i < 0) return;
  const e = queue[i];
  e.gone = true;
  e.dropTimer = setTimeout(() => {
    const j = queue.indexOf(e);
    if (j >= 0) { queue.splice(j, 1); log('queue drop', e.msg && e.msg.code); broadcastQueue(); }
  }, GRACE_MS);
}
let pumping = false;
function pumpQueue() {
  if (pumping) return;
  pumping = true;
  try {
    while (queue.length && liveRooms() < MAX_ROOMS) {
      const i = queue.findIndex(e => !e.gone && e.ws && e.ws.readyState === 1);
      if (i < 0) break;
      const [e] = queue.splice(i, 1);
      clearTimeout(e.dropTimer);
      e.ws._q = false;
      log('queue → stanza', e.msg && e.msg.code, `(attesa ${Math.round((now() - e.at) / 1000)}s)`);
      createRoom(e.ws, e.msg);
    }
  } finally { pumping = false; }
  broadcastQueue();
}
