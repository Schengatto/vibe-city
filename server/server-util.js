'use strict';

const { EMOTE_COUNT, EMOTE_COOLDOWN_MS, EMOTE_SERVER_SLACK_MS } = require('./server-config');

const MAX_LOGGED_TEXT_CHARS = 200;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const now = () => Date.now();
const log = (...a) => console.log(new Date().toISOString(), ...a);
function broadcast(room, msg, exceptId) {
  const s = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.gone || p.id === exceptId || !p.ws || p.ws.readyState !== 1) continue;
    try { p.ws.send(s); } catch {}
  }
}
function sendRaw(ws, msg) {
  if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(msg)); } catch {} }
}
function quotedForLog(text) {
  const printable = typeof text === 'string' ? text.slice(0, MAX_LOGGED_TEXT_CHARS).replace(/[^\x20-\x7e]/g, '?') : '';
  return JSON.stringify(printable);
}
function acceptEmote(player, index, nowMs) {
  const isValidIndex = Number.isInteger(index) && index >= 0 && index < EMOTE_COUNT;
  if (!isValidIndex || nowMs - (player.lastEmoteAt ?? -Infinity) < EMOTE_COOLDOWN_MS - EMOTE_SERVER_SLACK_MS) return false;
  player.lastEmoteAt = nowMs;
  return true;
}
function roomElapsedFrames(room) {
  return Math.max(0, Math.round((now() - room.startAt) * 60 / 1000));
}
function pongFor(ping, room) {
  const pong = Number.isFinite(ping.c) ? { t: 'pong', c: ping.c } : { t: 'pong' };
  return room ? { ...pong, e: roomElapsedFrames(room) } : pong;
}

module.exports = { clamp, now, log, quotedForLog, broadcast, sendRaw, acceptEmote, roomElapsedFrames, pongFor };
