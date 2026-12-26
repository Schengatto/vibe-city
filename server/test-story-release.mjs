import { createChecker, createRuntimeSim } from './story-runtime-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run } = sim;
const WITH_ALL_PROPS = {
  type: 'reach', place: 'miloHouse', line: 'story.firstRing.line1',
  props: { person: { who: 'wounded', place: 'woundedMan' }, vehicle: { vehicle: 'taxi', place: 'taxiStand' }, fires: ['fireOne', 'fireTwo'] },
};

const ENDINGS = {
  passed: "endStoryMission('passed')",
  failed: "endStoryMission('failed', 'story.fail.time')",
  abandoned: "endStoryMission('abandoned')",
  quit: 'quitStory()',
};

const BUILD_CASE = `
  rel = {};
  rel.farPerson = peds.find(p => p.storyOwned);
  rel.spawnedTaxi = storyVehicle('taxi');
  rel.farCar = makeParked(player.x + 5000, player.y, 0);
  rel.farCar.storyOwned = true; cars.push(rel.farCar); storyMission.actors.cars.push(rel.farCar);
  rel.drivenCar = makeParked(STORY_PLACES.taxiStand.x + 150, STORY_PLACES.taxiStand.y, 0);
  rel.drivenCar.storyOwned = true; cars.push(rel.drivenCar); storyMission.actors.cars.push(rel.drivenCar);
  seatTestPlayerIn(rel.drivenCar);
  rel.nearPerson = spawnStoryPerson('wounded', 'fireOne');
  rel.nearPerson.x = player.x + 50; rel.nearPerson.y = player.y + 50;
`;

for (const [outcome, ending] of Object.entries(ENDINGS)) {
  console.log(`release after ${outcome}`);
  sim.reset();
  sim.startMission([WITH_ALL_PROPS]);
  run('rel = null; peds.filter(p => p.storyOwned).forEach(p => { p.x = 99999; })');
  run(BUILD_CASE);
  run(ending);
  ok(run('liveStoryEntities().length') === 0, `${outcome}: nothing with storyOwned is left`);
  ok(run("cars.includes(rel.spawnedTaxi) && rel.spawnedTaxi.role === 'parked' && rel.spawnedTaxi.speed === 0"), `${outcome}: the near car stays parked`);
  ok(run('!cars.includes(rel.farCar)'), `${outcome}: the far car is removed`);
  ok(run("cars.includes(rel.drivenCar) && rel.drivenCar.driver === 'player' && player.car === rel.drivenCar && !rel.drivenCar.storyOwned"), `${outcome}: the car the player drives stays driven`);
  ok(run("peds.includes(rel.nearPerson) && rel.nearPerson.role === 'civ'"), `${outcome}: the near person becomes a civilian`);
  ok(run('!peds.includes(rel.farPerson)'), `${outcome}: the far person is removed`);
  ok(run('fires.length') === 0, `${outcome}: the fires are removed`);
}

finish();
