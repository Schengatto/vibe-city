import { createChecker } from './story-runtime-test-helpers.mjs';
import { createRoadblockSim, roadblockStep } from './story-roadblock-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRoadblockSim();
const { run } = sim;

const FIRST_SPOT = 'STORY_ROADBLOCKS.golfEast.spots[0]';
const standNear = () => run(`player.x = ${FIRST_SPOT}.x - 200; player.y = ${FIRST_SPOT}.y`);
const isLoose = () => run("cars.every(car => !car.storyBlocker && !car.storyOwned && car.driver !== 'crook')");

console.log('1) the next step names the same roadblock');
sim.startRoadblocks(roadblockStep(['golfEast', 'coralEast']), roadblockStep(['golfEast'], 'sal'), roadblockStep(null, 'miloHouse'));
run("var golfCars = carsAtSpots('golfEast'), coralCars = carsAtSpots('coralEast')");
standNear();
run('storyAdvance(storyMission); tickStory()');
ok(run("carsAtSpots('golfEast').every((car, index) => car === golfCars[index])"), 'the same car objects stay');
ok(run('coralCars.every(car => !car.storyBlocker && !car.storyOwned && !storyMission.actors.cars.includes(car))'), 'the other roadblock is released');
ok(run('coralCars.every(car => !cars.includes(car))'), 'far from the player its cars are gone');
ok(run('blockers().length') === 4, 'no car is added twice');

console.log('2) a step without the roadblock releases it');
run('storyAdvance(storyMission)');
ok(run('isStoryActive() && blockers().length === 0 && storyMission.actors.cars.length === 0'), 'no blocker and no actor is left');
ok(run("golfCars.every(car => cars.includes(car) && car.role === 'parked' && !car.driver)"), 'near the player they are parked cars');

const ENDINGS = { passed: "endStoryMission('passed')", failed: "endStoryMission('failed', 'story.fail.time')", quit: 'quitStory()' };

console.log('3) the end of the mission, near the player');
for (const [name, ending] of Object.entries(ENDINGS)) {
  sim.startRoadblocks(roadblockStep(['golfEast']));
  run("var golfCars = carsAtSpots('golfEast')");
  standNear();
  run(ending);
  ok(!run('isStoryActive()') && isLoose(), `${name}: no car keeps a story flag or the crook`);
  ok(run("golfCars.every(car => cars.includes(car) && car.role === 'parked' && car.driver === null)"), `${name}: the four cars are parked there`);
  ok(run(`golfCars.includes(nearestEnterableCar(cars, ${FIRST_SPOT}.x, ${FIRST_SPOT}.y, 30))`), `${name}: one of them can be entered`);
  run(`clearLooseCars = () => {}; boardVehicle('bus', ${FIRST_SPOT}.x - 150, ${FIRST_SPOT}.y); driveForward(60)`);
  ok(run(`golfCars.some(car => Math.hypot(car.x - ${FIRST_SPOT}.x, car.y - ${FIRST_SPOT}.y) > 5 && car.y < ${FIRST_SPOT}.y + 30)`), `${name}: a ram moves it`);
}

console.log('4) the end of the mission, far from the player');
for (const [name, ending] of Object.entries(ENDINGS)) {
  sim.startRoadblocks(roadblockStep(['golfEast']));
  run("var golfCars = carsAtSpots('golfEast')");
  run(ending);
  ok(!run('isStoryActive()') && isLoose(), `${name}: no car keeps a story flag or the crook`);
  ok(run('golfCars.every(car => car && !cars.includes(car))'), `${name}: the four cars are gone`);
}

console.log('5) a blown up car leaves its spot empty');
for (const [name, ending] of Object.entries(ENDINGS)) {
  sim.startRoadblocks(roadblockStep(['golfEast']));
  run("var golfCars = carsAtSpots('golfEast'), survivors = [0, 2, 3]");
  standNear();
  run('damageCar(golfCars[1], 1000, 0)');
  sim.tick(300);
  ok(run('golfCars[1].exploded && !cars.includes(golfCars[1])'), `${name}: the car is blown up`);
  ok(run('isStoryActive() && blockers().length === 3'), `${name}: no new car takes its place`);
  ok(run('survivors.every(index => cars.includes(golfCars[index]) && isAtSpot(golfCars[index], STORY_ROADBLOCKS.golfEast.spots[index]))'), `${name}: the other three stay on their spots`);
  run(ending);
  ok(!run('isStoryActive()') && isLoose(), `${name}: the end releases everything`);
  ok(run("survivors.every(index => cars.includes(golfCars[index]) && golfCars[index].role === 'parked' && golfCars[index].driver === null)"), `${name}: the three are parked there`);
}

finish();
