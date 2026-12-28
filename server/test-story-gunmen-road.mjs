import { createRequire } from 'node:module';
import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';

const { STORY_MISSIONS_ACT3 } = createRequire(import.meta.url)('../js/story/story-missions-act3.js');
const VOTE_ESCAPE = STORY_MISSIONS_ACT3.find(mission => mission.id === 31).steps.find(step => step.type === 'escape');
const CONTEST = { type: 'contest', gunmen: 3, line: 'story.blackMarket.line1', crates: [{ place: 'envelopeThree', ticks: 4000 }] };
const SEEDS = [1, 2, 3, 4, 5, 6, 7];
const TEN_SECONDS = 600;
const { ok, finish } = createChecker();

function simBesideTheRoad(step, seed = 0) {
  const sim = createUiSim({ violence: true });
  sim.reset();
  sim.run(`missionsOn = true; random.reset(hashStr('gunmen-road:${seed}'));
    player.x = STORY_PLACES.envelopeThree.x; player.y = STORY_PLACES.envelopeThree.y;`);
  if (step) sim.startMission([step]);
  return sim;
}

const homesOf = sim => sim.run('JSON.stringify(peds.filter(ped => ped.storyHome).map(ped => [ped.storyHome.x, ped.storyHome.y]))');
const ringHomes = (sim, filter = 'spot => true') => sim.run(`JSON.stringify(storyRingSpots(player.x, player.y, STORY_GUNMAN_RING_RADII)
  .filter(storyGunmanSpotFree).filter(${filter}).map(spot => [spot.x, spot.y]))`);
const firstHomes = (homes, count) => JSON.stringify(JSON.parse(homes).slice(0, count));

console.log('1) an escape posts its gunmen off the road');
{
  const sim = simBesideTheRoad(null);
  const all = ringHomes(sim), offRoad = ringHomes(sim, 'spot => !storyGunmanSpotOnRoad(spot)'), onRoad = ringHomes(sim, 'storyGunmanSpotOnRoad');
  ok(JSON.parse(all).slice(0, 2).every(([x, y]) => sim.run(`storyGunmanSpotOnRoad({ x: ${x}, y: ${y} })`)), 'the first two free spots of the ring are on the road');
  sim.startMission([{ ...VOTE_ESCAPE, hunters: 0 }]);
  ok(homesOf(sim) === firstHomes(offRoad, 2), 'the two gunmen take the first free spots off the road');
  const offRoadCount = JSON.parse(offRoad).length, crowd = offRoadCount + 2;
  const crowded = simBesideTheRoad({ ...VOTE_ESCAPE, hunters: 0, gunmen: crowd });
  ok(homesOf(crowded) === JSON.stringify([...JSON.parse(offRoad), ...JSON.parse(onRoad).slice(0, 2)]),
    `with ${offRoadCount} spots off the road all ${crowd} are still posted, the last two on the road`);
}

console.log('2) the other steps keep their spots');
{
  const sim = simBesideTheRoad(CONTEST);
  const expected = firstHomes(ringHomes(simBesideTheRoad(null)), 3);
  sim.run('player.x += 400');
  sim.tick(1);
  ok(homesOf(sim) === expected, 'a contest posts on the first free spots of the ring, road or not');
  const posted = simBesideTheRoad(CONTEST);
  posted.run('postMissingStoryGunmen([], 3, { x: player.x, y: player.y })');
  ok(homesOf(posted) === expected, 'the shared posting of missing gunmen does the same');
}

console.log('3) only a hunting car spares the gunmen');
{
  const knockedBy = mode => {
    const sim = simBesideTheRoad({ ...VOTE_ESCAPE, hunters: 0, gunmen: 1 });
    return sim.run(`(() => {
      const gunman = storyMission.stepState.gunmen[0], car = makeParked(gunman.x, gunman.y, 0);
      const stranger = makePed(gunman.x, gunman.y, 'civ');
      peds.push(stranger); car.speed = 5; car.storyDrive = { mode: '${mode}' };
      storyRunOverAtTheWheel(car);
      return [!!gunman.ko, !!stranger.ko].join();
    })()`);
  };
  ok(knockedBy('hunt') === 'false,true', 'a hunter runs over a stranger and not the gunman of its mission');
  ok(knockedBy('follow') === 'true,true', 'a car that follows its road runs over both');
}

const CENTRE_IN_BODY = `((car, ped) => {
  const along = (ped.x - car.x) * dcos(car.angle) + (ped.y - car.y) * dsin(car.angle);
  const across = (ped.y - car.y) * dcos(car.angle) - (ped.x - car.x) * dsin(car.angle);
  return !ped.ko && Math.abs(along) < car.w / 2 && Math.abs(across) < car.h / 2;
})`;

console.log('4) a gunman steps out of the way of a hunter');
{
  const sim = simBesideTheRoad(null);
  const driveAt = ({ mode = 'hunt', speed = 6, ahead = 100, across = 4, walled = false }) => sim.run(`(() => {
    const lane = storyRingSpots(player.x, player.y, STORY_GUNMAN_RING_RADII).find(spot => !boxHits(spot.x, spot.y, 160, 60));
    const car = makeParked(lane.x - (${ahead}), lane.y, 0), gunman = makePed(lane.x, lane.y, 'civ'), realBoxHits = boxHits;
    car.speed = ${speed}; car.storyDrive = { mode: '${mode}' };
    const clear = car.h / 2 + gunman.r, start = ${across} === null ? clear + 1 : ${across};
    gunman.y += start; gunman.storyHome = { x: gunman.x, y: gunman.y }; peds.push(gunman);
    if (${walled}) boxHits = () => true;
    let inBody = 0, startsAhead = null;
    for (let travelled = 0; travelled < 220; travelled += car.speed) {
      car.x += car.speed;
      const before = gunman.y;
      storyRunOverAtTheWheel(car);
      if (startsAhead === null && gunman.y !== before) startsAhead = gunman.x - car.x;
      if (${CENTRE_IN_BODY}(car, gunman)) inBody++;
    }
    boxHits = realBoxHits; peds.splice(peds.indexOf(gunman), 1);
    return { inBody, startsAhead, ko: !!gunman.ko, moved: gunman.y - lane.y - start, offset: gunman.y - lane.y, clear };
  })()`);
  const sides = [4, -4].map(across => driveAt({ across }));
  ok(sides.every(run => run.inBody === 0 && !run.ko), `the car passes and his centre is never in its body (${sides.map(run => run.inBody)})`);
  ok(sides[0].offset >= sides[0].clear && sides[1].offset <= -sides[1].clear, 'he clears the lane on the side he was nearer to');
  const fast = driveAt({}), slower = driveAt({ speed: 2 });
  ok(slower.inBody === 0 && fast.startsAhead > slower.startsAhead, `the faster the car, the earlier he moves (${fast.startsAhead} and ${slower.startsAhead} px)`);
  ok(driveAt({ ahead: -40 }).moved === 0, 'a gunman behind the car does not move');
  ok(driveAt({ across: null }).moved === 0, 'a gunman beside the lane does not move');
  const walled = driveAt({ walled: true });
  ok(walled.moved === 0 && walled.inBody > 0 && !walled.ko, 'against a wall he stays and is still not knocked down');
  ok(driveAt({ speed: 1.5 }).moved === 0, 'a slow hunter moves nobody');
  const followed = driveAt({ mode: 'follow' });
  ok(followed.moved === 0 && followed.ko, 'a car that follows its road does not make him step aside');
}

console.log('5) mission 31, the car standing at the third envelope');
{
  const knockedByHunters = seed => {
    const sim = simBesideTheRoad(null, seed);
    sim.run(`var car = makeParked(player.x, player.y, 0); cars.push(car); seatTestPlayerIn(car);
      var home = { x: car.x, y: car.y, health: car.health };
      var hold = () => { car.x = player.x = home.x; car.y = player.y = home.y; car.angle = car.speed = 0; car.health = home.health; player.health = 100; downT = 0; };
      seedStreetLife();
      for (let step = 0; step < ${TEN_SECONDS}; step++) { hold(); update(); }`);
    sim.startMission([VOTE_ESCAPE]);
    return sim.run(`(() => {
      const gunmen = [...storyMission.stepState.gunmen], realRunOver = runOver;
      let knocked = 0, inBody = 0;
      runOver = (vehicle, byPlayer) => {
        const standing = gunmen.filter(gunman => !gunman.ko);
        realRunOver(vehicle, byPlayer);
        if (vehicle.storyDrive) knocked += standing.filter(gunman => gunman.ko).length;
      };
      for (let tick = 0; tick < ${TEN_SECONDS}; tick++) {
        hold(); update();
        inBody += storyMission.stepState.hunterCars.reduce((total, hunter) => total + gunmen.filter(gunman => ${CENTRE_IN_BODY}(hunter, gunman)).length, 0);
      }
      runOver = realRunOver;
      return { knocked, inBody, gunmen: gunmen.length, hunters: storyMission.stepState.hunterCars.length };
    })()`);
  };
  const runs = SEEDS.map(knockedByHunters);
  ok(runs.every(run => run.gunmen === 2 && run.hunters === 2), 'every run has two gunmen and two hunters');
  ok(runs.every(run => run.knocked === 0), `no gunman is knocked down by a hunter in 10 s (${runs.map(run => run.knocked)})`);
  ok(runs.every(run => run.inBody === 0), `no hunter drives through a standing gunman in 10 s (${runs.map(run => run.inBody)})`);
}

finish();
