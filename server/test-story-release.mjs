import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createChecker, createRuntimeSim } from './story-runtime-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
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

run(`
  var flagsLeftOn = entities => [...new Set(entities.flatMap(entity => STORY_ENTITY_FLAGS.filter(flag => flag in entity)))].join();
  var allFlags = () => ({
    ...Object.fromEntries(STORY_ENTITY_FLAGS.map(flag => [flag, true])),
    storyHome: { x: 0, y: 0 }, storyDrive: { ownDrive: { top: 7 } },
  });
  function enterRealStep(missionId, stepIndex) {
    const def = STORY_MISSIONS.find(mission => mission.id === missionId);
    putPlayerAtPlace(def.trigger.place, -300);
    let triggerCar = null;
    if (def.trigger.type === 'car') {
      triggerCar = storyBuildVehicle(def.trigger.vehicle, storyPlace(def.trigger.place));
      cars.push(triggerCar); seatTestPlayerIn(triggerCar);
    }
    startStoryMission(def, triggerCar);
    for (let index = 1; index <= stepIndex; index++) {
      storyStopStep(storyMission); removeStoryPropPeople(storyMission); storyEnterStep(storyMission, index);
    }
  }
`);

for (const mission of STORY_MISSIONS.filter(({ act }) => act === 2)) {
  mission.steps.forEach((step, stepIndex) => {
    console.log(`mission ${mission.id}, step ${stepIndex + 1} (${step.type})`);
    for (const [outcome, ending] of Object.entries(ENDINGS)) {
      sim.reset();
      run(`enterRealStep(${mission.id}, ${stepIndex})`);
      sim.tick(60);
      ok(run('isStoryActive() && storyMission.stepIndex') === stepIndex, `${outcome}: the step is still on after 60 ticks`);
      run('var actorsBefore = [...storyMission.actors.cars, ...storyMission.actors.people]');
      run(ending);
      ok(run('flagsLeftOn([...cars, ...peds, ...actorsBefore])') === '', `${outcome}: no car or person keeps a story flag`);
    }
  });
}

console.log('a car with every flag and the player at the wheel');
for (const [outcome, ending] of Object.entries(ENDINGS)) {
  sim.reset();
  sim.startMission([WITH_ALL_PROPS]);
  run("var flagged = placeTestCar('spawnPhone'); storyTrack('cars', flagged); seatTestPlayerIn(flagged)");
  run('Object.assign(flagged, allFlags(), { health: CAR_STANDARD_HEALTH * 3 })');
  run(ending);
  ok(run('flagsLeftOn([flagged])') === '', `${outcome}: the driven car has no flag left`);
  ok(run("player.car === flagged && flagged.driver === 'player' && cars.includes(flagged)"), `${outcome}: the player still drives it`);
  ok(run('flagged.health === CAR_STANDARD_HEALTH && flagged.top === 7'), `${outcome}: the armour is gone and the car drives as before`);
}

console.log('armoured cars and drivers');
{
  sim.reset();
  sim.startMission([WITH_ALL_PROPS]);
  run("var parkedOne = placeTestCar('spawnPhone'); storyTrack('cars', parkedOne); parkedOne.x += 100; parkedOne.driver = 'npc'");
  run('parkedOne.storyArmored = true; parkedOne.health = 30');
  run("endStoryMission('passed')");
  ok(run('parkedOne.health') === 30, 'a damaged armoured car is not repaired');
  ok(run("parkedOne.driver === null && parkedOne.role === 'parked' && cars.includes(parkedOne)"), 'a car left in the street has no driver');
}

console.log('an attacker released while the mission goes on');
{
  sim.reset();
  sim.startMission([WITH_ALL_PROPS]);
  run(`var attacker = makeCrook(player.x + 80, player.y, STORY_GUNMAN_RULES, true); peds.push(attacker);
    storyTrack('people', attacker); attacker.storyAssault = { wave: 0 };`);
  ok(run('attacker.armed') === true, 'the attacker is armed');
  run("releaseStoryActorNow('people', attacker)");
  ok(run("attacker.role === 'civ' && attacker.armed === false && peds.includes(attacker)"), 'the released attacker is an unarmed civilian');
  ok(run('flagsLeftOn([attacker])') === '' && run('!storyMission.actors.people.includes(attacker)') && run('isStoryActive()'), 'he has no flag, is no actor any more, and the mission goes on');
}

console.log('every flag written in the story code is known');
{
  const storyFolder = new URL('../js/story/', import.meta.url);
  const written = fs.readdirSync(storyFolder).flatMap(file =>
    [...fs.readFileSync(new URL(file, storyFolder), 'utf8').matchAll(/\.(story[A-Z]\w*)\s*=(?![=>])/g)].map(([, flag]) => flag));
  const known = [...run('STORY_ENTITY_FLAGS'), 'storyVehicleKey'];
  const unknown = [...new Set(written)].filter(flag => !known.includes(flag));
  ok(written.length > 0 && !unknown.length, `every flag is in STORY_ENTITY_FLAGS ${unknown}`);
}

finish();
