import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadPureScript, PURE_FILES } = require('./pure-scripts.js');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const SCRIPT = 'events/xmas-event.js';
const { XMAS_RULES, xmasEventYear, isXmasOpen, xmasBoardId, xmasBoardYear, giftPoints, giftTimer, xmasMedal } =
  loadPureScript(SCRIPT, ['XMAS_RULES', 'xmasEventYear', 'isXmasOpen', 'xmasBoardId', 'xmasBoardYear', 'giftPoints', 'giftTimer', 'xmasMedal']);

console.log('# staging');
ok(PURE_FILES.includes(SCRIPT), 'xmas-event.js is staged as a pure file');

console.log('# event window');
ok(xmasEventYear(Date.UTC(2026, 11, 23, 23, 59, 59, 999)) === null, 'end of 23 Dec is closed');
ok(xmasEventYear(Date.UTC(2026, 11, 24)) === 2026, '24 Dec opens the event');
ok(xmasEventYear(Date.UTC(2026, 11, 25)) === 2026, 'Christmas day is open');
ok(xmasEventYear(Date.UTC(2027, 0, 6, 23, 59, 59, 999)) === 2026, 'end of 6 Jan still belongs to 2026');
ok(xmasEventYear(Date.UTC(2027, 0, 7)) === null, '7 Jan is closed');
ok(xmasEventYear(Date.UTC(2026, 6, 1)) === null, 'July is closed');
ok(isXmasOpen(Date.UTC(2026, 11, 23, 23, 59, 59, 999)) === false, 'isXmasOpen false before the window');
ok(isXmasOpen(Date.UTC(2026, 11, 24)) === true, 'isXmasOpen true on 24 Dec');
ok(isXmasOpen(Date.UTC(2027, 0, 6, 23, 59, 59, 999)) === true, 'isXmasOpen true on 6 Jan');
ok(isXmasOpen(Date.UTC(2027, 0, 7)) === false, 'isXmasOpen false on 7 Jan');

console.log('# board id');
ok(xmasBoardId(2026) === 'xmas:2026:v2', 'board id is xmas:<year>:v<city generation>');
ok(/^xmas:\d{4}:v\d{1,3}$/.test(xmasBoardId(2026)), 'board id matches the public pattern');

console.log('# board visibility');
ok(xmasBoardYear(Date.UTC(2027, 0, 20)) === 2026, '20 Jan still shows the 2026 board');
ok(xmasBoardYear(Date.UTC(2027, 0, 30, 23, 59, 59, 999)) === 2026, 'end of 30 Jan still shows the board');
ok(xmasBoardYear(Date.UTC(2027, 0, 31)) === null, '31 Jan hides the board');
ok(xmasBoardYear(Date.UTC(2026, 11, 23, 23, 59, 59, 999)) === null, 'end of 23 Dec hides the board');
ok(xmasBoardYear(Date.UTC(2026, 11, 24)) === 2026, '24 Dec shows the board');
ok(xmasBoardYear(Date.UTC(2026, 6, 1)) === null, 'July hides the board');

console.log('# gift points');
ok(giftPoints(0, 500) === 100, 'no time left gives the base points');
ok(giftPoints(500, 500) === 300, 'full timer gives base plus bonus');
ok(giftPoints(250, 500) === 200, 'half timer gives half the bonus');
ok(giftPoints(1, 3) === 167, 'points are rounded');
ok(giftPoints(600, 500) === 300, 'timer above total is clamped');
ok(giftPoints(-5, 500) === 100, 'negative timer is clamped');
ok(giftPoints(5, 0) === 0, 'zero total gives zero points');

console.log('# gift timer');
ok(giftTimer(600) === 250, '600px gives 250 frames');
ok(giftTimer(1800) === 750, '1800px gives 750 frames');

console.log('# medals');
ok(xmasMedal(799) === null, '799 has no medal');
ok(xmasMedal(800) === 'bronze', '800 is bronze');
ok(xmasMedal(1599) === 'bronze', '1599 is bronze');
ok(xmasMedal(1600) === 'silver', '1600 is silver');
ok(xmasMedal(2399) === 'silver', '2399 is silver');
ok(xmasMedal(2400) === 'gold', '2400 is gold');

console.log('# rules');
const run = (fn) => { try { fn(); } catch { return true; } return false; };
ok(Object.isFrozen(XMAS_RULES) && Object.isFrozen(XMAS_RULES.medals), 'rules and medals are frozen');
ok(XMAS_RULES.minutes === 5 && XMAS_RULES.job === 'gifts' && XMAS_RULES.roomCode === 'PXMAS', 'event identity values');
ok(XMAS_RULES.minDoorPx === 600 && XMAS_RULES.maxDoorPx === 1800, 'door distance range');
ok(XMAS_RULES.deliverRadius === 62 && XMAS_RULES.deliverSpeed === 0.8, 'delivery thresholds');
ok(XMAS_RULES.timerPxPerFrame === 2.4 && XMAS_RULES.nextHouseDelayFrames === 45, 'timer and delay values');
ok(XMAS_RULES.basePoints === 100 && XMAS_RULES.bonusPoints === 200 && XMAS_RULES.boardLimit === 50, 'scoring values');
ok(run(() => { 'use strict'; XMAS_RULES.minutes = 9; }) || XMAS_RULES.minutes === 5, 'rules cannot be mutated');

console.log('# source hygiene');
const source = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'js', SCRIPT), 'utf8');
ok(!/\/\/|\/\*/.test(source), 'source has no comments');
ok(source.split('\n').length <= 180, 'source is at most 180 lines');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
