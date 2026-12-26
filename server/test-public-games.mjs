import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { readUiSource, readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const helpers = vm.runInNewContext(
  readSource('ui/public-games.js') +
  '\n({ publicGameSizeKey, formatTimeLeft, isTimeLeftLow, visiblePublicRooms, isPublicRoomFull, publicRoomsUrl, serverHttpBase,' +
  ' recentFetchDurations, ownRttEstimateMs, publicRoomHostRttMs, estimatedHostPingMs, pingBandClass, formatPingEstimate,' +
  ' PUBLIC_ROOM_RTT_SAMPLES, PING_MID_MS, PING_BAD_MS, PICK_MIN_LEFT_SEC, pickRecommendedGame, publicSeatsText, publicEndsText });',
  { t: (key, params) => '<' + key + (params ? ' ' + JSON.stringify(params) : '') + '>' }
);

console.log('1) size key from the room code');
ok(helpers.publicGameSizeKey('GK3P9A') === 'common.sizeShortL', 'G -> large');
ok(helpers.publicGameSizeKey('MAB123') === 'common.sizeShortM', 'M -> medium');
ok(helpers.publicGameSizeKey('X12345') === 'common.sizeShortS', 'other -> small');
ok(helpers.publicGameSizeKey('') === 'common.sizeShortS', 'empty -> small');

console.log('2) time left formatting');
ok(helpers.formatTimeLeft(761) === '12:41', '761 -> 12:41');
ok(helpers.formatTimeLeft(65) === '01:05', '65 -> 01:05');
ok(helpers.formatTimeLeft(0) === '00:00', '0 -> 00:00');
ok(helpers.formatTimeLeft(null) === '∞', 'null -> infinity');
ok(helpers.isTimeLeftLow(119), '119 is low');
ok(!helpers.isTimeLeftLow(120), '120 is not low');
ok(!helpers.isTimeLeftLow(null), 'null is not low');

console.log('3) visible rooms');
const input = [{ code: 'A', leftSec: 100 }, { code: 'B', leftSec: 64 }, { code: 'C', leftSec: null }];
const snapshot = JSON.stringify(input);
const visible = helpers.visiblePublicRooms(input, 5);
ok(JSON.stringify(visible) === JSON.stringify([{ code: 'A', leftSec: 95 }, { code: 'C', leftSec: null }]), 'reduces leftSec, drops rows under 60s, keeps null');
ok(JSON.stringify(input) === snapshot, 'input not mutated');
ok(visible[0] !== input[0], 'returns copies');
ok(helpers.visiblePublicRooms([{ leftSec: 65 }], 5).length === 1, 'exactly 60s stays');
ok(helpers.visiblePublicRooms([], 5).length === 0, 'empty list');
const arena = { code: 'PARENA', leftSec: null, alwaysOn: true };
ok(JSON.stringify(helpers.visiblePublicRooms([arena, { code: 'A', leftSec: 100 }], 0).map(room => room.code)) === '["A"]', 'the always-on public arena is left out of the list');
ok(helpers.visiblePublicRooms([arena], 0).length === 0, 'only the arena on the server: the list is empty');
ok(helpers.visiblePublicRooms([{ code: 'B', leftSec: null, alwaysOn: 'yes' }], 0).length === 1, 'only a strict alwaysOn:true is left out');
ok(helpers.pickRecommendedGame(helpers.visiblePublicRooms([{ ...arena, players: 0, max: 6 }], 0), () => 10) === null, 'the arena is never the recommended game');

console.log('3b) seats and end time');
ok(helpers.publicSeatsText({ players: 5, max: 8 }) === '<pub.seatsFree {"free":3,"max":8}>', '3 of 8 seats free');
ok(helpers.publicSeatsText({ players: 3, max: 4 }) === '<pub.seatFree {"free":1,"max":4}>', 'one free seat uses the singular key');
ok(helpers.publicSeatsText({ players: 4, max: 4 }) === '<pub.full>' && helpers.publicSeatsText({ players: 5, max: 4 }) === '<pub.full>', 'no free seat says Full');
ok(helpers.publicEndsText(754) === '<pub.endsIn {"time":"12:34"}>', 'ends in 12:34');
ok(helpers.publicEndsText(null) === '<pub.noLimit>', 'untimed room says no time limit');

console.log('4) full rooms');
ok(helpers.isPublicRoomFull({ players: 4, max: 4 }), '4/4 full');
ok(!helpers.isPublicRoomFull({ players: 3, max: 4 }), '3/4 not full');

console.log('5) rooms url');
ok(helpers.publicRoomsUrl('wss://vibecity.example/') === 'https://vibecity.example/rooms', 'wss with trailing slash');
ok(helpers.publicRoomsUrl('ws://localhost:8787') === 'http://localhost:8787/rooms', 'ws with port');

const uiSource = readUiSource();
const indexHtml = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');
const functionSource = name => {
  const start = uiSource.indexOf(`function ${name}(`);
  const end = uiSource.indexOf('\n}\n', start);
  return start === -1 || end === -1 ? '' : uiSource.slice(start, end);
};

console.log('6) public games screen guards');
const rowBuilderSource = functionSource('buildPublicGameRow');
ok(rowBuilderSource.includes('.textContent = room.title'), 'row builder writes the game name with textContent');
ok(rowBuilderSource.length > 0 && !/innerHTML|insertAdjacentHTML/.test(rowBuilderSource), 'row builder never uses innerHTML');
ok(rowBuilderSource.includes('playersCell.textContent = publicSeatsText(room)') && functionSource('fillPublicGamePick').includes("$('#pubPickPlayers').textContent = publicSeatsText(room)"), 'rows and the pick spell out the free seats');
ok(functionSource('setPublicGameTime').includes('cell.textContent = publicEndsText(leftSec)'), 'rows and the pick spell out when the game ends');
for (const key of ['pub.seatsFree', 'pub.seatFree', 'pub.endsIn', 'pub.noLimit']) ok(readSource('core/i18n.js').split(`'${key}':`).length === 3, `${key} exists in both languages`);
ok(!/innerHTML|insertAdjacentHTML/.test(functionSource('renderPublicGames')), 'table render never uses innerHTML');
ok(/const PANELS = \[[^\]]*'publicPanel'/.test(uiSource), "PANELS contains 'publicPanel'");
ok(indexHtml.indexOf('id="mpPublicBtn"') !== -1 && indexHtml.indexOf('id="mpPublicBtn"') < indexHtml.indexOf('id="mpHostBtn"'), '#mpPublicBtn comes before #mpHostBtn');
ok(/if \(id === 'publicPanel' \|\| id === 'mpPanel'\) startPublicGamesPolling\(\); else stopPublicGamesPolling\(\);/.test(functionSource('showPanel')), 'showPanel polls only for publicPanel and mpPanel and stops it for any other panel');
ok(/if \(started\) return;\n\s*stopPublicGamesPolling\(\);/.test(functionSource('startMatch')), 'startMatch stops the polling');
ok(/epoch !== publicGamesEpoch\) return;\n\s*publicGamesList =/.test(functionSource('fetchPublicGames')), 'a fetch resolving after leaving does not render');
ok(/rooms\.length === 1 \? 'pub\.countOne' : 'pub\.count'/.test(functionSource('renderPublicGames')), 'the count line uses the singular key for exactly one game');
ok(/signal: typeof AbortSignal\.timeout === 'function' \? AbortSignal\.timeout\(PUBLIC_GAMES_POLL_MS\) : undefined/.test(functionSource('fetchPublicGames')), 'the rooms fetch times out where supported so polling and Refresh never stay blocked');
ok(/if \(!playerName\) \{[^}]*joinName[^}]*focus\(\);\s*return;/.test(functionSource('joinPublicGame')), 'same-city join without a name asks for it instead of joining');
ok(/Number\.isInteger\(room\.leftSec\)/.test(functionSource('isRenderablePublicRoom')), 'only integer leftSec reaches formatTimeLeft');
ok(/_joinIntent\.auto && ROOM_FROM_URL === _joinIntent\.code && playerName/.test(uiSource), 'auto-join boot branch is guarded by code and player name');
ok(/arenaRoomRejoin\(code, '', publicGameArenaId\(code\)\)/.test(functionSource('joinPublicGame')), 'joining another city reloads into it, arena included, through the shared helper');
ok(/store\.set\('joinIntent', \{ code, pass: '', auto: true \}\)/.test(readSource('arena/public-arena.js')), 'the shared helper stores an auto joinIntent');
const pingCellSource = functionSource('setPublicGamePing');
ok(pingCellSource.length > 0 && !/innerHTML|insertAdjacentHTML/.test(pingCellSource), 'ping cell never uses innerHTML');
ok(rowBuilderSource.includes('setPublicGamePing('), 'row builder fills the ping cell');
ok(/if \(code !== ROOM_CODE \|\| activeRaceMap\(\)\) \{\n\s*arenaRoomRejoin\(/.test(functionSource('joinPublicGame').replace(/\r/g, '')), 'joining the page code from the list reloads when the page holds a race map');
ok(functionSource('renderPublicGames').includes('cells[4]'), 'ping cell refreshes when the row key is unchanged');
ok(/recentFetchDurations\(/.test(functionSource('fetchPublicGames')) && functionSource('fetchPublicGames').includes('performance.now()'), 'rooms fetch is timed');
ok(indexHtml.includes('data-i18n="pub.ping"'), 'table head has the ping column');
const hostVisibilitySegment = indexHtml.slice(indexHtml.indexOf('data-input="hostVisibility"'), indexHtml.indexOf('</div>', indexHtml.indexOf('data-input="hostVisibility"')));
const hostVisibilityButton = value => (hostVisibilitySegment.match(/<button[\s\S]*?<\/button>/g) || []).find(button => button.includes('data-value="' + value + '"')) || '';
ok(indexHtml.includes('<input type="hidden" id="hostVisibility" value="public">') && hostVisibilityButton('public').includes('aria-pressed="true"') && hostVisibilityButton('private').includes('aria-pressed="false"') && !indexHtml.includes('<select id="hostVisibility">'), 'host form defaults to Public visibility');
ok(/syncHostPassField\(\);\s*showPanel\('hostPanel'\)/.test(uiSource), 'opening the host form syncs the password field before showing it');

console.log('7) ping estimate');
ok(helpers.PUBLIC_ROOM_RTT_SAMPLES === 3 && helpers.PING_MID_MS === 80 && helpers.PING_BAD_MS === 160, 'ping constants');
const durationsInput = [10, 20, 30];
ok(JSON.stringify(helpers.recentFetchDurations(durationsInput, 40)) === '[20,30,40]', 'keeps the last 3 fetch durations');
ok(JSON.stringify(durationsInput) === '[10,20,30]', 'durations input not mutated');
ok(JSON.stringify(helpers.recentFetchDurations([], NaN)) === '[]', 'NaN sample is not added');
ok(JSON.stringify(helpers.recentFetchDurations([5], -1)) === '[5]', 'negative sample is not added');
ok(helpers.ownRttEstimateMs([90, 40, 70]) === 40, 'own RTT is the fastest fetch');
ok(helpers.ownRttEstimateMs([]) === null, 'no fetch -> no own RTT');
ok(helpers.publicRoomHostRttMs({ hostRttMs: 25 }) === 25 && helpers.publicRoomHostRttMs({ hostRttMs: 0 }) === 0, 'valid hostRttMs is kept');
ok([{}, { hostRttMs: '25' }, { hostRttMs: -1 }, { hostRttMs: NaN }].every(room => helpers.publicRoomHostRttMs(room) === null), 'malformed hostRttMs -> null');
ok(helpers.estimatedHostPingMs(40, 45.6) === 86, 'estimate is the rounded sum');
ok(helpers.estimatedHostPingMs(null, 10) === null && helpers.estimatedHostPingMs(40, null) === null, 'missing leg -> null');
ok(helpers.estimatedHostPingMs(40, 0) === 40, 'server-sim room = own RTT');
ok(helpers.pingBandClass(79) === '' && helpers.pingBandClass(80) === 'mid' && helpers.pingBandClass(159) === 'mid', 'green below 80, yellow below 160');
ok(helpers.pingBandClass(160) === 'bad' && helpers.pingBandClass(null) === 'off', 'red from 160, off when unknown');
ok(helpers.formatPingEstimate(85) === '~85 ms' && helpers.formatPingEstimate(null) === '<pub.pingUnknown>', 'ping label, unknown through its key');

console.log('8) recommended room');
const pingByCode = pings => room => pings[room.code] === undefined ? null : pings[room.code];
const openRoom = (code, extra) => ({ code, players: 1, max: 4, leftSec: 600, ...extra });
ok(helpers.PICK_MIN_LEFT_SEC === 120, 'pick needs more than 2 minutes left');
ok(helpers.pickRecommendedGame([openRoom('A'), openRoom('B')], pingByCode({ A: 90, B: 40 })).code === 'B', 'lowest known ping wins');
ok(helpers.pickRecommendedGame([openRoom('A', { players: 4 }), openRoom('B')], pingByCode({ A: 10, B: 90 })).code === 'B', 'a full room is skipped even with the best ping');
ok(helpers.pickRecommendedGame([openRoom('A', { leftSec: 100 }), openRoom('B')], pingByCode({ A: 10, B: 90 })).code === 'B', 'a room under 2 minutes is skipped');
ok(helpers.pickRecommendedGame([openRoom('A', { leftSec: 120 }), openRoom('B')], pingByCode({ A: 10, B: 90 })).code === 'B', 'exactly 2 minutes is not enough');
ok(helpers.pickRecommendedGame([openRoom('A', { leftSec: null })], pingByCode({ A: 10 })).code === 'A', 'a room without a time limit qualifies');
ok(helpers.pickRecommendedGame([openRoom('A'), openRoom('B')], pingByCode({})).code === 'A', 'all pings unknown -> first open room');
ok(helpers.pickRecommendedGame([openRoom('A'), openRoom('B')], pingByCode({ B: 200 })).code === 'B', 'unknown ping ranks after every known one');
ok(helpers.pickRecommendedGame([openRoom('A'), openRoom('B')], pingByCode({ A: 50, B: 50 })).code === 'A', 'ties keep list order');
ok(helpers.pickRecommendedGame([openRoom('A', { players: 4 }), openRoom('B', { players: 6, max: 6 })], pingByCode({ A: 10 })) === null, 'only full rooms -> no pick');
ok(helpers.pickRecommendedGame([], pingByCode({})) === null, 'no rooms -> no pick');

console.log('9) public games screen layout');
const publicMarkup = indexHtml.slice(indexHtml.indexOf('<div id="publicPanel"'), indexHtml.indexOf('<div id="hostPanel"'));
ok(['pubPick', 'pubPickJoin', 'pubLoading', 'pubRetry', 'pubTable', 'pubEmpty', 'pubCreate', 'pubCount', 'pubRefresh'].every(id => publicMarkup.includes('id="' + id + '"')), 'the public screen has the pick, loading, retry, table and empty parts');
ok(/<header class="scr-head">\s*<button id="publicBack" class="back-arrow"/.test(publicMarkup), 'back is the header arrow');
ok((publicMarkup.match(/class="skel-row"/g) || []).length === 3, 'loading shows 3 skeleton rows');
ok(/id="pubPickJoin" class="btn-gold"/.test(publicMarkup), 'the pick joins with the gold button');
const renderSource = functionSource('renderPublicGames');
ok(renderSource.includes('pickRecommendedGame(rooms, publicGamePingMs)') && renderSource.includes('rooms.filter(room => room !== pickedRoom)'), 'render picks a room and keeps it out of the other rows');
ok(functionSource('publicGamePingMs').includes('estimatedHostPingMs(ownRttEstimateMs(publicGamesFetchDurations), publicRoomHostRttMs(room))') && functionSource('setPublicGamePing').includes('publicGamePingMs(room)'), 'pick and ping cell share one ping estimate');
ok(functionSource('fillPublicGamePick').includes('joinPublicGame(room.code)'), 'the pick button joins its room');
ok(!/innerHTML|insertAdjacentHTML/.test(functionSource('fillPublicGamePick')), 'the pick is filled without HTML');
const styleSource = indexHtml.slice(indexHtml.indexOf('<style>'), indexHtml.indexOf('</style>'));
const legacyPingSelectors = ['.ping', '.ping i', '.ping.mid i', '.ping.bad i', '.ping.off i'];
const pingSelectors = (styleSource.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+(?=\{)/g) || [])
  .map(prelude => prelude.trim()).filter(prelude => !prelude.startsWith('@'))
  .flatMap(prelude => prelude.split(',')).map(selector => selector.trim()).filter(selector => /\.ping\b/.test(selector));
ok(pingSelectors.length > 0 && pingSelectors.every(selector => legacyPingSelectors.includes(selector) || selector.startsWith('#publicPanel ') || selector.startsWith('#mpBadge ')), 'no new rule targets bare .ping outside #publicPanel and #mpBadge');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
