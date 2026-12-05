'use strict';

const { RANK_LEVEL_MAX, SHIRTS } = require('./server-config');
const { loadPureScript } = require('./pure-scripts');

const { CAREER_TITLES } = loadPureScript('missions/career-rewards.js', ['CAREER_TITLES']);
const LOOK_TITLE_NAMES = new Set(CAREER_TITLES.map(title => title.name));
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function normalizedBuild(build) {
  return typeof build === 'string' && build ? build : null;
}
function deviceOf(hello) {
  return hello.dev === 'desktop' ? 'desktop' : 'touch';
}
function clampRank(value) {
  return Number.isInteger(value) ? Math.max(0, Math.min(RANK_LEVEL_MAX, value)) : 0;
}
function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function clampLook(value) {
  const look = { shirt: null, title: null };
  if (!isPlainObject(value)) return look;
  const { shirt, title } = value;
  if (hasOwn(value, 'shirt') && Number.isInteger(shirt) && shirt >= 0 && shirt < SHIRTS) look.shirt = shirt;
  if (hasOwn(value, 'title') && typeof title === 'string' && LOOK_TITLE_NAMES.has(title)) look.title = title;
  return look;
}
function playerEntry(p) {
  return { id: p.id, name: p.name, shirtIdx: p.shirtIdx, rank: p.rank, title: p.title };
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

module.exports = { normalizedBuild, deviceOf, clampRank, clampLook, playerEntry, isBetterHost, normalizedPlayerName };
