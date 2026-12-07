import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

process.env.BOARDS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-xmas-validator-')), 'boards.json');

const boards = require('./boards.js');
const { validatorFor, framesToMs } = require('./run-validate.js');
require('./validators');
const { checkXmasLog, GIFT_RULE, XMAS_ROOM_CODE } = require('./validators/xmas.js');
const { startRun, submitRun } = require('./run-routes.js');
const { loadPureScript } = require('./pure-scripts.js');
const { giftPoints, giftTimer, XMAS_RULES } = loadPureScript('events/xmas-event.js', ['giftPoints', 'giftTimer', 'XMAS_RULES']);

const DAY_MS = 24 * 60 * 60_000;
const STARTED_AT = Date.UTC(2026, 11, 10);
const DOOR = [1200, 1300];
const { validate, checkStart } = validatorFor('xmas');
const finishedAt = (startedAt, frames = 18000) => startedAt + framesToMs(frames) + 500;
const xmasRun = (extra = {}) => ({ mode: 'xmas', job: null, roomCode: 'PXMAS', mutators: [], startedAt: STARTED_AT, nonce: 'n', ...extra });

function houseEvents(house, frame) {
  const { distance = 900, timerTotal = giftTimer(distance), pay = 100, tip = 0, gap = XMAS_RULES.nextHouseDelayFrames } = house;
  const start = ['js', frame, ...DOOR, pay, timerTotal];
  if (house.late) return { events: [start, ['jf', frame + timerTotal, 'late']], next: frame + timerTotal, points: 0 };
  const travel = house.travel ?? timerTotal - house.timerLeft;
  const timerLeft = timerTotal - travel;
  const complete = ['jc', frame + travel, ...DOOR, pay, tip, timerLeft, timerTotal, distance];
  return { events: [start, complete], next: frame + travel + gap, points: giftPoints(timerLeft, timerTotal) };
}

function giftLog(houses, extra = {}) {
  const events = [];
  let frame = 0, score = 0;
  for (const house of houses) {
    const built = houseEvents(house, frame);
    events.push(...built.events);
    score += built.points;
    frame = built.next;
  }
  return { v: 1, rules: 4, job: 'gifts', minutes: 5, frames: 18000, score, mutators: [], events, ...extra };
}

const VALID_HOUSES = [{ late: true }, { timerLeft: 200 }, { timerLeft: 100 }, { timerLeft: 0 }];
const verdictOf = (log, { run = xmasRun(), now = finishedAt(run.startedAt) } = {}) => validate({ run, log, now });
const reasonOf = (log, options) => verdictOf(log, options).reason;
const mutated = (log, change) => { const copy = structuredClone(log); change(copy); return copy; };

console.log('# rule object and registry');
ok(GIFT_RULE.minDistance === 600 && GIFT_RULE.maxDistance === 1800 && GIFT_RULE.pay(1234) === 100 && GIFT_RULE.payTolerance === 0, 'gift rule pins distance window, pay and zero pay tolerance');
ok(GIFT_RULE.timer(900) === 375 && GIFT_RULE.tip(100, 10, 375) === 0 && GIFT_RULE.pickup === false, 'gift rule timer is giftTimer, no tip, no pickup');
ok(XMAS_ROOM_CODE === 'PXMAS' && typeof checkStart === 'function', 'xmas validator registered with PXMAS and a checkStart');

console.log('# valid run');
{
  const log = giftLog(VALID_HOUSES);
  ok(giftPoints(200, 375) + giftPoints(100, 375) + giftPoints(0, 375) === 460 && log.score === 460, 'three deliveries at 900 px score 207+153+100 = 460');
  ok(log.events[0][0] === 'js' && log.events[0][1] === 0, 'first house starts at relative frame 0');
  ok(log.events[1][0] === 'jf' && log.events[2][0] === 'js' && log.events[1][1] === log.events[2][1], "jf 'late' and the next js share a frame");
  const verdict = verdictOf(log);
  ok(verdict.ok && verdict.value === 460 && verdict.boards.join() === 'xmas:2026' && verdict.meta.gifts === 3, `valid run ranks on xmas:2026 with 3 gifts (${JSON.stringify(verdict)})`);
  ok(verdict.ms === framesToMs(18000), 'ms comes from the frames');
  ok(checkXmasLog(log, xmasRun()).ok, 'checkXmasLog accepts the valid log');
  ok(verdictOf({ ...log, rules: 5 }).ok, 'rules 5 still accepted: the header pins only v:1');
  const january = xmasRun({ startedAt: Date.UTC(2027, 0, 6, 23, 58) });
  const januaryVerdict = verdictOf(log, { run: january, now: Date.UTC(2027, 0, 7, 0, 4) });
  ok(januaryVerdict.ok && januaryVerdict.boards.join() === 'xmas:2026', 'a run started on 6 Jan and submitted after the close ranks on the previous December board');
}

console.log('# rejects');
{
  const valid = giftLog(VALID_HOUSES);
  ok(reasonOf({ ...valid, score: 461 }) === 'score', 'score off by one -> score');
  ok(reasonOf(giftLog([{ distance: 599, timerLeft: 100 }])) === 'distance', 'distance 599 -> distance');
  ok(reasonOf(giftLog([{ distance: 1801, timerLeft: 100 }])) === 'distance', 'distance 1801 -> distance');
  ok(reasonOf(giftLog([{ timerTotal: giftTimer(900) + 3, timerLeft: 100 }])) === 'formula', 'timerTotal giftTimer+3 -> formula');
  ok(reasonOf(giftLog([{ pay: 101, timerLeft: 100 }])) === 'formula', 'pay 101 -> formula');
  ok(reasonOf(giftLog([{ tip: 1, timerLeft: 100 }])) === 'formula', 'tip 1 -> formula');
  ok(reasonOf(mutated(giftLog([{ timerLeft: 100 }]), log => log.events.shift())) === 'sequence', 'jc without js -> sequence');
  ok(reasonOf(mutated(valid, log => log.events.unshift(['jp', 0, ...DOOR]))) === 'sequence', 'a jp tuple -> sequence');
  ok(reasonOf(giftLog([{ timerLeft: 200, gap: 37 }, { timerLeft: 200 }])) === 'pacing', 'js 37 frames after jc -> pacing');
  ok(reasonOf({ ...valid, job: 'pizza' }) === 'shape', "job 'pizza' -> shape");
  ok(reasonOf({ ...valid, minutes: 6 }) === 'shape', 'minutes 6 -> shape');
  ok(reasonOf({ ...valid, frames: 18003 }) === 'shape', 'frames 18003 -> shape');
  ok(reasonOf({ ...valid, mutators: ['night'] }) === 'shape', 'mutators [night] -> shape');
  ok(reasonOf({ ...valid, rules: '4' }) === 'shape' && reasonOf({ ...valid, v: 2 }) === 'shape' && reasonOf(null) === 'shape', 'non-integer rules, v 2 and a null log -> shape');
  const padded = mutated(valid, log => { while (log.events.length < 601) log.events.push(['vd', 1290, 5]); });
  ok(reasonOf(padded) === 'events', '601 events -> events');
  ok(reasonOf(giftLog([{ late: true }])) === 'empty', 'zero deliveries -> empty');
  ok(reasonOf(giftLog([{ travel: 10 }])) === 'travel', 'completion 10 frames after a 900 px start -> travel');
  ok(reasonOf(valid, { now: STARTED_AT + 60_000 }) === 'elapsed', 'wall clock far below 300 s -> elapsed');
  ok(reasonOf(valid, { run: xmasRun({ roomCode: 'PSHIFT' }) }) === 'shape', 'a token for another room -> shape');
  ok(reasonOf(valid, { run: xmasRun({ startedAt: Date.UTC(2027, 0, 7) }) }) === 'event_closed', 'a run started outside the window -> event_closed');
}

console.log('# checkStart');
ok(checkStart({ roomCode: 'PXMAS', mutators: [] }, Date.UTC(2026, 11, 7)).ok === true, 'PXMAS in December -> ok');
ok(checkStart({ roomCode: 'PXMAS', mutators: [] }, Date.UTC(2027, 0, 7)).error === 'event_closed', 'PXMAS on 7 Jan -> event_closed');
ok(checkStart({ roomCode: 'PSHIFT', mutators: [] }, Date.UTC(2026, 11, 7)).error === 'bad_request', 'PSHIFT -> bad_request');
ok(checkStart({ roomCode: 'PXMAS', mutators: ['night'] }, Date.UTC(2026, 11, 7)).error === 'mutators_not_allowed', 'mutators -> mutators_not_allowed');
ok(checkStart({ roomCode: 'PXMAS', job: 'gifts', mutators: [] }, Date.UTC(2026, 11, 7)).error === 'bad_request', 'a job field -> bad_request');

console.log('# routes and board');
{
  const start = (body, now) => startRun(null, null, { body, now });
  ok(start({ mode: 'xmas', roomCode: 'PXMAS' }, Date.UTC(2027, 0, 7)).error === 'event_closed', 'closed window start -> event_closed');
  ok(start({ mode: 'xmas', roomCode: 'PXMAS', job: 'gifts' }, STARTED_AT).error === 'bad_request', "start with job 'gifts' -> bad_request");
  const started = start({ mode: 'xmas', roomCode: 'pxmas', mutators: [] }, STARTED_AT);
  ok(started.ok && typeof started.token === 'string', 'open window start issues a token');
  const log = giftLog(VALID_HOUSES);
  const submitted = submitRun(null, null, { body: { token: started.token, name: 'Ada', log }, now: finishedAt(STARTED_AT), ip: '127.0.0.1' });
  ok(submitted.ok && submitted.boards[0].id === 'xmas:2026' && submitted.boards[0].rank === 1, `submit ranks on xmas:2026 (${JSON.stringify(submitted)})`);
  const board = boards.top('xmas:2026', 50);
  ok(board.ok && board.order === 'desc' && board.entries[0].value === 460 && board.entries[0].meta.gifts === 3, 'top(xmas:2026) lists the run, desc, with gifts meta');
  ok(!boards.top('xmas:26').ok && !boards.top('xmas:2026:all').ok, 'xmas:26 and xmas:2026:all are rejected');
  boards.submit('race:PRACE1:3', { name: 'Bea', value: 1000, at: STARTED_AT });
  const sweepAt = Date.UTC(2027, 0, 7);
  boards.sweep(sweepAt + 399 * DAY_MS);
  ok(boards.listBoards('xmas:').join() === 'xmas:2026', 'sweep 399 days after the close keeps xmas:2026');
  boards.sweep(sweepAt + 401 * DAY_MS);
  ok(boards.listBoards('xmas:').length === 0, 'sweep 401 days after the close deletes xmas:2026');
  ok(boards.listBoards('race:').join() === 'race:PRACE1:3', 'race boards are unaffected by the year period');
}

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
