import { createRequire } from 'node:module';
import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const SEARCH_STEP = STORY_MISSIONS.find(mission => mission.id === 22).steps[0];
const { ok, finish } = createChecker();

const HELPERS = `
  var left = () => storyMission.stepState.findsLeft.map(find => find.key).join();
  var lastEnd = () => storyEnds.length ? storyEnds.at(-1).outcome + ' ' + storyEnds.at(-1).reasonKey : null;
  function standAt(placeKey, offsetX = 0) { putPlayerAtPlace(placeKey, offsetX); player.health = 100; tickStory(); }
  function driveTo(placeKey, offsetX = 0) {
    const car = placeTestCar(placeKey);
    car.x += offsetX;
    seatTestPlayerIn(car);
    tickStory();
    player.car = null;
    cars.splice(cars.indexOf(car), 1);
  }
`;

const sim = createUiSim({ violence: false });
const { run } = sim;
run(HELPERS);

const startSearch = () => {
  sim.reset();
  sim.startMission([SEARCH_STEP]);
  run('tickStory()');
};

console.log("1) Milo's car is there from the start");
{
  startSearch();
  ok(run("storyVehicle('miloCar').x === STORY_PLACES.hideCar.x && storyVehicle('miloCar').color === '#3c7d7a'"), 'a teal car waits at its place');
  ok(run('left()') === 'car,dog,key' && run('storyMission.deadlineFrame') === null, 'three finds, no clock');
}

console.log('2) the finds in any order, on foot and driving');
{
  startSearch();
  run("standAt('hideDog', 61)");
  ok(run('left()') === 'car,dog,key', '61 px on foot is too far');
  run("standAt('hideDog', 59)");
  ok(run('left()') === 'car,key', '59 px on foot finds the dog');
  run("driveTo('hideKey', 61)");
  ok(run('left()') === 'car,key', '61 px driving is too far');
  run("driveTo('hideKey', 59)");
  ok(run('left()') === 'car', '59 px driving finds the key');
  run("standAt('hideCar')");
  ok(run('lastEnd()') === 'passed null', 'the third find completes the step');
  startSearch();
  run("standAt('hideKey'); standAt('hideCar')");
  ok(run('left()') === 'dog', 'another order works too');
  run("standAt('hideDog')");
  ok(run('lastEnd()') === 'passed null', 'and completes the step');
}

console.log('3) the target and the line');
{
  startSearch();
  run("standAt('searchCentre', 1000)");
  ok(run('storyMissionTarget() === STORY_PLACES.searchCentre'), 'from 1000 px the guide leads to the centre');
  ok(run('storyMissionLine()') === 'Go back to the search area. Found 0/3', 'and the line sends back');
  run("standAt('searchCentre', 999)");
  ok(run('storyMissionTarget()') === null, 'inside the area there is no target');
  run("standAt('phoneDog', -STORY_PHONE_TRIGGER_RADIUS)");
  ok(run('storyMissionTarget()') === null && run('storyMissionLine()') === 'Found 0/3. Warm, you are getting near', 'the phone of the mission is inside the area');
  run("standAt('searchCentre')");
  ok(run('storyMissionLine()') === 'Found 0/3. Cold, keep looking', 'at the centre everything is cold');
  run("standAt('hideKey', 100)");
  ok(run('storyMissionLine()') === 'Found 0/3. Hot, it is very close', 'the nearest find sets the hint');
}

console.log('4) the limits of the hints');
{
  startSearch();
  run("standAt('hideCar'); standAt('hideKey')");
  const HINTS = [[601, 'Cold, keep looking'], [600, 'Warm, you are getting near'], [250, 'Warm, you are getting near'], [249, 'Hot, it is very close']];
  for (const [distance, hint] of HINTS) {
    run(`standAt('hideDog', ${-distance})`);
    ok(run('storyMissionLine()') === `Found 2/3. ${hint}`, `${distance} px: ${run('storyMissionLine()')}`);
  }
}

console.log("5) Milo's car moved or destroyed blocks nothing");
for (const [label, change] of [['moved', "storyVehicle('miloCar').x += 4000"], ['destroyed', "explodeCar(storyVehicle('miloCar'))"]]) {
  startSearch();
  run(change);
  run("standAt('searchCentre')");
  ok(run('isStoryActive() && !storyNeededVehicleLost(storyMission)'), `${label}: the mission does not fail`);
  run("standAt('hideCar')");
  ok(run('left()') === 'dog,key', `${label}: its place still counts`);
}

console.log('6) all found while the car cannot arrive');
{
  sim.reset();
  run("var blocker = placeTestCar('hideCar'); blocker.driver = 'npc'");
  sim.startMission([SEARCH_STEP]);
  run("standAt('hideCar'); standAt('hideDog'); standAt('hideKey')");
  ok(run('isStoryActive() && left() === ""'), 'the step waits');
  ok(run('storyMissionLine()') === run("t('story.need.clearSpot')"), 'and asks to clear the spot');
  run("cars.splice(cars.indexOf(blocker), 1); tickStory()");
  ok(run('lastEnd()') === 'passed null', 'it ends when the spot is free');
  ok(run('cars.every(car => STORY_ENTITY_FLAGS.every(flag => !(flag in car)))'), 'no story flag stays on a car');
}

finish();
