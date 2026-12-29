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

const RETRY_HELPERS = `
  var goTo = placeKey => { const place = storyPlace(placeKey); player.x = place.x; player.y = place.y; };
  var reachBlockadeOf28 = () => { startStoryMission(storyDefById(28)); goTo('golfBriefcase'); storyAdvance(storyMission); update(); };
  var carsOnSpots = () => cars.filter(car => STORY_ROADBLOCKS.golfEast.spots
    .some(spot => storyDistanceToCarBox(car, spot.x, spot.y) < STORY_ROADBLOCK_SPOT_REACH));
  var looksOfCarsOnSpots = () => carsOnSpots().map(car => [Math.round(car.x), Math.round(car.y), car.angle, car.color, car.w, car.h, car.wasPolice].join()).sort().join(';');
  var waitAtPhone = ticks => {
    goTo('phoneNineteenth');
    for (let tick = 0; tick < ticks; tick++) { player.health = 100; wanted = 0; if (storyOffer) declineStoryOffer(); update(); }
  };
`;
run(RETRY_HELPERS);
const failNearTheBlock = width => {
  sim.reset();
  run(`vw = ${width}; vh = ${Math.round(width * 9 / 16)}; storyProgress = cleanStoryProgress({ done: Array.from({ length: 27 }, (_, index) => index + 1) })`);
  run(`reachBlockadeOf28(); player.x = ${FIRST_SPOT}.x - 300; player.y = ${FIRST_SPOT}.y; endStoryMission('failed', 'story.fail.time')`);
};
const isPinnedWithNoPlainCar = () => run('blockers().length === 4 && carsAtSpots("golfEast").every(Boolean) && carsOnSpots().every(car => car.storyBlocker)');

console.log('6) a retry while the released cars are still there');
for (const width of [1920, 1280]) {
  failNearTheBlock(width);
  run('waitAtPhone(600)');
  run('var looksBefore = looksOfCarsOnSpots(), countBefore = carsOnSpots().length; reachBlockadeOf28()');
  ok(isPinnedWithNoPlainCar(), `view ${width}: four pinned cars, no plain one on the spots`);
  ok(run('countBefore !== 4 || looksOfCarsOnSpots() === looksBefore'), `view ${width}: same place, angle and look`);
  if (width === 1920) ok(run('countBefore') === 4, 'the released cars were still on the spots');
}

console.log('7) a retry after the player drove one of them away');
failNearTheBlock(1920);
run('var taken = carsOnSpots()[0]; seatTestPlayerIn(taken); taken.x -= 300; player.x = taken.x; player.car = null; taken.driver = null; taken.role = "parked"');
run('waitAtPhone(600); var leftAt = [taken.x, taken.y].join(); reachBlockadeOf28()');
ok(run('cars.includes(taken) && [taken.x, taken.y].join() === leftAt && !taken.storyOwned'), 'it is left where it was');
ok(isPinnedWithNoPlainCar(), 'four cars are pinned');

console.log('8) the player sits in one of them');
sim.startRoadblocks(roadblockStep(['golfEast']));
standNear();
run("endStoryMission('failed', 'story.fail.time'); var ridden = carsOnSpots()[0]; seatTestPlayerIn(ridden)");
sim.startMission([roadblockStep(['golfEast'])]);
ok(run("player.car === ridden && cars.includes(ridden) && ridden.driver === 'player'"), 'it is not removed');
ok(run('blockers().length === 3'), 'the other three spots are pinned');

finish();
