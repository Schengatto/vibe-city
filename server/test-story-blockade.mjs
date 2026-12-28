import { createChecker, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { createBlockadeSim } from './story-blockade-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createBlockadeSim({ violence: false });
const { run, startBlockade } = sim;

const held = () => run('blockade().heldTicks');
const blockers = () => run('storyBlockersOf(storyMission).length');
const status = () => run('blockade().status');
const ticksHeldIn = count => { const before = held(); run(`tickStoryTimes(${count})`); return held() - before; };

console.log('1) a road is closed when no gap of 24 px is left');
{
  const closedWithAngle = angle => (...offsets) =>
    run(`storyRoadIsClosed(${JSON.stringify(offsets)}.map(offset => ({ x: 1000 + offset, angle: ${angle}, w: 46, h: 24 })), 1000, 67, 24)`);
  const isClosed = closedWithAngle(0), isClosedLengthways = closedWithAngle(Math.PI / 2);
  ok(isClosed(-46, 0, 46), 'three cars in a row close it');
  ok(isClosed(46, -46, 0), 'in any order');
  ok(!isClosed() && !isClosed(0), 'no car and one car leave it open');
  ok(isClosed(-21, 48) && !isClosed(-20, 48), 'a gap of 23 px at the kerb is closed, one of 24 px is open');
  ok(isClosed(-44, 25) && !isClosed(-44, 26), 'the same between two cars');
  ok(isClosed(-44, 21) && !isClosed(-44, 20), 'and at the far kerb');
  ok(isClosedLengthways(-46, 0, 46) && !isClosedLengthways(-40, 10, 50), 'cars along the road fill only their width');
}

console.log('2) which cars count');
{
  startBlockade();
  run('driveInto(-46); driveInto(0)');
  ok(ticksHeldIn(5) === 0 && blockers() === 2 && status() === 'cars', 'two cars do not start the clock');
  run('driveInto(46)');
  ok(ticksHeldIn(5) === 5 && blockers() === 3, 'three cars across the road do');
  startBlockade();
  run('[-48, 0, 48].forEach(offset => driveInto(-32, offset, Math.PI / 2))');
  ok(ticksHeldIn(5) === 0 && blockers() === 3 && status() === 'gap', 'three cars in one lane leave the road open');
  run('driveInto(24)');
  ok(ticksHeldIn(5) === 5 && blockers() === 4, 'a fourth car that fills the gap closes it');
  startBlockade();
  run('driveInto(-46); driveInto(0); Object.assign(driveInto(46), { isBike: true })');
  ok(ticksHeldIn(5) === 0 && blockers() === 2, 'a bike does not count');
  startBlockade();
  run('driveInto(-46); driveInto(0); driveInto(46); seatTestPlayerIn(cars.at(-1))');
  ok(ticksHeldIn(5) === 0 && blockers() === 2, 'the car the player sits in does not count');
  startBlockade();
  run('driveInto(-46); driveInto(0); driveInto(46).speed = 0.3');
  ok(ticksHeldIn(1) === 0 && blockers() === 2, 'a car that still rolls does not count');
  run('cars.at(-1).speed = 0.29');
  ok(ticksHeldIn(1) === 1, 'it counts once it is still');
  startBlockade();
  run('driveInto(-46); driveInto(0); driveInto(46, 61)');
  ok(ticksHeldIn(1) === 0 && blockers() === 2, 'a car out of the zone does not count');
}

console.log('3) cars parked by the city');
{
  startBlockade();
  run('var cityCars = blockadeSlots.map(offset => parkedByCity(offset))');
  ok(ticksHeldIn(600) === 0 && blockers() === 0 && run('storyMission.stepIndex') === 0, 'three of them across the road keep the clock at 0 for 600 ticks');
  ok(run('cityCars.every(car => !car.storyOwned && !car.storyBlocker)'), 'they stay ordinary cars');
  run('driveInto(0, 0, 0, cityCars[1])');
  ok(ticksHeldIn(1) === 0 && blockers() === 1 && run('cityCars[1].storyBlocker'), 'one of them counts after the player drives it and leaves it there');
  startBlockade();
  run('driveInto(-46); parkedByCity(-46, 50); driveInto(-46, -40); driveInto(0); parkedByCity(46)');
  ok(ticksHeldIn(5) === 5 && blockers() === 3, 'a car at the kerb fills its space without counting');
}

console.log('4) a blocker that moves');
{
  startBlockade();
  run('closeTheRoad(); tickStoryTimes(50); var pushedCar = cars.at(-1)');
  run('pushedCar.speed = 2');
  ok(ticksHeldIn(3) === 3 && blockers() === 3 && run('pushedCar.storyBlocker'), 'a blocker pushed inside the zone stays a blocker');
  run('pushedCar.speed = 0; pushedCar.x += 60');
  ok(ticksHeldIn(5) === 0 && held() === 53, 'one pushed out stops the clock and the value stays');
  ok(run('!pushedCar.storyBlocker && !pushedCar.storyOwned && !storyMission.actors.cars.includes(pushedCar)'), 'it is an ordinary car again');
  run('driveInto(46, 0, 0, pushedCar)');
  ok(ticksHeldIn(2) === 2 && held() === 55, 'put back, it counts again and the clock goes on');
  run('seatTestPlayerIn(pushedCar); tickStory()');
  ok(blockers() === 2 && run("player.car === pushedCar && pushedCar.driver === 'player' && !pushedCar.storyBlocker && !pushedCar.storyOwned"), 'getting back in frees the car');
  run('driveInto(46, 0, 0, pushedCar)');
  ok(ticksHeldIn(1) === 1 && blockers() === 3, 'and it counts again when it is parked');
  run('pushedCar.exploded = true');
  ok(ticksHeldIn(2) === 0 && blockers() === 2, 'an exploded blocker is dropped');
  startBlockade();
  run('closeTheRoad(); tickStory(); cars.pop()');
  ok(ticksHeldIn(2) === 0 && blockers() === 2, 'so is one that is no longer in the city');
}

console.log('5) the player stays near');
{
  const standAt = distance => run(`player.x = STORY_PLACES.portBlock.x - ${distance}`);
  startBlockade();
  run('closeTheRoad()');
  standAt(601);
  ok(ticksHeldIn(5) === 0 && status() === 'back', '601 px away the clock stops');
  standAt(600);
  ok(ticksHeldIn(5) === 5 && status() === 'hold', 'at 600 px it runs');
}

console.log('6) the end of the hold');
for (const [label, finishMission] of [['passed', 'tickStoryTimes(2)'], ['failed', "endStoryMission('failed', 'story.fail.down')"], ['abandoned', 'quitStory()']]) {
  startBlockade({ ticks: 10 });
  run('var blockadeRow = closeTheRoad(); tickStoryTimes(8)');
  ok(held() === 8 && run('isStoryActive()'), 'the mission goes on until the last tick');
  run(finishMission);
  ok(!run('isStoryActive()') && run("blockadeRow.every(car => cars.includes(car) && car.role === 'parked')"), `${label}: the cars stay in the street`);
  ok(run('cars.every(car => STORY_ENTITY_FLAGS.every(flag => !(flag in car)))'), `${label}: no story flag is left on them`);
}
{
  startBlockade({ ticks: 3 }, [SAY_IRIS]);
  run('closeTheRoad(); tickStoryTimes(3)');
  ok(run('storyMission.stepIndex') === 1 && run('storyMission.actors.cars.length') === 0, 'in the next step the block is free already');
}

console.log('7) the mission line and the arrow');
{
  const line = () => run('storyMissionLine()');
  startBlockade();
  run('tickStory()');
  ok(line() === 'Block the port road with cars. Cars 0/3', `no car: ${line()}`);
  ok(run('storyMissionTarget() === STORY_PLACES.portBlock'), 'the arrow shows the block');
  run('driveInto(-46); driveInto(0); driveInto(0, 40); tickStory()');
  ok(line() === 'Close the gap in the road', `three cars and a gap: ${line()}`);
  run('driveInto(46); tickStoryTimes(60)');
  ok(line() === 'Hold the block. 1:59', `closed: ${line()}`);
  run('player.x -= 700; tickStory()');
  ok(line() === 'Go back to the block', `too far: ${line()}`);
}

finish();
