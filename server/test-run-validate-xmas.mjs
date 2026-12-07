import { createCounter } from './xmas-run-kit.mjs';
import { GIFT_RULE, XMAS_ROOM_CODE, checkStart, giftPoints, giftTimer, framesToMs, STARTED_AT, DOORS, VALID_HOUSES, checkXmasLog, xmasRun, giftLog, verdictOf, reasonOf, mutated } from './xmas-validate-kit.mjs';

const counter = createCounter();
const { ok } = counter;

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
  ok(verdict.ok && verdict.value === 460 && verdict.boards.join() === 'xmas:2026:v2' && verdict.meta.gifts === 3, `valid run ranks on xmas:2026:v2 with 3 gifts (${JSON.stringify(verdict)})`);
  ok(verdict.ms === framesToMs(18000), 'ms comes from the frames');
  ok(checkXmasLog(log, xmasRun()).ok, 'checkXmasLog accepts the valid log');
  ok(verdictOf({ ...log, rules: 5 }).ok, 'rules 5 still accepted: the header pins only v:1');
  const january = xmasRun({ startedAt: Date.UTC(2027, 0, 6, 23, 58) });
  const januaryVerdict = verdictOf(log, { run: january, now: Date.UTC(2027, 0, 7, 0, 4) });
  ok(januaryVerdict.ok && januaryVerdict.boards.join() === 'xmas:2026:v2', 'a run started on 6 Jan and submitted after the close ranks on the previous December board');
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

counter.finish();
