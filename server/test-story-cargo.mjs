import { createChecker, createRuntimeSim } from './story-runtime-test-helpers.mjs';
import { loadCarEntry } from './story-ui-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run } = sim;

run(`
  function startTour() {
    resetStoryTest();
    startStoryMission(STORY_MISSIONS.find(def => def.id === 10));
    storyStopStep(storyMission); removeStoryPropPeople(storyMission); storyEnterStep(storyMission, 1);
    seatTestPlayerIn(placeTestCar('spawnPhone'));
  }
  function startFireworks() {
    resetStoryTest();
    const van = storyBuildVehicle('marketVan', STORY_PLACES.marketVan);
    cars.push(van); seatTestPlayerIn(van);
    startStoryMission(STORY_MISSIONS.find(def => def.id === 12), van);
    return van;
  }
  function passStoryTicks(count) {
    for (let spent = 0; spent < count && storyMission; spent++) { matchElapsedFrames++; tickStory(); }
  }
  function hitSeparately(count, impact) {
    for (let hit = 0; hit < count && storyMission; hit++) { storyVehicleImpact(player.car, impact); passStoryTicks(45); }
  }
  function lastFailure() { return storyEnds.length ? storyEnds.at(-1).reasonKey : null; }
  function startNightHaul() {
    resetStoryTest();
    startStoryMission(STORY_MISSIONS.find(def => def.id === 16));
    tickStory();
    const truck = storyVehicle('ferroTruck');
    seatTestPlayerIn(truck); tickStory();
    return truck;
  }
`);

const after = script => run(`(() => { ${script} })()`);
const tourHits = script => after(`startTour(); ${script}; return storyMission.hitCount;`);
const vanHits = script => after(`const van = startFireworks(); ${script}; return storyMission.hitCount;`);

console.log('1) one contact, one hit');
ok(tourHits('for (let i = 0; i < 10; i++) { storyVehicleImpact(player.car, 3); passStoryTicks(1); }') === 1, 'ten ticks of the same contact are one hit');
ok(tourHits('storyVehicleImpact(player.car, 3); passStoryTicks(44); storyVehicleImpact(player.car, 3)') === 1, 'a second contact 44 ticks later is the same hit');
ok(tourHits('storyVehicleImpact(player.car, 3); passStoryTicks(45); storyVehicleImpact(player.car, 3)') === 2, 'two contacts 45 ticks apart are two hits');

console.log('2) thresholds');
ok(tourHits('storyVehicleImpact(player.car, 1.5)') === 0, 'an impact of 1.5 is no hit in mission 10');
ok(tourHits('storyVehicleImpact(player.car, 1.6)') === 1, 'an impact of 1.6 is a hit in mission 10');
ok(vanHits('storyVehicleImpact(van, 1.9)') === 0, 'an impact of 1.9 is no hit in mission 12');
ok(vanHits('storyVehicleImpact(van, 2)') === 1, 'an impact of 2 is a hit in mission 12');

console.log('3) real contacts');
run(`
  function spotBeforeWall(halfBox) {
    for (let y = 9000; y < 12000; y += 8) for (let x = 6000; x < 8500; x++) {
      if (!boxHits(x, y, halfBox, halfBox) && boxHits(x + 2, y, halfBox, halfBox)) return { x, y };
    }
    return null;
  }
  function driveIntoWall(speedAtWall) {
    const car = player.car, spot = spotBeforeWall(car.colH);
    cars.length = 0; cars.push(car);
    Object.assign(car, spot, { angle: 0, speed: speedAtWall / 0.96 });
    updateDrive(car);
    return !!car.hitX;
  }
  function crashIntoParkedCar(speed) {
    const car = player.car;
    const other = makeParked(car.x + car.w - 2, car.y, 0);
    car.angle = 0; car.speed = speed;
    cars.length = 0; cars.push(car, other);
    resolveCarPair(car, other);
  }
`);
ok(after('startTour(); return driveIntoWall(3) && storyMission.hitCount === 1;'), 'a wall at speed 3 is a hit');
ok(after('startTour(); return driveIntoWall(2.5) && storyMission.hitCount === 0;'), 'a wall at speed 2.5 is no hit');
ok(tourHits('crashIntoParkedCar(3)') === 1, 'a crash with a car at 3 is a hit');
ok(tourHits('crashIntoParkedCar(1.5)') === 0, 'a touch of a car at 1.5 is no hit');

console.log('4) only the car of the step counts');
ok(vanHits("storyVehicleImpact(placeTestCar('spawnPhone'), 5)") === 0, 'a hit on another car is not counted');
ok(vanHits("seatTestPlayerIn(placeTestCar('spawnPhone')); storyVehicleImpact(player.car, 5)") === 0, 'a hit with another car of the player is not counted');
ok(vanHits('storyVehicleImpact(null, 5)') === 0, 'a hit without a car is not counted');
ok(tourHits("seatTestPlayerIn(placeTestCar('sal')); storyVehicleImpact(player.car, 5)") === 1, 'in mission 10 any car of the player counts');

console.log('5) too many hits');
ok(after('startTour(); hitSeparately(2, 3); return isStoryActive() && storyMission.hitCount === 2;'), 'mission 10 goes on after two hits');
ok(after('startTour(); hitSeparately(3, 3); return !isStoryActive() && lastFailure();') === 'story.fail.hits', 'the third hit fails mission 10');
ok(after('startFireworks(); hitSeparately(3, 3); return isStoryActive() && storyMission.hitCount === 3;'), 'mission 12 goes on after three hits');
ok(after('startFireworks(); hitSeparately(4, 3); return !isStoryActive() && lastFailure();') === 'story.fail.hits', 'the fourth hit fails mission 12');
ok(after('startTour(); storyMission.hitCount = 3; storyMission.deadlineFrame = 0; return storyFailureKey(storyMission);') === 'story.fail.hits', 'the hits are the reason before the time');
ok(after(`startFireworks(); storyMission.hitCount = 4; storyMission.step = { ...storyMission.step, maxDamage: 0.1 };
  player.car.health -= 60; return storyFailureKey(storyMission);`) === 'story.fail.damage', 'the damage is the reason before the hits');

console.log('6) no story, no effect');
ok(after("resetStoryTest(); seatTestPlayerIn(placeTestCar('spawnPhone')); storyVehicleImpact(player.car, 9); return !isStoryActive() && storyEnds.length === 0;"), 'an impact without a mission does nothing');
ok(tourHits('storyMission.step = { ...storyMission.step, hits: undefined }; storyVehicleImpact(player.car, 9)') === 0, 'a step without hits counts none');

console.log('7) the count over the steps');
const HITS = { impact: 2, allowed: 2 };
sim.reset();
sim.startMission([
  { type: 'reach', place: 'miloHouse', hits: HITS, line: 'story.firstRing.line1' },
  { type: 'reach', place: 'sal', hits: HITS, line: 'story.firstRing.line1' },
  { type: 'board', vehicle: 'taxi', place: 'taxiStand', line: 'story.firstRing.line1' },
  { type: 'reach', place: 'taxiDrop', vehicle: 'taxi', hits: HITS, line: 'story.firstRing.line1' },
]);
run("seatTestPlayerIn(placeTestCar('spawnPhone')); hitSeparately(2, 3)");
run("putPlayerAtPlace('miloHouse'); player.car.speed = 0; tickStory()");
ok(run('storyMission.stepIndex') === 1 && run('storyMission.hitCount') === 2, 'the count is kept in the next step');
run("putPlayerAtPlace('sal'); tickStory(); tickStory()");
run("seatTestPlayerIn(storyVehicle('taxi')); tickStory()");
ok(run('storyMission.stepIndex') === 3 && run('storyMission.hitCount') === 0, 'a completed board step brings the count back to 0');
run('storyVehicleImpact(player.car, 3)');
ok(run('storyMission.hitCount') === 1, 'the first contact with the new car counts at once');

console.log('8) the line');
run('startTour()');
ok(run('storyMissionLine()') === 'Drive Qiu to the tea house. Hits 0/2', 'the line shows the hits');
run('storyVehicleImpact(player.car, 3); passStoryTicks(119)');
ok(run('storyMissionLine()') === run("t('story.fiveOClock.lineHit')"), 'Qiu complains for 120 ticks after a hit');
run('passStoryTicks(1)');
ok(run('storyMissionLine()') === 'Drive Qiu to the tea house. Hits 1/2', 'then the line shows the new count');
run('startFireworks(); storyVehicleImpact(player.car, 3)');
ok(run('storyMissionLine()') === 'Drive the van to the drop. Hits 1/3', 'mission 12 shows the count and no complaint');
const lineWithAllowed = allowed => after(`startTour(); storyMission.step = { ...storyMission.step, hits: { impact: 2, allowed: ${allowed} } };
  return storyMissionLine();`);
ok(lineWithAllowed(0) === 'Drive Qiu to the tea house', 'with no hit allowed the line shows no count');
ok(lineWithAllowed(2) === 'Drive Qiu to the tea house. Hits 0/2', 'with two hits allowed the line shows the count');

console.log('9) the cargo of the truck');
const cargoLeft = script => after(`const truck = startNightHaul(); ${script}; return storyMission.stepState.cargoPercent ?? 100;`);
ok(cargoLeft('') === 100, 'the cargo starts at 100');
ok(cargoLeft('storyVehicleImpact(truck, 2.4)') === 100, 'an impact of 2.4 costs nothing');
ok(cargoLeft('storyVehicleImpact(truck, 5)') === 85, 'an impact of 5 costs 15%');
ok(cargoLeft('for (let i = 0; i < 20; i++) storyVehicleImpact(truck, 9)') === 0, 'the cargo never goes below 0');
ok(cargoLeft("storyVehicleImpact(placeTestCar('spawnPhone'), 9)") === 100, 'a hit on another car costs nothing');
ok(cargoLeft("seatTestPlayerIn(placeTestCar('spawnPhone')); storyVehicleImpact(player.car, 9)") === 100, 'a hit with another car of the player costs nothing');
ok(tourHits('storyVehicleImpact(player.car, 9)') === 1 && run('storyMission.stepState.cargoPercent') === undefined, 'a step without cargo keeps none');
ok(after('const truck = startNightHaul(); storyVehicleImpact(truck, 5); return storyMissionLine();') === 'Take the cargo to the depot. Cargo 85%', 'the line shows the cargo');
ok(after('startNightHaul(); storyMission.stepState.cargoPercent = 84.9; return storyMissionLine();').endsWith('Cargo 84%'), 'the percentage is rounded down');
ok(after('const truck = startNightHaul(); storyMission.stepState.cargoPercent = 75; storyVehicleImpact(truck, 5); tickStory(); return isStoryActive() && storyMission.stepState.cargoPercent === 60;'), 'exactly 60% does not fail');
ok(after('const truck = startNightHaul(); storyMission.stepState.cargoPercent = 74.9; storyVehicleImpact(truck, 5); tickStory(); return !isStoryActive() && lastFailure();') === 'story.fail.cargo', 'under 60% fails');
ok(after(`startNightHaul(); storyMission.stepState.cargoPercent = 0; storyMission.deadlineFrame = 0;
  return storyFailureKey(storyMission);`) === 'story.fail.cargo', 'the cargo is the reason before the time');
ok(after(`startNightHaul(); storyMission.stepState.cargoPercent = 0; storyMission.step = { ...storyMission.step, hits: { impact: 2, allowed: 0 } };
  storyMission.hitCount = 1; return storyFailureKey(storyMission);`) === 'story.fail.hits', 'the hits are the reason before the cargo');

console.log('10) the trucker job stays out of the story');
loadCarEntry(sim);
const TRUCKER_STATE = 'JSON.stringify(trucker)';
const truckerStarted = "(trucker.phase !== 'idle' || trucker.waitCd > 0)";
run('startNightHaul()');
const truckerBefore = run(TRUCKER_STATE);
ok(run('driveIntoWall(5) && storyMission.stepState.cargoPercent < 100'), 'a real wall costs cargo');
ok(run(TRUCKER_STATE) === truckerBefore, 'the story impact leaves the trucker state as it was');
run('startNightHaul(); missionsOn = true; armMissionForCar(40)');
sim.tick(200);
ok(run(`isStoryActive() && player.car === storyVehicle('ferroTruck') && !${truckerStarted}`), 'no trucker job starts during the mission');
run("endStoryMission('passed')");
ok(run("missionsOn && player.car && player.car.storyVehicleKey === 'ferroTruck'"), 'after the mission the player is still in the truck with jobs on');
sim.tick(500);
ok(!run(truckerStarted), 'no trucker job starts after the mission');
ok(after(`player.car.isFreight = true; armMissionForCar(40); return ${truckerStarted};`), 'the same checks see a job on a freight lorry');

finish();
