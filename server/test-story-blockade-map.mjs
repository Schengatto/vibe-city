import { createChecker } from './story-runtime-test-helpers.mjs';
import { createBlockadeSim } from './story-blockade-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createBlockadeSim({ violence: false });
const { run, startBlockade, tick } = sim;

const heldTicks = () => run('blockade().heldTicks');
const blockerCount = () => run('storyBlockersOf(storyMission).length');

console.log('1) the owner of a stolen car');
{
  run(`var realLineClear = lineClear;
    var angryOwnerOf = (car, reaction) => {
      const owner = makePed(car.x, car.y + 30, 'civ');
      Object.assign(owner, { stolenCar: car, carjackReaction: reaction, angryT: 600, armed: reaction === 'gun' });
      peds.push(owner);
      return owner;
    };
    var tickPeople = count => { for (let spent = 0; spent < count; spent++) { tickStory(); [...peds].forEach(updatePed); } };`);
  startBlockade();
  run('var row = closeTheRoad(), owner = angryOwnerOf(row[1], "reclaim"); tickPeople(1)');
  ok(run('owner.stolenCar === null && owner.angryT === 0 && owner.carjackReaction === null'), 'the owner gives up as soon as the car is part of the block');
  run('var lateOwner = angryOwnerOf(row[2], "gun"); tickPeople(300)');
  ok(run('lateOwner.stolenCar === null && !lateOwner.armed') && run('row.every(car => car.driver === null && car.storyBlocker)'), 'so does one who comes later, and nobody drives a blocker away');
  ok(heldTicks() === 301, 'the clock never stopped');
  run('var otherCar = parkedByCity(200), otherOwner = angryOwnerOf(otherCar, "reclaim"); tickStory()');
  ok(run('otherOwner.stolenCar === otherCar'), 'the owner of another car keeps after it');
  startBlockade();
  run('var stolen = parkedByCity(0), thiefVictim = angryOwnerOf(stolen, "reclaim"); tickPeople(60)');
  ok(run("stolen.driver !== null || stolen.role !== 'parked'"), 'with no block the same owner takes the car back');
}

console.log('2) traffic brakes for a blocker');
{
  const gapTo = (blocker, push) => run(`(() => {
    cars.length = 0;
    const car = makeTrafficCar(0, 1, 0.5), ahead = makeParked(car.x + car.dir.x * 100, car.y + car.dir.y * 100, car.angle);
    delete ahead.dir;
    if (${blocker}) ahead.storyBlocker = true;
    cars.push(car, ahead);
    return gapAhead(car, 160, ${push});
  })()`);
  sim.reset();
  ok(gapTo(false, false) === 160 && gapTo(false, true) === 160, 'a parked car is ignored, as before');
  ok(Math.abs(gapTo(true, false) - 54) < 1 && Math.abs(gapTo(true, true) - 54) < 1, 'a blocker is seen, also by a car that is pushing its way');
}
{
  startBlockade({ ticks: 100000 });
  run(`closeTheRoad(); tickStory();
    var blockEdge = nearestRoadSpot(STORY_PLACES.portBlock.x, STORY_PLACES.portBlock.y);
    [1, -1].forEach(direction => [0.1, 0.25].forEach(away => cars.push(makeTrafficCar(blockEdge.edgeIndex, direction, clamp(blockEdge.t - direction * away, 0, 1)))));
    var closestTraffic = Infinity, openTicks = 0;`);
  for (let spent = 0; spent < 1200; spent++) {
    run('standBesideTheBlock(); wanted = 0'); tick(1);
    run(`if (blockade().status !== 'hold') openTicks++;
      cars.filter(car => car.role === 'traffic' && Math.abs(car.x - 8032) < 67).forEach(car => { closestTraffic = Math.min(closestTraffic, Math.abs(car.y - 20420)); });`);
  }
  ok(run('closestTraffic') < 100, `traffic came to the block (${Math.round(run('closestTraffic'))} px)`);
  ok(run('openTicks') === 0 && blockerCount() === 3, 'and in 1200 ticks it moved no blocker out of the zone');
}

console.log('3) the two hunters');
{
  startBlockade({ hunters: 2 });
  run('tickStoryTimes(120)');
  ok(run('blockade().hunterCars.length') === 0, 'none before the road is closed for the first time');
  run('closeTheRoad(); tickStory()');
  ok(run('blockade().hunterCars.length') === 2, 'two as soon as the clock starts');
  run('var [hunter, otherHunter] = blockade().hunterCars, row = storyBlockersOf(storyMission); hunter.x = row[0].x; hunter.y = row[0].y - 60; tickStory()');
  run('matchElapsedFrames += 100; tickStory()');
  ok(run('hunter.storyOwned && !!hunter.storyDrive'), '60 px from a blocker is no contact');
  run('hunter.y += 1; tickStory(); hunter.y -= 400; matchElapsedFrames += 59; tickStory()');
  ok(run('hunter.storyOwned'), '59 ticks after the contact it is still a hunter');
  run('matchElapsedFrames += 1; tickStory()');
  ok(run("!hunter.storyOwned && !hunter.storyDrive && hunter.role !== 'getaway'") && run('!!otherHunter.storyDrive'), 'after 60 ticks it leaves and the other one stays');
  run('matchElapsedFrames += 1000; tickStoryTimes(200)');
  ok(run('blockade().hunterCars.length') === 2 && run('cars.filter(car => car.storyDrive).length') === 1, 'no new hunter takes its place');
  run("endStoryMission('failed', 'story.fail.down')");
  ok(run('cars.every(car => STORY_ENTITY_FLAGS.every(flag => !car[flag]))') && run("cars.every(car => car.role !== 'getaway')"), 'after the mission nothing of the story is left on any car');
  ok(run("hunter.role === 'traffic' && hunter.edge !== null"), 'and the hunter that had left still drives as traffic');
}

console.log('4) a whole hold on the real map');
for (const violence of [false, true]) {
  const map = createBlockadeSim({ violence });
  map.startBlockade({ hunters: 2 });
  map.run('var breaks = 0, wasClosed = false, huntersSeen = new Set(), spentTicks = 0');
  map.run(`while (spentTicks < 12000 && isStoryActive()) {
    driveBlockade(600);
    update();
    spentTicks++;
    if (!isStoryActive()) break;
    blockade().hunterCars.forEach(car => huntersSeen.add(car));
    const closed = blockade().status === 'hold';
    if (wasClosed && !closed) breaks++;
    wasClosed = closed;
  }`);
  const label = `violence ${violence ? 'on' : 'off'}`;
  ok(map.run("storyEnds.length === 1 && storyEnds[0].outcome === 'passed'"), `${label}: the clock reaches 7200 in ${map.run('spentTicks')} ticks`);
  ok(map.run('huntersSeen.size') === 2 && map.run('breaks') > 0 && map.run('breaks') <= 4, `${label}: two hunters, ${map.run('breaks')} breaks`);
}

finish();
