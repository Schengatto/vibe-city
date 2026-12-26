import { createChecker, createRuntimeSim, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { TAIL_SANDBOX_HELPERS } from './story-tail-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run, tick } = sim;

const REACH_CAR = {
  type: 'reach', place: 'accountantCar', rolling: true, radius: 400, line: 'story.accountant.line1',
  props: { vehicle: { vehicle: 'accountantCar', place: 'accountantCar' } },
};
const TAIL = { type: 'tail', target: 'accountantCar', place: 'bankLot', line: 'story.accountant.line2' };

run(TAIL_SANDBOX_HELPERS);

function startTail(steps = [REACH_CAR, TAIL, SAY_IRIS]) {
  sim.reset();
  run("putPlayerAtPlace('accountantCar', 200)");
  sim.startMission(steps);
  tick(2);
}

function endedWith(reasonKey) {
  return run('storyMission === null && storyEnds.length === 1') && run('storyEnds[0].reasonKey') === reasonKey;
}

function releasedCarRows() {
  return run(`(function () {
    const car = cars.find(candidate => candidate.storyVehicleKey === 'accountantCar');
    if (!car) return null;
    const start = { x: car.x, y: car.y };
    for (let index = 0; index < 120; index++) update();
    return { role: car.role, driver: car.driver, drive: car.storyDrive, owned: car.storyOwned, moved: dist(start.x, start.y, car.x, car.y) };
  })()`);
}

function checkReleased(label) {
  const car = releasedCarRows();
  ok(car && car.role === 'traffic' && car.driver === null && !car.drive && !car.owned, `${label}: the car is plain traffic again`);
  ok(car && car.moved > 5, `${label}: the car still moves`);
}

console.log('1) storyTailStep');
{
  const at = (state, distance, ticks) => run(`repeatTailStep(${JSON.stringify(state)}, ${distance}, ${ticks})`);
  const fresh = { suspicion: 0, farTicks: 0 };
  ok(at(fresh, 179, 239).spotted === false && at(fresh, 179, 240).spotted === true, 'spotted after 240 ticks at 179 px');
  ok(at(fresh, 179, 240).suspicion === 100, 'the percentage is exactly 100');
  ok(at(fresh, 180, 600).suspicion === 0 && at(fresh, 180, 600).spotted === false, 'no suspicion at 180 px');
  ok(at({ suspicion: 50, farTicks: 0 }, 400, 299).suspicion > 0 && at({ suspicion: 50, farTicks: 0 }, 400, 300).suspicion === 0, 'from 50 to 0 in 300 ticks');
  ok(at({ suspicion: 50, farTicks: 0 }, 900, 1).suspicion < 50, '900 px is still the middle band');
  ok(at({ suspicion: 50, farTicks: 0 }, 901, 100).suspicion === 50, 'over 900 px the suspicion stays');
  ok(at(fresh, 1000, 359).lost === false && at(fresh, 1000, 360).lost === true, 'lost after 360 ticks over 900 px');
  const interrupted = run(`repeatTailStep(repeatTailStep(repeatTailStep(${JSON.stringify(fresh)}, 1000, 200), 500, 1), 1000, 200)`);
  ok(interrupted.lost === false && interrupted.farTicks === 200, 'one tick inside resets the far counter');
}

console.log('2) the accountant car reaches the bank lot');
{
  startTail();
  ok(run('storyMission.step.type') === 'tail' && run("storyCarNow().role") === 'getaway', 'the tail started and the car drives');
  const arrival = run('ticksUntilArrival(3000, -1)');
  console.log('  arrival ticks', arrival);
  ok(arrival > 0 && arrival <= 3000, 'arrives in at most 3000 ticks');
  ok(run("storyCarNow().role") === 'parked' && run('!storyCarNow().storyDrive'), 'the car is parked and the drive is cleared');
  ok(run('storyCarNow().maxSpeed') !== run('STORY_DRIVE_SPEEDS.follow') && run('storyCarNow().accel') !== run('STORY_DRIVE_ACCEL'), 'the parked car has its own speed values back');
  startTail();
  ok(run('lockJunctionAhead(storyCarNow(), 6).signal') === false, 'the locked junction has no lights');
  const jammedArrival = run('ticksUntilArrival(3000, -1)');
  ok(jammedArrival > arrival && jammedArrival <= 3000, `arrives in at most 3000 ticks behind six cars that a locked junction holds (${jammedArrival})`);

  for (const [vehicleName, body] of [['car', '46, 24, 1.2'], ['lorry', '76, 28, 6'], ['bus', '88, 28, 7']]) {
    startTail();
    ok(run(`meetTurningCarAtJunction(${body})`) === true, `a ${vehicleName} turns into the same road together with the followed car`);
    const contactArrival = run('ticksUntilArrival(3000, -1)');
    ok(contactArrival > 0 && contactArrival <= 3000, `arrives in at most 3000 ticks after the followed car and a ${vehicleName} push each other (${contactArrival})`);
    ok(run('storyCarNow().mass') !== run('STORY_CONTACT_SHOVE_MASS'), `the parked car has its own mass back after the ${vehicleName}`);
  }

  startTail();
  const redQueue = run('queueAtLight(true)');
  ok(redQueue.jammedTicks === 0 && redQueue.waved === false, 'a queue at a red light is no jam');
  const greenQueue = run('queueAtLight(false)');
  ok(greenQueue.jammedTicks === 200 && greenQueue.waved === true, 'the same queue at a green light is a jam');

  startTail();
  const movedArrival = run('ticksUntilArrival(3000, 300)');
  console.log('  arrival ticks after the move', movedArrival);
  ok(movedArrival > 0 && movedArrival <= 3000, 'arrives in at most 3000 ticks after being moved to another edge');
  startTail();
  ok(run('biggestJump(60)') < 12, 'the car does not jump in the first 60 ticks');
  ok(/ · \d+%$/.test(run('storyMissionLine()')) && run('storyMissionLine().length') <= 48, 'the line shows the percentage in at most 48 characters');
  ok(run('storyMissionLine()').endsWith(` · ${run('Math.floor(storyMission.stepState.tail.suspicion)')}%`), 'the percentage is the whole suspicion');
}

console.log('3) failures');
{
  startTail();
  run('standNearCar(1000, 0)');
  for (let spent = 0; spent < 400 && run('isStoryActive()'); spent++) { run('standNearCar(1000, 0)'); tick(1); }
  ok(endedWith('story.fail.lost'), 'far away for 360 ticks: lost');
  ok(run("!cars.some(car => car.storyVehicleKey === 'accountantCar')"), 'lost: the far car is removed');

  startTail();
  for (let spent = 0; spent < 300 && run('isStoryActive()'); spent++) { run('standNearCar(60, 0)'); tick(1); }
  ok(endedWith('story.fail.spotted'), 'close for 240 ticks: spotted');
  checkReleased('spotted');

  startTail();
  run('standNearCar(300, 0); bullets.push({ x: storyCarNow().x, y: storyCarNow().y, vx: 0, vy: 0, life: 5, fromPlayer: true, dmg: 1 })');
  tick(2);
  ok(endedWith('story.fail.touched'), 'a player bullet on the car: touched');
  checkReleased('touched');

  startTail();
  run(`(function () {
    const car = storyCarNow(), carAngle = car.angle;
    const rammer = makeParked(car.x - Math.cos(carAngle) * car.w * 0.9, car.y - Math.sin(carAngle) * car.w * 0.9, carAngle);
    cars.push(rammer); seatTestPlayerIn(rammer); rammer.speed = 8;
    resolveCarPair(rammer, car);
  })()`);
  ok(run('storyCarNow().playerHitFrame !== undefined'), 'the player car crash marks the other car');
  tick(1);
  ok(endedWith('story.fail.touched'), 'the player crash: touched');

  startTail();
  run(`(function () {
    const car = storyCarNow(), carAngle = car.angle;
    const bystander = makeTrafficCar(car.edge, car.ed, car.t);
    bystander.x = car.x - Math.cos(carAngle) * car.w * 0.9; bystander.y = car.y - Math.sin(carAngle) * car.w * 0.9;
    bystander.angle = carAngle; bystander.speed = 8; cars.push(bystander);
    crashedWithTraffic = !!carHit(bystander, car);
    resolveCarPair(bystander, car);
  })()`);
  tick(1);
  ok(run('crashedWithTraffic'), 'control: the traffic car really overlaps');
  ok(run('storyCarNow().playerHitFrame === undefined') && run('isStoryActive()'), 'a hit from traffic does not fail the tail');

  startTail();
  tick(30);
  run('storyCarNow().health = storyCarNow().getawayFullHealth * 0.35');
  const stoppedAt = run('({ x: storyCarNow().x, y: storyCarNow().y })');
  run('for (let index = 0; index < 20; index++) driveStoryCar(storyCarNow())');
  ok(run('storyCarNow().speed') === 0 && run(`dist(storyCarNow().x, storyCarNow().y, ${stoppedAt.x}, ${stoppedAt.y})`) < 0.5, 'a disabled followed car stands still');
  tick(1);
  ok(endedWith('story.fail.vehicle'), 'a disabled followed car: vehicle lost');
  checkReleased('vehicle');
}

console.log('4) a shot before the tail does not fail it');
{
  sim.reset();
  run("putPlayerAtPlace('accountantCar', 200)");
  sim.startMission([REACH_CAR, TAIL, SAY_IRIS]);
  run('standNearCar(300, 0); bullets.push({ x: storyCarNow().x, y: storyCarNow().y, vx: 0, vy: 0, life: 5, fromPlayer: true, dmg: 1 }); updateBullets()');
  ok(run('storyCarNow().playerHitFrame !== undefined'), 'the early shot marked the car');
  tick(1);
  for (let spent = 0; spent < 5; spent++) { run('standNearCar(300, 0)'); tick(1); }
  ok(run('isStoryActive() && storyMission.step.type') === 'tail', 'the tail is running after the shot');
}

console.log('5) a hunter');
{
  sim.reset();
  run("putPlayerAtPlace('accountantCar', 200)");
  run(`(function () {
    const car = placeTestCar('accountantCar');
    putStoryCarOnRoad(car, storyRouteTo(STORY_PLACES.bankLot.x, STORY_PLACES.bankLot.y), 'hunt');
    hunterCar = car;
  })()`);
  tick(60);
  ok(run('hunterCar.speed') > 0 && run("hunterCar.role") === 'getaway', 'the hunter drives');
  run('hunterCar.health = hunterCar.getawayFullHealth * 0.35');
  tick(5);
  const stopped = run('({ x: hunterCar.x, y: hunterCar.y })');
  tick(60);
  ok(run('hunterCar.speed') === 0 && run(`dist(hunterCar.x, hunterCar.y, ${stopped.x}, ${stopped.y})`) < 0.5, 'a disabled hunter stops moving');
}

finish();
