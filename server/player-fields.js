'use strict';

const { RANK_LEVEL_MAX } = require('./server-config');

function normalizedBuild(build) {
  return typeof build === 'string' && build ? build : null;
}
function deviceOf(hello) {
  return hello.dev === 'desktop' ? 'desktop' : 'touch';
}
function clampRank(value) {
  return Number.isInteger(value) ? Math.max(0, Math.min(RANK_LEVEL_MAX, value)) : 0;
}
function playerEntry(p) {
  return { id: p.id, name: p.name, shirtIdx: p.shirtIdx, rank: p.rank };
}
function playerNumber(p) {
  return Number(p.id.slice(1));
}
function isBetterHost(candidate, current) {
  const candidateIsDesktop = candidate.dev === 'desktop';
  if (candidateIsDesktop !== (current.dev === 'desktop')) return candidateIsDesktop;
  return playerNumber(candidate) < playerNumber(current);
}
const normalizedPlayerName = hello => String(hello.name || 'Ospite').slice(0, 14);

module.exports = { normalizedBuild, deviceOf, clampRank, playerEntry, isBetterHost, normalizedPlayerName };
