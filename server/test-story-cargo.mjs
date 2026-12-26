import { createChecker, createRuntimeSim } from './story-runtime-test-helpers.mjs';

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

finish();
