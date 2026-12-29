import { createChecker } from './story-runtime-test-helpers.mjs';
import { createBombSim, BOMB } from './story-bomb-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createBombSim();
const { run } = sim;
const text = (key, values) => run(`t('${key}', ${JSON.stringify(values || {})})`);
const startArmed = () => {
  sim.startRally();
  run('armBus()');
};
const failedForTheBomb = () => !sim.isActive() && sim.reason() === 'story.fail.bomb';

console.log('1) when it arms');
sim.startRally();
run(`bombTicks(${BOMB.armAfter - 1}, ${BOMB.arm - 0.1})`);
ok(!sim.bomb().armed, `not armed at speed ${BOMB.arm - 0.1} after ${BOMB.armAfter - 1} ticks`);
run('bombTicks(1)');
ok(sim.bomb().armed, `armed at tick ${BOMB.armAfter}`);
startArmed();
ok(sim.bomb().armed && sim.bomb().slowTicks === 0, `armed at speed ${BOMB.arm}`);

console.log('2) the grace');
startArmed();
run(`bombTicks(${BOMB.grace - 1}, 0)`);
ok(sim.isActive() && sim.bomb().slowTicks === BOMB.grace - 1, `${BOMB.grace - 1} slow ticks are safe`);
run(`bombTicks(1, ${BOMB.floor})`);
ok(sim.isActive() && sim.bomb().slowTicks === 0, 'speed at the floor puts the count back to 0');
run('player.health = 5');
run(`bombTicks(${BOMB.grace - 1}, 0)`);
ok(sim.isActive(), 'and the count starts again');
run('bombTicks(1, 0)');
ok(failedForTheBomb(), `${BOMB.grace} slow ticks fail for the bomb (${sim.reason()})`);
ok(run('downT > 0 && !cars.includes(bus)'), 'even though the blast took the player down and the bus is gone');

console.log('3) reverse');
startArmed();
run(`bombTicks(600, ${-(BOMB.floor + 0.5)})`);
ok(sim.isActive() && sim.bomb().slowTicks === 0, 'reverse at 2.5 counts as fast');

console.log('4) leaving the armed bus');
startArmed();
run(`leaveTheBus(); carBesideTheBus(90); bombTicks(${BOMB.grace - 1}, 5)`);
ok(sim.isActive(), 'the count grows outside, however fast the bus and with a car ahead');
run('bombTicks(1, 5)');
ok(failedForTheBomb(), `${BOMB.grace} ticks out of the bus fail`);

console.log('5) a vehicle ahead');
startArmed();
run(`bombTicks(100, 0); var queue = [90, 140, 190, 240].map(along => carBesideTheBus(along)); bombTicks(600, 0)`);
ok(sim.isActive() && sim.bomb().slowTicks === 100, `behind a row of stopped cars the count stands still (${sim.bomb().slowTicks})`);
run(`queue.forEach(car => cars.splice(cars.indexOf(car), 1)); bombTicks(${BOMB.grace - 101}, 0)`);
ok(sim.isActive() && sim.bomb().slowTicks === BOMB.grace - 1, 'with the row removed it goes on from where it was');
run('bombTicks(1, 0)');
ok(failedForTheBomb(), 'and ends');
startArmed();
run('carBesideTheBus(90); bombTicks(10, 0); bombTicks(1, 3)');
ok(sim.bomb().slowTicks === 0, 'speed over the floor still puts it back to 0');

const countBeside = (along, across = 0) => {
  startArmed();
  run(`carBesideTheBus(${along}, ${across}); bombTicks(10, 0)`);
  return sim.bomb().slowTicks;
};
ok(countBeside(126) === 0, 'a car 59 px off the nose stops the count');
ok(countBeside(128) === 10, 'a car 61 px off the nose does not');
ok(countBeside(-97) === 10, 'a car behind does not');
ok(countBeside(0, 50) === 10, 'a car at the side does not');
startArmed();
run(`carBesideTheBus(900); var hitTests = 0, realCarHit = carHit;
  carHit = (first, second) => { hitTests++; return realCarHit(first, second); };
  isStoryBombBlocked(player.car); carHit = realCarHit`);
ok(run('hitTests') === 0, 'a car out of reach gets no hit test');

console.log('6) the lines');
sim.startRally();
ok(run('storyMissionLine()') === text('story.rally.line1'), 'unarmed: the line of the step');
run('armBus()');
ok(run('storyMissionLine()') === text('story.line.bombArmed'), 'armed and fast');
run('bombTicks(1, 0)');
ok(run('storyMissionLine()') === text('story.line.bombSlow', { seconds: 4 }), `slow: ${run('storyMissionLine()')}`);
run('bombTicks(180, 0)');
ok(run('storyMissionLine()') === text('story.line.bombSlow', { seconds: 1 }), `seconds rounded up: ${run('storyMissionLine()')}`);

console.log('7) after the step');
startArmed();
run("bus.x = STORY_PLACES.busRouteEnd.x; bus.y = STORY_PLACES.busRouteEnd.y; player.x = bus.x; player.y = bus.y; bombTicks(1, 3)");
ok(run('storyMission.step.type') === 'say', 'the bus is at the end of the line');
run('bombTicks(1000, 0)');
ok(run('cars.includes(bus) && !bus.exploded') && sim.reason() === null, 'standing still explodes nothing');

finish();
