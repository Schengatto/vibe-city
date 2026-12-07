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
const { xmasHouseDoors, isXmasHouseDoor } = require('./xmas-city.js');
const { MAX_GIFTS_PER_RUN, SLEIGH_TRAVEL_PX_PER_FRAME } = require('./validators/xmas-gift-checks.js');
const HOUSE_DOORS = [...xmasHouseDoors().values()];
const doorGap = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);

function doorPairNear(distance) {
  for (const first of HOUSE_DOORS) {
    const second = HOUSE_DOORS.find(door => Math.abs(doorGap(first, door) - distance) < 20);
    if (second) return [[first.x, first.y], [second.x, second.y]];
  }
  return null;
}

const DOORS = doorPairNear(900);
const FAKE_DOOR = [1200, 1300];
const { validate, checkStart } = validatorFor('xmas');
const finishedAt = (startedAt, frames = 18000) => startedAt + framesToMs(frames) + 500;
const xmasRun = (extra = {}) => ({ mode: 'xmas', job: null, roomCode: 'PXMAS', mutators: [], startedAt: STARTED_AT, nonce: 'n', ...extra });

function houseEvents(house, frame, door) {
  const { distance = 900, timerTotal = giftTimer(distance), pay = 100, tip = 0, gap = XMAS_RULES.nextHouseDelayFrames } = house;
  const start = ['js', frame, ...door, pay, timerTotal];
  if (house.late) return { events: [start, ['jf', frame + timerTotal, 'late']], next: frame + timerTotal, points: 0 };
  const travel = house.travel ?? timerTotal - house.timerLeft;
  const timerLeft = timerTotal - travel;
  const complete = ['jc', frame + travel, ...door, pay, tip, timerLeft, timerTotal, distance];
  return { events: [start, complete], next: frame + travel + gap, points: giftPoints(timerLeft, timerTotal) };
}

function giftLog(houses, extra = {}) {
  const events = [];
  let frame = 0, score = 0;
  for (const [index, house] of houses.entries()) {
    const built = houseEvents(house, frame, house.door ?? DOORS[index % 2]);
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
  ok(reasonOf(mutated(valid, log => log.events.unshift(['jp', 0, ...DOORS[0]]))) === 'sequence', 'a jp tuple -> sequence');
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

function securityAttackLog(door) {
  const events = [];
  for (let gift = 0, frame = 0; gift < 193; gift++, frame += 93) {
    events.push(['js', frame, ...door, 100, 252], ['jc', frame + 55, ...door, 100, 0, 199, 252, 600]);
  }
  return { v: 1, rules: 4, job: 'gifts', minutes: 5, frames: 18000, score: 193 * giftPoints(199, 252), mutators: [], events };
}

console.log('# gift log checks');
{
  const valid = giftLog(VALID_HOUSES);
  const tightTravel = Math.ceil((1800 - XMAS_RULES.deliverRadius) / SLEIGH_TRAVEL_PX_PER_FRAME);
  const housesOf = (count, house) => Array.from({ length: count }, () => ({ ...house }));
  ok(DOORS && HOUSE_DOORS.every(door => isXmasHouseDoor(door.x, door.y)) && !isXmasHouseDoor(...FAKE_DOOR), `PXMAS has ${HOUSE_DOORS.length} house doors, test pair ${JSON.stringify(DOORS)}`);
  ok(reasonOf(giftLog([{ timerLeft: 100, door: FAKE_DOOR }])) === 'door', 'a js off every PXMAS house door -> door');
  ok(reasonOf(mutated(valid, log => { log.events[3][2] -= 64; })) === 'position', 'jc 64 px from its door -> position');
  ok(verdictOf(mutated(valid, log => { log.events[3][2] -= 62; })).ok, 'jc 62 px from its door passes');
  ok(reasonOf(giftLog([{ timerLeft: 200 }, { distance: 1800, timerLeft: 400 }])) === 'distance', 'claimed 1800 px from a door about 900 px away -> distance');
  ok(verdictOf(giftLog([{ late: true }, { distance: 1800, timerLeft: 400 }])).ok, 'the leg after a timeout is not distance-checked');
  ok(reasonOf(giftLog([{ distance: 1800, travel: tightTravel - 1 }])) === 'travel', `1800 px in ${tightTravel - 1} frames beats the sleigh -> travel`);
  ok(verdictOf(giftLog([{ distance: 1800, travel: tightTravel }])).ok, `1800 px in ${tightTravel} frames passes`);
  ok(reasonOf(giftLog([{ timerLeft: 200, gap: 40 }, { timerLeft: 200 }])) === 'pace', 'js 40 frames after jc -> pace');
  ok(reasonOf(mutated(giftLog([{ late: true }, { timerLeft: 100 }]), log => { log.events[1][1] = 100; })) === 'timeout', "jf 'late' before the timer ran out -> timeout");
  ok(reasonOf(mutated(valid, log => log.events.splice(4, 0, ['jf', log.events[3][1], 'late']))) === 'sequence', 'jf with no open house -> sequence');
  ok(MAX_GIFTS_PER_RUN === 90, 'the plausibility cap is 90 deliveries');
  ok(reasonOf(giftLog(housesOf(91, { timerLeft: 285 }))) === 'too_many', '91 deliveries -> too_many');
  ok(verdictOf(giftLog(housesOf(90, { timerLeft: 285 }))).meta?.gifts === 90, '90 deliveries pass');
  const honestRun = verdictOf(giftLog(housesOf(45, { timerLeft: 285 })));
  ok(honestRun.ok && honestRun.meta.gifts === 45 && honestRun.value === 45 * giftPoints(285, 375), `an honest 45-delivery run validates (${honestRun.value} points)`);
  ok(reasonOf(securityAttackLog(FAKE_DOOR)) === 'door', 'security attack log on a made-up door -> door');
  ok(reasonOf(securityAttackLog(DOORS[0])) === 'pace', 'security attack log on a real door -> pace');
  ok(reasonOf(giftLog(housesOf(MAX_GIFTS_PER_RUN + 1, { distance: 600, travel: 55 }))) === 'too_many', 'fastest forged chain between real doors -> too_many');
  const cappedForgery = verdictOf(giftLog(housesOf(MAX_GIFTS_PER_RUN, { distance: 600, travel: 55 })));
  ok(cappedForgery.ok && cappedForgery.value <= MAX_GIFTS_PER_RUN * 300, `the best forgery left is capped at ${MAX_GIFTS_PER_RUN} gifts (${cappedForgery.value} points)`);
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
