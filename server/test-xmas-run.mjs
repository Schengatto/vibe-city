import { readSource } from './render-test-kit.mjs';
import { createCounter, createXmasRunHarness, DOOR_A } from './xmas-run-kit.mjs';

const counter = createCounter();
const { ok } = counter;
const source = name => readSource(name);
const { sandbox, run, events, randomSequence, house, placePlayerAt, names } = createXmasRunHarness();

console.log('1) houseDoor');
const block = { x0: 10, y0: 10, x1: 12, y1: 11 };
const door = face => run(`houseDoor(${JSON.stringify({ ...block, face })})`);
ok(door(0).x === 11.5 * 32 && door(0).y === 12.5 * 32, 'face 0 door is south of the house');
ok(door(1).x === 13.5 * 32 && door(1).y === 11 * 32, 'face 1 door is east of the house');
ok(door(2).x === 9.5 * 32, 'face 2 door is west of the house');
ok(door(3).y === 9.5 * 32 && door(3).x === 11.5 * 32, 'face 3 door is north of the house');
ok(door(-1) === null, 'face -1 has no door');

console.log('2) candidates');
sandbox.bldgs.push(house(20), house(30, 0, 'apartment'), house(40, -1), house(50));
placePlayerAt(DOOR_A.x - 950, DOOR_A.y);
let candidates = run('giftHouseCandidates(player.x, player.y)');
ok(candidates.length === 1 && candidates[0].distance === 950, 'only a house with a door inside the range is a candidate');
placePlayerAt(DOOR_A.x - 599, DOOR_A.y);
ok(run('giftHouseCandidates(player.x, player.y)').length === 0, 'a door at 599 px is too close');
placePlayerAt(DOOR_A.x - 600, DOOR_A.y);
ok(run('giftHouseCandidates(player.x, player.y)').length === 1, 'a door at 600 px is accepted');
placePlayerAt(DOOR_A.x - 1801, DOOR_A.y);
ok(run('giftHouseCandidates(player.x, player.y)').length === 0, 'a door beyond 1800 px is excluded');
placePlayerAt(DOOR_A.x - 1800, DOOR_A.y);
ok(run('giftHouseCandidates(player.x, player.y)').length === 1, 'a door at 1800 px is accepted');

console.log('3) pick');
sandbox.bldgs.length = 0;
sandbox.bldgs.push(house(20), house(50, 0));
placePlayerAt(DOOR_A.x - 950, DOOR_A.y);
run('resetGifts()');
randomSequence[0] = 0;
events.length = 0;
run('pickGiftHouse()');
const started = events[0];
const total = run('giftTimer(950)');
ok(events.length === 1 && started.type === 'job:start' && started.job === 'gifts' && started.pay === 100 && started.timerTotal === total, 'pick emits one job:start with pay and timer');
ok(started.x === DOOR_A.x && started.y === DOOR_A.y, 'job:start carries the door position');
ok(run('gifts.distance') === 950 && run('gifts.timer') === total && run('gifts.timerTotal') === total, 'pick stores distance and timer');
sandbox.bldgs.length = 0;
run('resetGifts()');
events.length = 0;
run('pickGiftHouse()');
ok(events.length === 0 && run('gifts.waitCd') === 60, 'no candidate sets a 60 frame retry and no event');
sandbox.bldgs.push(house(20), house(50, 0));

console.log('4) deliver');
function startHouseRun() {
  sandbox.runState = { score: 0, jobsDone: 0, jobsFailed: 0 };
  sandbox.pops.length = 0;
  run('resetGifts()');
  placePlayerAt(DOOR_A.x - 950, DOOR_A.y);
  events.length = 0;
  run('pickGiftHouse()');
  events.length = 0;
}
startHouseRun();
placePlayerAt(DOOR_A.x - 62, DOOR_A.y, 0);
run('updateGiftRun()');
ok(names().length === 0, 'no delivery at distance 62');
placePlayerAt(DOOR_A.x - 61, DOOR_A.y, 0.8);
run('updateGiftRun()');
ok(names().length === 0, 'no delivery at speed 0.8');
placePlayerAt(DOOR_A.x - 61, DOOR_A.y, 0.79);
const timerBefore = run('gifts.timer');
run('updateGiftRun()');
const complete = events[0];
ok(names().join() === 'job:complete:gifts', 'one job:complete is emitted');
ok(complete.pay === 100 && complete.tip === 0 && complete.timerLeft === timerBefore - 1 && complete.timerTotal === total && complete.distance === 950, 'job:complete carries pay, timer and distance');
const points = run(`giftPoints(${timerBefore - 1}, ${total})`);
ok(sandbox.runState.score === points && sandbox.runState.jobsDone === 1 && sandbox.pops[0] === points, 'score, jobsDone and pop follow giftPoints');
ok(run('gifts.delivered') === 1 && run('gifts.waitCd') === 45, 'delivery counts and arms the 45 frame wait');
sandbox.bldgs.length = 0;
sandbox.bldgs.push(house(20), house(50, 0));
placePlayerAt(DOOR_A.x + 400, DOOR_A.y + 100);
events.length = 0;
for (let i = 0; i < 44; i++) run('updateGiftRun()');
ok(events.length === 0, 'no job:start during the first 44 frames');
run('updateGiftRun()');
ok(names().join() === 'job:start:gifts', 'next job:start opens on frame 45');

console.log('5) timeout');
sandbox.bldgs.length = 0;
sandbox.bldgs.push(house(20));
startHouseRun();
run('gifts.timer = 1');
events.length = 0;
run('updateGiftRun()');
ok(names().join() === 'job:fail:late,job:start:gifts', 'timer 0 emits one late fail and the next start in the same frame');
ok(sandbox.runState.jobsFailed === 1 && sandbox.runState.score === 0 && run('gifts.missed') === 1 && run('gifts.delivered') === 0, 'timeout counts a miss and keeps the score');

counter.finish();
