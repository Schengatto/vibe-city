import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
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

export { boards, framesToMs, GIFT_RULE, XMAS_ROOM_CODE, checkXmasLog, startRun, submitRun, giftPoints, giftTimer, XMAS_RULES, DAY_MS, STARTED_AT, xmasHouseDoors, isXmasHouseDoor, MAX_GIFTS_PER_RUN, SLEIGH_TRAVEL_PX_PER_FRAME, HOUSE_DOORS, DOORS, FAKE_DOOR, checkStart, finishedAt, xmasRun, giftLog, VALID_HOUSES, verdictOf, reasonOf, mutated };
