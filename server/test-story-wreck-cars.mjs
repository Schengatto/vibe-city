import { createRequire } from 'node:module';
import { createChecker, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
import { RAM_DRIVER } from './story-wreck-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const WRECK_STEP = STORY_MISSIONS.find(mission => mission.id === 23).steps[0];
const GANG_CARS = WRECK_STEP.vehicles;
const MAX_RAMS = 6;
const { ok, finish } = createChecker();

const HELPERS = `
  var gang = {};
  var wrecked = () => storyMission.stepState.wrecked.join();
  var lastEnd = () => storyEnds.length ? storyEnds.at(-1).outcome + ' ' + storyEnds.at(-1).reasonKey : null;
  var flagsLeft = () => Object.values(gang).flatMap(car => STORY_ENTITY_FLAGS.filter(flag => flag in car)).join();
  function standAt(placeKey, offsetX = 0) { putPlayerAtPlace(placeKey, offsetX); player.health = 100; tickStory(); }
  function setGangHealth(key, health) { gang[key].health = health; tickStory(); }
`;

const sim = createUiSim({ violence: false });
const { run } = sim;
run(HELPERS + RAM_DRIVER);

const startWreck = () => {
  sim.reset();
  sim.startMission([WRECK_STEP, SAY_IRIS]);
  run(`tickStory(); gang = Object.fromEntries(${JSON.stringify(GANG_CARS)}.map(key => [key, storyVehicle(key)]))`);
};

console.log('1) the four cars and the clock');
{
  startWreck();
  ok(run(`Object.values(gang).every(car => car && car.storyWreckable === true && car.role === 'parked' && car.health === 40)`), 'four parked cars wait, each can be wrecked');
  ok(run(`Object.entries(gang).every(([key, car]) => car.x === STORY_PLACES[key].x && car.y === STORY_PLACES[key].y && car.color === '#6a2fa0')`), 'each at its own place, in purple');
  ok(run('storyMission.deadlineFrame - matchElapsedFrames') === 96 * 60, 'the deadline is 96 seconds after the start');
  ok(run('storyMissionLine()') === 'Ram the purple cars. Wrecked 0/4', 'the line counts the wrecks');
  run('matchElapsedFrames = storyMission.deadlineFrame - 1; tickStory()');
  ok(run('isStoryActive()'), 'one tick before the limit the mission is on');
  run('matchElapsedFrames++; tickStory()');
  ok(run('lastEnd()') === 'failed story.fail.time', 'time over fails the mission');
  ok(run('flagsLeft()') === '', 'no flag stays on the cars after a failure');
}

console.log('2) real ramming with violence off');
{
  startWreck();
  run("seatTestPlayerIn(placeTestCar('spawnPhone'))");
  const healthBefore = run('player.car.health');
  const ramsPerCar = [];
  for (const key of GANG_CARS) {
    let rams = 0;
    while (rams < MAX_RAMS && run(`storyMission.stepIndex === 0 && !storyMission.stepState.wrecked.includes('${key}')`)) {
      run(`ramCar(gang.${key}); tickStory()`);
      rams++;
    }
    ramsPerCar.push(rams);
    ok(run(`storyMission.stepIndex > 0 || storyMission.stepState.wrecked.includes('${key}')`), `${key} is wrecked by ${rams} rams`);
    ok(run('!!player.car && player.car.health') === healthBefore, `the player's car loses no health (${run('player.car && player.car.health')})`);
  }
  console.log(`  measured: rams ${ramsPerCar.join()}, player car health ${run('player.car.health')} of ${healthBefore}`);
  ok(run('storyMission.stepIndex') === 1, 'with four wrecks the step is over');
  ok(run('Object.values(gang).every(car => !car.storyWreckable)'), 'a wrecked car cannot be wrecked again');
  run("endStoryMission('passed')");
  ok(run('flagsLeft()') === '', 'no flag stays on the cars after the mission passed');
}

console.log('3) a normal parked car takes no damage from the same ram');
{
  sim.reset();
  run("seatTestPlayerIn(placeTestCar('spawnPhone')); var bystander = placeTestCar('gangCarOne')");
  const damage = run('ramCar(bystander)');
  ok(run('bystander.playerHitFrame !== undefined'), 'the ram reaches the car');
  ok(damage === 0 && run('bystander.health') === 100, 'its health stays whole');
  run('bystander.storyWreckable = true');
  ok(run('ramCar(bystander)') > 0, 'the same ram hurts it once it can be wrecked');
}

console.log('4) what counts as a wreck');
{
  startWreck();
  run("setGangHealth('gangCarOne', 26)");
  ok(run('wrecked()') === '' && run('gang.gangCarOne.storyWreckable'), '26 health is not a wreck');
  run("setGangHealth('gangCarOne', 25)");
  ok(run('wrecked()') === 'gangCarOne', '25 health is');
  ok(run('!("storyWreckable" in gang.gangCarOne)'), 'the wreck loses its flag');
  run("setGangHealth('gangCarOne', 100)");
  ok(run('wrecked()') === 'gangCarOne', 'and counts for good');
  run('gang.gangCarTwo.burning = true; tickStory()');
  ok(run('wrecked()') === 'gangCarOne,gangCarTwo', 'a burning car counts');
  run('explodeCar(gang.gangCarThree); tickStory()');
  ok(run('wrecked()') === 'gangCarOne,gangCarTwo,gangCarThree', 'an exploded car counts');
  ok(run('isStoryActive() && !storyNeededVehicleLost(storyMission)'), 'a lost gang car is never a lost vehicle');
  ok(run('storyMissionLine()') === 'Ram the purple cars. Wrecked 3/4', 'the line counts three');
  run('cars.splice(cars.indexOf(gang.gangCarFour), 1); tickStory()');
  ok(run('storyMission.stepIndex') === 1, 'a car that is gone counts and the step ends');
}

console.log('5) the target is the nearest car left');
{
  startWreck();
  run("standAt('gangCarThree', 200)");
  ok(run('storyMissionTarget() === gang.gangCarThree'), 'the car at hand');
  run("setGangHealth('gangCarThree', 25)");
  ok(run('storyMissionTarget() === gang.gangCarFour'), 'once it is a wreck, the nearest of the others');
  run("standAt('gangCarOne', 200)");
  ok(run('storyMissionTarget() === gang.gangCarOne'), 'and it changes with the place of the player');
  startWreck();
  run('seatTestPlayerIn(gang.gangCarThree); tickStory()');
  ok(run('storyMissionTarget() === gang.gangCarFour'), 'the gang car the player drives is not the target');
  run("['gangCarOne', 'gangCarTwo', 'gangCarFour'].forEach(key => setGangHealth(key, 25))");
  ok(run('player.car === gang.gangCarThree && storyMissionTarget() === gang.gangCarThree'), 'until it is the last one left');
}

console.log('6) a blocked spot');
{
  sim.reset();
  run("var blocker = placeTestCar('gangCarOne'); blocker.driver = 'npc'");
  sim.startMission([WRECK_STEP]);
  run("standAt('gangCarOne', 899)");
  ok(run('storyVehicle("gangCarOne")') === null && run('storyMissionLine()') === run("t('story.need.clearSpot')"), 'near a pending car the line asks to clear the spot');
  ok(run('storyMissionTarget() === STORY_PLACES.gangCarOne') && run('wrecked()') === '', 'the target is its place and it is no wreck');
  run("putPlayerAtPlace('gangCarOne', 900)");
  ok(run('storyMissionLine()') === 'Ram the purple cars. Wrecked 0/4', 'at 900 px the usual line is back');
  run('cars.splice(cars.indexOf(blocker), 1); tickStory()');
  ok(run('!!storyVehicle("gangCarOne")?.storyWreckable'), 'the car arrives when the spot is free');
}

finish();
