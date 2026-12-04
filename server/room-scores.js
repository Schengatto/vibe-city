'use strict';

const leaderboard = require('./leaderboard');
const { now, log } = require('./server-util');

function playedMs(p) {
  return (p.playedMs || 0) + (p.activeSince ? now() - p.activeSince : 0);
}
function currentScores(room) {
  return room.sim ? room.sim.scores() : room.hostState?.scores || room.finalScores;
}
function scoreOf(room, id) {
  const list = currentScores(room);
  return (list && list.find(s => s.id === id)) || null;
}
function recordPlayer(room, p) {
  if (p.recorded) return;
  p.recorded = true;
  const ms = playedMs(p);
  p.playedMs = ms; p.activeSince = 0;
  const s = scoreOf(room, p.id);
  if (!s) return;
  const e = leaderboard.record({ name: p.name, ms, score: s.s, kills: s.k, deaths: s.d });
  if (e) log('classifica', room.code, p.name, `+${s.s}pt in ${Math.round(ms / 1000)}s`);
}
function recordAll(room) {
  room.finalScores = currentScores(room);
  for (const p of room.players.values()) recordPlayer(room, p);
}

module.exports = { playedMs, recordPlayer, recordAll };
