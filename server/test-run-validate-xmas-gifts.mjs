import { createCounter } from './xmas-run-kit.mjs';
import { boards, giftPoints, giftTimer, XMAS_RULES, DAY_MS, STARTED_AT, isXmasHouseDoor, MAX_GIFTS_PER_RUN, SLEIGH_TRAVEL_PX_PER_FRAME, HOUSE_DOORS, DOORS, FAKE_DOOR, checkStart, finishedAt, giftLog, VALID_HOUSES, verdictOf, reasonOf, mutated, startRun, submitRun } from './xmas-validate-kit.mjs';

const counter = createCounter();
const { ok } = counter;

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
ok(checkStart({ roomCode: 'PXMAS', mutators: [] }, Date.UTC(2026, 11, 26)).ok === true, 'PXMAS on 26 Dec -> ok');
ok(checkStart({ roomCode: 'PXMAS', mutators: [] }, Date.UTC(2026, 11, 23, 23, 59, 59, 999)).error === 'event_closed', 'PXMAS on 23 Dec -> event_closed');
ok(checkStart({ roomCode: 'PXMAS', mutators: [] }, Date.UTC(2027, 0, 7)).error === 'event_closed', 'PXMAS on 7 Jan -> event_closed');
ok(checkStart({ roomCode: 'PSHIFT', mutators: [] }, Date.UTC(2026, 11, 26)).error === 'bad_request', 'PSHIFT -> bad_request');
ok(checkStart({ roomCode: 'PXMAS', mutators: ['night'] }, Date.UTC(2026, 11, 26)).error === 'mutators_not_allowed', 'mutators -> mutators_not_allowed');
ok(checkStart({ roomCode: 'PXMAS', job: 'gifts', mutators: [] }, Date.UTC(2026, 11, 26)).error === 'bad_request', 'a job field -> bad_request');

console.log('# routes and board');
{
  const start = (body, now) => startRun(null, null, { body, now });
  ok(start({ mode: 'xmas', roomCode: 'PXMAS' }, Date.UTC(2027, 0, 7)).error === 'event_closed', 'closed window start -> event_closed');
  ok(start({ mode: 'xmas', roomCode: 'PXMAS', job: 'gifts' }, STARTED_AT).error === 'bad_request', "start with job 'gifts' -> bad_request");
  const started = start({ mode: 'xmas', roomCode: 'pxmas', mutators: [] }, STARTED_AT);
  ok(started.ok && typeof started.token === 'string', 'open window start issues a token');
  const log = giftLog(VALID_HOUSES);
  const submitted = submitRun(null, null, { body: { token: started.token, name: 'Ada', log }, now: finishedAt(STARTED_AT), ip: '127.0.0.1' });
  ok(submitted.ok && submitted.boards[0].id === 'xmas:2026:v2' && submitted.boards[0].rank === 1, `submit ranks on xmas:2026:v2 (${JSON.stringify(submitted)})`);
  const board = boards.top('xmas:2026:v2', 50);
  ok(board.ok && board.order === 'desc' && board.entries[0].value === 460 && board.entries[0].meta.gifts === 3, 'top(xmas:2026:v2) lists the run, desc, with gifts meta');
  ok(!boards.top('xmas:26').ok && !boards.top('xmas:2026:all').ok, 'xmas:26 and xmas:2026:all are rejected');
  boards.submit('race:PRACE1:3', { name: 'Bea', value: 1000, at: STARTED_AT });
  const sweepAt = Date.UTC(2027, 0, 7);
  boards.sweep(sweepAt + 399 * DAY_MS);
  ok(boards.listBoards('xmas:').join() === 'xmas:2026:v2', 'sweep 399 days after the close keeps xmas:2026:v2');
  boards.sweep(sweepAt + 401 * DAY_MS);
  ok(boards.listBoards('xmas:').length === 0, 'sweep 401 days after the close deletes xmas:2026:v2');
  ok(boards.listBoards('race:').join() === 'race:PRACE1:3', 'race boards are unaffected by the year period');
}

counter.finish();
