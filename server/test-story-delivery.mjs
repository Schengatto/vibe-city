import { createChecker, createRuntimeSim } from './story-runtime-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run } = sim;

run(`
  function startMission(id) {
    resetStoryTest();
    startStoryMission(STORY_MISSIONS.find(def => def.id === id));
  }
  function leaveTestCar() {
    if (!player.car) return;
    player.car.driver = null; player.car.role = 'parked'; player.car = null;
  }
  function boardStoryCar() {
    tickStory();
    const car = storyVehicle(storyMission.step.vehicle);
    leaveTestCar(); seatTestPlayerIn(car); tickStory();
    return car;
  }
  function parkStoryCarAt(car, placeKey, offsetX = 0) {
    putPlayerAtPlace(placeKey, offsetX);
    car.x = player.x; car.y = player.y; car.speed = 0;
  }
  function deliverStoryCar() {
    const car = player.car;
    parkStoryCarAt(car, 'ferroYard'); tickStory();
    return car;
  }
  function deliverFirstCar() {
    startMission(17);
    boardStoryCar();
    return deliverStoryCar();
  }
  function storyFlagsOf(entity) { return STORY_ENTITY_FLAGS.filter(flag => flag in entity); }
`);

const after = script => run(`(() => { ${script} })()`);

console.log('1) each car of mission 17 has its own hits');
ok(after(`startMission(17); const car = boardStoryCar();
  for (let i = 0; i < 2; i++) { storyVehicleImpact(car, 3); matchElapsedFrames += 45; }
  return isStoryActive() && storyMission.hitCount === 2;`), 'the first car takes two hits');
run('deliverStoryCar()');
ok(run('boardStoryCar(); storyMission.stepIndex === 3 && storyMission.hitCount === 0'), 'the second car starts with no hits');
ok(after(`for (let i = 0; i < 2; i++) { storyVehicleImpact(player.car, 3); matchElapsedFrames += 45; }
  tickStory(); return isStoryActive() && storyMission.hitCount === 2;`), 'the second car takes two hits too');
ok(after('storyVehicleImpact(player.car, 3); tickStory(); return !isStoryActive() && storyEnds.at(-1).reasonKey;') === 'story.fail.hits', 'the third hit fails');

console.log('2) a delivered car is not needed any more');
ok(after(`const car = deliverFirstCar(); car.exploded = true; tickStory(); return isStoryActive() && cars.includes(car);`), 'a delivered car that explodes does not fail the mission');
ok(after('boardStoryCar(); tickStory(); return isStoryActive() && storyMission.stepIndex === 3;'), 'and the second car can be boarded');
ok(after(`startMission(17); const car = boardStoryCar(); car.exploded = true; tickStory();
  return !isStoryActive() && storyEnds.at(-1).reasonKey;`) === 'story.fail.vehicle', 'a car not yet delivered is still needed');

console.log('3) the yard is empty for the next car');
run('var first = deliverFirstCar(); tickStory()');
ok(run("cars.includes(first) && storyVehicle('orderIndustrial') === first"), 'the first car waits at the yard until the next one is boarded');
run('var second = boardStoryCar()');
ok(run('!cars.includes(first) && !storyMission.actors.cars.includes(first)'), 'when the second car is boarded the first is gone');
ok(run("storyVehicle('orderIndustrial') === null && storyVehicle('orderResidential') === second"), 'the mission holds only the second car');

console.log('4) a delivered car the player drove on stays in the street');
run("var driven = deliverFirstCar(); tickStory(); parkStoryCarAt(driven, 'targetResidential', 300); boardStoryCar()");
ok(run("cars.includes(driven) && driven.role === 'parked' && driven.driver === null && driven.speed === 0"), 'it is a parked car');
ok(run('storyFlagsOf(driven).length === 0 && !storyMission.actors.cars.includes(driven)'), 'it has no story flag of the mission');
ok(run("!Object.values(storyMission.vehicles).includes(driven)"), 'the mission does not hold it');

console.log('5) boarding releases no car in the missions of act 1');
for (const id of [4, 5, 8]) {
  run(`startMission(${id}); var boarded = boardStoryCar()`);
  ok(run('storyMission.stepIndex === 1 && cars.includes(boarded) && boarded.storyOwned === true'), `mission ${id}: the boarded car is still of the story`);
  ok(run("storyMission.actors.cars.includes(boarded) && storyVehicle(storyMission.def.steps[0].vehicle) === boarded"), `mission ${id}: the mission still holds it`);
}

finish();
