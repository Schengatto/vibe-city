'use strict';

const DEFAULT_CODE = 'PARENA';
const DEFAULT_MAX_PLAYERS = 6;
const DEFAULT_MINUTES = 10;
const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;

const clampNumber = (value, min, max) => Math.min(max, Math.max(min, value));

function publicArenaConfig(env) {
  const code = String(env.PUBLIC_ARENA_CODE || DEFAULT_CODE).toUpperCase();
  return {
    enabled: env.PUBLIC_ARENA !== 'off' && ROOM_CODE_PATTERN.test(code),
    code,
    max: clampNumber(parseInt(env.PUBLIC_ARENA_MAX, 10) || DEFAULT_MAX_PLAYERS, 2, 8),
    minutes: clampNumber(Number(env.PUBLIC_ARENA_MINUTES) || DEFAULT_MINUTES, 0.01, 30),
    forceServerSim: env.PUBLIC_ARENA_SIM === 'server',
  };
}

function idleArenaSettings(config, retiredTokens = new Set()) {
  return {
    pass: '', title: 'Public arena', public: true, max: config.max, minutes: config.minutes,
    police: true, dayNight: true, alwaysOn: true, idle: true, retiredTokens,
  };
}

function arenaListing(room, players, leftSec, hostRttMs) {
  return { code: room.code, title: room.title, players, max: room.max, leftSec, hostRttMs, alwaysOn: true };
}

function pinAlwaysOnFirst(list) {
  return [...list.filter(entry => entry.alwaysOn), ...list.filter(entry => !entry.alwaysOn)];
}

module.exports = { publicArenaConfig, idleArenaSettings, arenaListing, pinAlwaysOnFirst };
