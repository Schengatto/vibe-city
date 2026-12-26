import { createStorySim } from './story-test-kit.mjs';
import { createRuntimeSim, createChecker, REACH_MILO } from './story-runtime-test-helpers.mjs';
import { startOilMission } from './story-oil-test-helpers.mjs';

const { ok, finish } = createChecker();

const COMPARE_WITH_PLAYER_STEERING = `(function () {
  const realBoxHits = boxHits;
  boxHits = () => false;
  player.car = null; player.x = 6000; player.y = 6000;
  const car = makeCar(player.x - 500, player.y - 300, 'police');
  car.angle = 2.5; car.wasPolice = true; cars.push(car);
  const expected = { x: car.x, y: car.y, angle: car.angle };
  let mismatches = 0;
  for (let step = 0; step < 60; step++) {
    expected.angle = steerToward(expected.angle, datan2(player.y - expected.y, player.x - expected.x), 0.07);
    const speed = dist(expected.x, expected.y, player.x, player.y) > 90 ? car.maxSpeed : car.maxSpeed * 0.4;
    expected.x += dcos(expected.angle) * speed; expected.y += dsin(expected.angle) * speed;
    updatePoliceCar(car);
    if (car.x !== expected.x || car.y !== expected.y || car.angle !== expected.angle) mismatches++;
  }
  boxHits = realBoxHits;
  cars.splice(cars.indexOf(car), 1);
  return mismatches;
})()`;

const CHASE_AROUND_THE_BUILDING = `(function (followTrail) {
  const corner = { x: 8032.54, y: 4890.76 }, start = { x: corner.x + 280, y: corner.y }, end = { x: corner.x, y: corner.y - 280 };
  freshOilTrail([start, corner, end]);
  if (!followTrail) delete storyMission.stepState.trail;
  storyVehicle('oilTruck').speed = 3;
  const car = addPoliceCar(start.x + 40, start.y, Math.PI);
  let wallHits = 0, cornerGap = Infinity, spent = 0;
  for (; spent < 300 && dist(car.x, car.y, player.x, player.y) >= 60; spent++) {
    updatePoliceCar(car);
    if (car.hitX || car.hitY) wallHits++;
    cornerGap = Math.min(cornerGap, dist(car.x, car.y, corner.x, corner.y));
  }
  const goesForPlayer = storyTrailPoint(car) === null;
  cars.splice(cars.indexOf(car), 1);
  return { wallHits, cornerGap, goesForPlayer, arrived: spent < 300, blocked: !lineClear(start.x, start.y, end.x, end.y) };
})`;

const PASS_AN_AWKWARD_POINT = `(function (offsetX, offsetY, hasNextPoint) {
  const realBoxHits = boxHits;
  boxHits = () => false;
  const car = addPoliceCar(6000, 6000, 0);
  const point = { x: car.x + offsetX, y: car.y + offsetY, number: 0 };
  player.x = point.x + (hasNextPoint ? 600 : 89); player.y = point.y;
  storyVehicle('oilTruck').speed = 3;
  const trail = hasNextPoint ? [point, { x: point.x + 90, y: point.y, number: 1 }] : [point];
  Object.assign(storyMission.stepState, { trail, trailFollowers: new Map([[car, 0]]) });
  let spent = 0;
  for (; spent < 200 && storyMission.stepState.trailFollowers.get(car) === 0; spent++) updatePoliceCar(car);
  boxHits = realBoxHits;
  cars.splice(cars.indexOf(car), 1);
  return spent < 200;
})`;

console.log('1) the points of the trail');
{
  const { run } = startOilMission();
  run('freshOilTrail([{ x: 1000, y: 6000 }, { x: 4000, y: 6000 }])');
  ok(run('storyMission.stepState.trail.length') === 34, '3000 px of road leave 34 points');
  run('driveOilTruck([{ x: 4000, y: 6000 }, { x: 13000, y: 6000 }])');
  const gaps = Array.from(run('storyMission.stepState.trail.slice(1).map((point, index) => point.x - storyMission.stepState.trail[index].x)'));
  ok(run('storyMission.stepState.trail.length') === 60, 'never more than 60 points are kept');
  ok(gaps.every(gap => gap >= 90 && gap < 95), 'the points are 90 px apart');
  ok(run('storyMission.stepState.trail.every((point, index, trail) => !index || point.number === trail[index - 1].number + 1)'), 'the numbers keep growing');
  run('driveOilTruck([{ x: 13000, y: 6000 }, { x: 13050, y: 6000 }])');
  ok(run('storyMission.stepState.trail.length') === 60, 'a short move adds nothing over the limit');
}

console.log('2) a dropped point does not stop the car');
{
  const { run } = startOilMission();
  run('freshOilTrail([{ x: 1000, y: 6000 }, { x: 9000, y: 6000 }]); var chaser = addPoliceCar(2000, 6600, 0); storyMission.stepState.trailFollowers.set(chaser, 0)');
  ok(run('storyMission.stepState.trail[0].number > 0'), 'the first points are gone');
  ok(run('storyTrailPoint(chaser) === storyMission.stepState.trail[0]'), 'the car goes for the oldest point kept');
  const before = run('chaser.x');
  run('var realBoxHits = boxHits; boxHits = () => false; for (let step = 0; step < 30; step++) updatePoliceCar(chaser); boxHits = realBoxHits');
  ok(run('chaser.x') > before && run('chaser.speed') > 0, 'and keeps driving');
  run('cars.splice(cars.indexOf(chaser), 1)');
  let failed = false;
  try { run('driveOilTruck([{ x: 9000, y: 6000 }, { x: 9500, y: 6000 }]); tickStory(); storyTrailPoint(addPoliceCar(2000, 6600, 0))'); } catch (error) { failed = true; }
  ok(!failed, 'a follower that was removed is not an error');
}

console.log('3) a car follows the trail around a building');
{
  const { run } = startOilMission();
  const followed = run(`${CHASE_AROUND_THE_BUILDING}(true)`);
  ok(followed.blocked, 'a building stands between the car and the player');
  ok(followed.wallHits === 0 && followed.arrived, `with the trail it reaches the player and hits no wall (${followed.wallHits})`);
  ok(followed.cornerGap < 100, `it drives by the corner (${Math.round(followed.cornerGap)} px)`);
  ok(followed.goesForPlayer, 'at the end it turns to the player');
  const straight = run(`${CHASE_AROUND_THE_BUILDING}(false)`);
  ok(straight.wallHits > 0, `without the trail it drives into the wall (${straight.wallHits} hits)`);
}

console.log('4) no point keeps a car circling');
{
  const { run } = startOilMission();
  for (const [offsetX, offsetY] of [[0, 73], [0, -73], [-2, 72], [-100, 0], [0, 150], [-80, 80]]) {
    ok(run(`${PASS_AN_AWKWARD_POINT}(${offsetX}, ${offsetY}, true)`), `a point at ${offsetX}, ${offsetY} with a newer one is passed`);
    ok(run(`${PASS_AN_AWKWARD_POINT}(${offsetX}, ${offsetY}, false)`), `the newest point at ${offsetX}, ${offsetY} is passed`);
  }
}

console.log('5) elsewhere a police car steers to the player');
{
  const idle = createRuntimeSim();
  idle.reset();
  ok(idle.run(COMPARE_WITH_PLAYER_STEERING) === 0, 'with no mission');
  const other = createRuntimeSim();
  other.reset();
  other.startMission([REACH_MILO]);
  other.tick(1);
  ok(other.run('storyMission !== null && storyMission.stepState.trail === undefined'), 'a step without a trail has none');
  ok(other.run(COMPARE_WITH_PLAYER_STEERING) === 0, 'in another mission');
  const bare = createStorySim({ loadStory: false });
  ok(bare.run("typeof storyTrailPoint === 'undefined'") && bare.run(COMPARE_WITH_PLAYER_STEERING) === 0, 'without the story scripts');
  const oil = startOilMission();
  oil.run('freshOilTrail([{ x: 5000, y: 6500 }, { x: 5000, y: 5000 }])');
  ok(oil.run(COMPARE_WITH_PLAYER_STEERING) > 0, 'while in mission 18 it does not');
}

finish();
