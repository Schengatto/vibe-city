'use strict';

const { performance } = require('node:perf_hooks');
const leaderboard = require('./leaderboard');
const {
  HOST_LINK_MESSAGES_PER_SECOND, HOST_LINK_MESSAGE_BURST, HOST_RTT_SMOOTHING, HOST_SILENCE_LOGGED_MS,
  SNAPSHOT_FRAME_BYTE, FRAME_SEPARATOR_BYTE, MAX_PAYLOAD,
} = require('./server-config');
const { now, log, quotedForLog, broadcast, sendRaw } = require('./server-util');
const { rooms } = require('./room-state');
const { hostModeActive, excludeHost, migrateHostIfPossible, awaitFirstHostFrame } = require('./host-election');
const { relaySnapshot, relayBinarySnapshot, relayHostPong } = require('./host-relay');

function handleHostLink(ws, m) {
  const room = rooms.get(String(m.code || '').toUpperCase());
  const p = room && typeof m.token === 'string' && [...room.players.values()].find(pp => pp.token === m.token);
  if (!p || !hostModeActive(room) || room.hostId !== p.id) { ws.terminate(); return; }
  const rebinding = room.hostLinkBound;
  const previousLink = room.hostLink;
  room.hostLink = ws;
  room.hostLinkBound = true;
  ws._hostRoom = room;
  if (previousLink) awaitFirstHostFrame(room);
  if (previousLink && previousLink !== ws) { try { previousLink.close(); } catch {} }
  sendRaw(ws, {
    t: 'hoststart',
    roster: [...room.players.values()].map(pp => ({ id: pp.id, name: pp.name, shirtIdx: pp.shirtIdx })),
    state: room.hostState?.players || [],
    police: room.police,
  });
  pingHostLink(room);
  if (rebinding) broadcast(room, { t: 'host', id: p.id, name: p.name });
  log('hostlink', room.code, p.id);
}
function pingHostLink(room) {
  if (!room.hostLink || room.hostLink.readyState !== 1) return;
  room.hostPingSentAt = performance.now();
  sendRaw(room.hostLink, { t: 'hp', c: room.hostPingSentAt });
}
function pingHostLinks() {
  for (const room of rooms.values()) if (hostModeActive(room) && room.hostLink) pingHostLink(room);
}
function onHostPingEcho(room, m) {
  if (room.hostPingSentAt === null || m.c !== room.hostPingSentAt) return;
  const sample = performance.now() - m.c;
  room.hostRttMs = room.hostRttMs === null ? sample : room.hostRttMs + (sample - room.hostRttMs) * HOST_RTT_SMOOTHING;
  room.hostPingSentAt = null;
}
function publicHostRttMs(room) {
  if (room.sim) return 0;
  return room.hostRttMs === null ? null : Math.round(room.hostRttMs);
}
function onHostLinkHello(ws, data) {
  let m = null;
  if (data.length <= MAX_PAYLOAD) { try { m = JSON.parse(data); } catch {} }
  if (m && m.t === 'hostlink') handleHostLink(ws, m);
  else ws.terminate();
}
function withinHostLinkRate(ws) {
  const at = now();
  ws._rateTokens = Math.min(HOST_LINK_MESSAGE_BURST,
    ws._rateTokens + ((at - ws._rateCheckedAt) * HOST_LINK_MESSAGES_PER_SECOND) / 1000);
  ws._rateCheckedAt = at;
  if (ws._rateTokens < 1) return false;
  ws._rateTokens--;
  return true;
}
function plausibleHostRow(row, elapsedMs) {
  const totals = leaderboard.plausibleTotals({ score: row.s, kills: row.k, deaths: row.d }, elapsedMs);
  return { ...row, s: totals.score, k: totals.kills, d: totals.deaths };
}
function roomHostRows(room, rows) {
  if (!Array.isArray(rows)) return [];
  const elapsedMs = now() - room.startAt;
  return rows.filter(row => row && typeof row.id === 'string' && room.players.has(row.id))
    .map(row => plausibleHostRow(row, elapsedMs));
}
function noteHostFrame(room) {
  const at = now();
  const silentMs = room.hostLastFrameAt ? at - room.hostLastFrameAt : 0;
  if (silentMs > HOST_SILENCE_LOGGED_MS) log('host back', room.code, room.hostId, `silentMs=${silentMs}`);
  room.hostLastFrameAt = at;
}
function onHostLinkMessage(ws, data, isBinary) {
  const room = ws._hostRoom;
  if (room.hostLink !== ws) return;
  if (isBinary) {
    noteHostFrame(room);
    relayBinarySnapshot(room, data);
    return;
  }
  const isSnapshot = data[0] === SNAPSHOT_FRAME_BYTE && data[1] === FRAME_SEPARATOR_BYTE;
  if (!isSnapshot && data.length > MAX_PAYLOAD) return;
  if (isSnapshot) { noteHostFrame(room); relaySnapshot(room, data); return; }
  let m = null;
  try { m = JSON.parse(data); } catch {}
  if (m && m.t === 'hpo') { onHostPingEcho(room, m); return; }
  if (m && m.t === 'hpong') { relayHostPong(room, m); return; }
  if (m && m.t === 'hfail') { excludeHost(room, 'sim-error', `error=${quotedForLog(m.e)}`); return; }
  noteHostFrame(room);
  if (!m || m.t !== 'hst') return;
  room.hostState = {
    players: roomHostRows(room, m.players),
    scores: roomHostRows(room, m.scores).map(({ id, k, d, s }) => ({ id, k, d, s })),
  };
}
function onHostLinkClose(ws, closeCode) {
  const room = ws._hostRoom;
  if (!room || room.hostLink !== ws) return;
  room.hostLink = null;
  log('hostlink closed', room.code, room.hostId, `code=${closeCode}`);
  migrateHostIfPossible(room, 'link-close', `code=${closeCode}`);
  awaitFirstHostFrame(room);
}

module.exports = {
  pingHostLinks, publicHostRttMs, onHostLinkHello, withinHostLinkRate, onHostLinkMessage, onHostLinkClose,
};
