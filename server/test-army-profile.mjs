import { createRequire } from 'node:module';
import { loadCity } from './arena-test-kit.mjs';
import { readSource } from './render-test-kit.mjs';

const require = createRequire(import.meta.url);
const { raceArenaJson } = require('./race-cities.js');
const { loadPureScript } = require('./pure-scripts.js');
const { RACE_MAPS } = loadPureScript('race/race-maps.js', ['RACE_MAPS']);
const { RACE_CATALOGUE, CITY_GEN_VERSION, BOARD_CITY_VERSION, raceId } =
  loadPureScript('race/race-track.js', ['RACE_CATALOGUE', 'CITY_GEN_VERSION', 'BOARD_CITY_VERSION', 'raceId']);
const { XMAS_RULES, xmasBoardId } = loadPureScript('events/xmas-event.js', ['XMAS_RULES', 'xmasBoardId']);
const { challengeFor } = loadPureScript('challenges/challenge-def.js', ['challengeFor']);
const SHIFT_ROOM_CODE = readSource('missions/shift.js').match(/^const SHIFT_ROOM_CODE = '(\w+)';/m)[1];
const ORDINARY_ARENA = JSON.stringify({ v: 1, name: 'Yard', size: 'M', seed: 'ORDINARY', edits: { blocks: [], landmarks: [], roads: [] } });

let failures = 0;
const ok = (condition, message) => { console.log('  ' + (condition ? 'OK ' : 'FAIL ') + message); if (!condition) failures++; };

function cityBase(roomCode, arenaJson) {
  const city = loadCity(roomCode, arenaJson);
  return JSON.parse(city.run('JSON.stringify({ code: CITY_CODE, base: ARMY_BASE, width: ARMY_W, height: ARMY_H, boards: BOARD_CITIES, running: RUNNING_CHALLENGE_CITIES })'));
}

function expectProfile(label, loaded, full) {
  ok(loaded.base.full === full, `${label}: ${loaded.code} is ${full ? 'full' : 'compact'}`);
  ok(loaded.width === loaded.base.width && loaded.height === loaded.base.height, `${label}: ARMY_W and ARMY_H come from the profile`);
}

console.log('1) board cities');
const ordinary = cityBase('PABC12');
const { boards } = ordinary;
const mapCodes = Object.keys(RACE_MAPS);
for (const { code } of RACE_CATALOGUE.filter(entry => !mapCodes.includes(entry.code))) ok(boards.includes(code), `race city ${code} is a board city`);
for (const [roomCode, map] of Object.entries(RACE_MAPS)) ok(boards.includes(map.arena.size + map.arena.seed), `race map ${roomCode} is a board city as ${map.arena.size + map.arena.seed}`);
ok(boards.includes(SHIFT_ROOM_CODE), 'the shift city is a board city');
ok(boards.includes(XMAS_RULES.roomCode), 'the Christmas city is a board city');
const releaseWeek = Array.from({ length: 7 }, (_, day) => Date.UTC(2026, 11, 25 + day, 12));
const challengeCodes = new Set(releaseWeek.flatMap(now => ['daily', 'weekly'].map(period => challengeFor(period, now).roomCode)));
ok(ordinary.running.length === challengeCodes.size && ordinary.running.every(code => challengeCodes.has(code)),
  'the running challenge cities are the daily and weekly ones of 25-31 December 2026');

console.log('2) profile of a loaded city');
expectProfile('ordinary room', ordinary, true);
expectProfile('single player', cityBase('ISLAND'), true);
expectProfile('ordinary arena', cityBase('PABC12', ORDINARY_ARENA), true);
expectProfile('board room', cityBase('PHRBR2'), false);
for (const roomCode of ordinary.running) expectProfile(`running challenge ${roomCode}`, cityBase(roomCode), false);
for (const roomCode of mapCodes) expectProfile(`race map ${roomCode} as arena`, cityBase(roomCode, raceArenaJson(roomCode)), false);

console.log('3) city version and board version');
ok(CITY_GEN_VERSION === 3, 'the city version is 3');
ok(BOARD_CITY_VERSION === 2, 'the board city version is 2');
ok(raceId('PHRBR2', 0) === 'race:PHRBR2:0:v2', 'race board ids keep their text');
ok(xmasBoardId(2026) === 'xmas:2026:v2', 'Christmas board ids keep their text');

console.log(failures ? `\n${failures} FAILURES` : '\nall passed');
process.exit(failures ? 1 : 0);
