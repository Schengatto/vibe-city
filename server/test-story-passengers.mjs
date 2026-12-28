import { createChecker } from './story-runtime-test-helpers.mjs';
import { createPassengerSim, ONE, TWO, THREE } from './story-passengers-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createPassengerSim();
const { run } = sim;
const WARNING = 'These two must not meet: drive on!';
const NEED_CAR = 'You need a car, not a bike';
const apartTicks = () => run('storyMission.stepState.apartTicks');
const failedForMeeting = () => !sim.isActive() && run('storyEnds.at(-1).reasonKey') === 'story.fail.met';
const startWith = (...places) => {
  sim.startGuests();
  sim.visit(...places);
};

console.log('1) the best order ends the step');
{
  sim.startGuests();
  let visits = 0;
  while (run('storyMission.stepIndex') === 0 && visits < 10) {
    run('(() => { const key = targetKey(); visit(key); })()');
    visits++;
  }
  ok(sim.isActive() && run('storyMission.stepIndex') === 1 && visits === 6, `following the target ends it in ${visits} stops`);
}

console.log('2) the line');
{
  startWith();
  ok(sim.line() === 'Drive the guests. Guests delivered 0/3', `at the start: ${sim.line()}`);
  sim.visit(ONE.pickup, ONE.stop);
  ok(sim.line() === 'Drive the guests. Guests delivered 1/3', `after one delivery: ${sim.line()}`);
}

console.log('3) the two who must not meet');
const APART_CASES = [
  ['one on board at the pickup of two', [ONE], TWO, 1],
  ['two on board at the pickup of one', [TWO], ONE, 0],
  ['two and three on board at the pickup of one', [TWO, THREE], ONE, 0],
  ['one and three on board at the pickup of two', [ONE, THREE], TWO, 1],
];
for (const [label, aboard, enemy, enemyIndex] of APART_CASES) {
  startWith(...aboard.map(guest => guest.pickup));
  run(`standAt('${enemy.pickup}'); tickTimes(299)`);
  ok(sim.isActive() && apartTicks() === 299 && sim.line() === WARNING, `${label}: 299 ticks warn and do not fail`);
  ok(sim.statuses().split(',')[enemyIndex] === 'waiting', `${label}: the other one is not taken`);
  run('tickTimes(1)');
  ok(failedForMeeting(), `${label}: 300 ticks fail for the meeting`);
}

console.log('4) moving or leaving starts the count again');
{
  startWith(ONE.pickup);
  run(`standAt('${TWO.pickup}'); tickTimes(199); player.car.speed = 3; tickStory()`);
  ok(apartTicks() === 0 && sim.line() === WARNING, 'a tick of movement at 200 empties the count and keeps the warning');
  run('player.car.speed = 0; tickTimes(299)');
  ok(sim.isActive(), '299 ticks after the movement do not fail');
  run('tickTimes(1)');
  ok(failedForMeeting(), 'the 300th fails');
  startWith(ONE.pickup);
  run(`standAt('${TWO.pickup}'); tickTimes(200); standAt('${TWO.pickup}', 400); tickStory()`);
  ok(apartTicks() === 0 && sim.line() !== WARNING, 'leaving the radius empties the count and the warning');
  run(`standAt('${TWO.pickup}'); tickTimes(299)`);
  ok(sim.isActive(), '299 ticks after coming back do not fail');
  run(`leaveTheCar(); putPlayerAtPlace('${TWO.pickup}'); tickTimes(400)`);
  ok(sim.isActive() && apartTicks() === 0, 'on foot nobody meets');
}

console.log('5) the guests who may travel together');
for (const [first, label] of [[ONE, 'one then three'], [TWO, 'two then three']]) {
  startWith(first.pickup);
  run(`standAt('${THREE.pickup}'); tickTimes(400)`);
  ok(sim.isActive() && sim.statuses().endsWith('riding') && apartTicks() === 0, `${label}: taken, no failure`);
}

console.log('6) two seats');
{
  sim.startGuests({ fields: { apart: [] } });
  sim.visit(ONE.pickup, TWO.pickup);
  run(`standAt('${THREE.pickup}'); tickTimes(400)`);
  ok(sim.statuses() === 'riding,riding,waiting', `a third guest is not taken (${sim.statuses()})`);
  ok(sim.line() === 'Drive the guests. Guests delivered 0/3', 'and nothing is reported as missing');
  ok([ONE.stop, TWO.stop].includes(run('targetKey()')), 'a full car is sent to a stop');
  sim.visit(ONE.stop, THREE.pickup);
  ok(sim.statuses() === 'delivered,riding,riding', 'with a free seat he is taken');
}

console.log('7) the radius, the stop rule and the car');
{
  startWith();
  run(`standAt('${ONE.pickup}', 151); tickStory()`);
  ok(sim.statuses().startsWith('waiting'), 'from 151 px nobody gets in');
  run(`standAt('${ONE.pickup}'); player.car.speed = 3; tickStory()`);
  ok(sim.statuses().startsWith('waiting') && sim.line() === run("t('story.need.stop')"), 'a moving car takes nobody');
  run(`standAt('${ONE.pickup}', 149); tickStory()`);
  ok(sim.statuses().startsWith('riding'), 'a stopped car takes him from 149 px');
  run(`standAt('${ONE.stop}'); player.car.speed = 3; tickStory()`);
  ok(sim.statuses().startsWith('riding'), 'and a moving car drops nobody');
  sim.startGuests({ inCar: false });
  sim.visit(ONE.pickup);
  ok(sim.statuses().startsWith('waiting') && sim.line() === NEED_CAR, 'on foot nobody is taken');
  run('seatInStreetCar(makeMoto); tickStory()');
  ok(sim.statuses().startsWith('waiting') && sim.line() === NEED_CAR, 'a bike takes nobody');
}

finish();
