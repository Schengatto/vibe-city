import { createChecker, createRuntimeSim } from './story-runtime-test-helpers.mjs';

const { ok, finish } = createChecker();

const BURN_HELPERS = `
  var van = null;
  var startEvidence = () => {
    resetStoryTest();
    player.health = 100; player.armor = 0; player.spawnProtT = 0; player.hurtCd = 0;
    putPlayerAtPlace('phoneEvidence');
    startStoryMission(STORY_MISSIONS.find(def => def.key === 'lostEvidence'));
    tickStory();
    van = storyVehicle('evidenceVan');
  };
  var parkVan = (shift = 0) => {
    Object.assign(van, { x: STORY_PLACES.burnLot.x + shift, y: STORY_PLACES.burnLot.y, speed: 0 });
    if (player.car === van) { player.x = van.x; player.y = van.y; }
  };
  var reachLot = () => { seatTestPlayerIn(van); tickStory(); parkVan(); tickStory(); };
  var stepOut = distance => {
    player.car = null; van.driver = null; van.role = 'parked';
    player.x = van.x + distance; player.y = van.y;
  };
  var leaveTheVan = distance => { stepOut(distance); tickStory(); };
  var lightVan = () => { startEvidence(); van.health = 80; van.smoking = false; reachLot(); leaveTheVan(100); };
  var burnTicks = count => {
    let spent = 0;
    for (; spent < count && cars.includes(van); spent++) { matchElapsedFrames++; tickStory(); updateBurningCars(); }
    return spent;
  };
  var playUntilTheVanIsGone = () => {
    for (let spent = 0; spent < 300 && cars.includes(van); spent++) update();
    update();
  };
  var isOnStep = index => !!storyMission && storyMission.stepIndex === index;
  var endReason = () => (isStoryActive() ? null : storyEnds.at(-1).reasonKey);
  var isTargetTheVan = () => storyMissionTarget() === van;
  var isTargetTheLot = () => storyMissionTarget() === STORY_PLACES.burnLot;
`;

const ENDS = {
  failed: 'downT = 1; tickStory(); downT = 0',
  left: "endStoryMission('abandoned', 'story.fail.abandoned')",
  quit: 'quitStory()',
};

function checkLighting(run) {
  console.log('1) when the van is lit');
  run('startEvidence(); van.health = 80; reachLot()');
  ok(run("isOnStep(2) && storyMission.step.type === 'burnCar'"), 'the lot leads to the burn step');
  run('tickStory()');
  ok(run('!van.burning'), 'not with the player in the van');
  run('leaveTheVan(99)');
  ok(run('!van.burning && van.health === 80'), 'not at 99 px');
  run("var ride = placeTestCar('burnLot'); ride.x += 400; seatTestPlayerIn(ride); tickStory()");
  ok(run('!van.burning'), 'not with the player in another car');
  run("player.car = null; stepOut(100); van.driver = 'someone'; tickStory()");
  ok(run('!van.burning'), 'not with somebody in the van');
  run('parkVan(251); leaveTheVan(100)');
  ok(run('!van.burning'), 'not with the van 251 px from the lot');
  run('parkVan(250); leaveTheVan(100)');
  ok(run('van.burning && van.health === 25'), 'at 250 px of the lot and 100 px of the player it burns from 25 health');
  run('startEvidence(); van.health = 10; reachLot(); leaveTheVan(100)');
  ok(run('van.burning && van.health === 10'), 'a weaker van keeps its health');
}

function checkExplosion(run) {
  console.log('2) the end of the van');
  run('lightVan()');
  const ticks = run('burnTicks(300)');
  ok(run('!cars.includes(van) && van.exploded'), `it explodes in ${ticks} ticks`);
  ok(run('player.health') === 100, 'the player at 100 px loses no health');
  run('tickStory()');
  ok(run('isOnStep(3)'), 'and the step is done');
  run('startEvidence(); seatTestPlayerIn(van); tickStory(); explodeCar(van); tickStory()');
  ok(run('endReason()') === 'story.fail.vehicle', `a van lost on the way fails the mission (${run('endReason()')})`);
  run('lightVan(); burnTicks(20); van.burning = false; tickStory()');
  ok(run('van.burning'), 'put out, it burns again');
  run('lightVan(); seatTestPlayerIn(van); parkVan(251); leaveTheVan(10); burnTicks(300); tickStory()');
  ok(run('!cars.includes(van) && isOnStep(3)'), 'driven away while burning and left there it still ends the step');
  run('startEvidence(); reachLot(); cars.splice(cars.indexOf(van), 1); tickStory()');
  ok(run('!van.exploded && isOnStep(3)'), 'a van gone without an explosion ends the step too');
}

function checkEnds(run) {
  console.log('3) the mission ends while the van burns');
  for (const [name, end] of Object.entries(ENDS)) {
    run('lightVan(); burnTicks(50); van.burning = false; tickStory(); burnTicks(50); van.smoking = true');
    run(end);
    ok(run('!isStoryActive() && !van.burning && !van.storyOwned'), `${name}: the van does not burn`);
    ok(run('van.health === 80 && van.smoking === false'), `${name}: it has its old health and smoking (${run('van.health')})`);
    run('for (let spent = 0; spent < 600; spent++) updateBurningCars()');
    ok(run('cars.includes(van) && !van.exploded'), `${name}: it does not explode in the next 600 ticks`);
  }
  run('startEvidence(); reachLot(); van.health = 20; igniteCar(van); leaveTheVan(100); quitStory()');
  ok(run('van.burning'), 'a fire the step did not light stays');
}

function checkPlayerInside(run) {
  console.log('4) the player inside the van when it explodes');
  run('lightVan(); seatTestPlayerIn(van); playUntilTheVanIsGone()');
  ok(run('downT === 0 && player.health < 100 && !player.car'), `he survives with ${run('player.health')} health`);
  ok(run('isOnStep(3)'), 'and the step is done');
  run('lightVan(); seatTestPlayerIn(van); player.health = 20; playUntilTheVanIsGone()');
  ok(run('endReason()') === 'story.fail.down', `going down fails the mission (${run('endReason()')})`);
}

function checkTargetAndLine(run) {
  console.log('5) target and line');
  const shows = (line, isTarget, label) => {
    const shown = run('storyMissionLine()');
    ok(shown === line && run(isTarget), `${label}: "${shown}"`);
  };
  run('startEvidence(); reachLot()');
  shows('Leave the van and step back', 'isTargetTheLot()', 'driving at the lot');
  run('parkVan(251)');
  shows('Bring the van back to the lot', 'isTargetTheLot()', 'driving away from the lot');
  run('stepOut(100)');
  shows('Bring the van back to the lot', 'isTargetTheVan()', 'on foot with the van away');
  run('parkVan(); stepOut(99)');
  shows('Leave the van and step back', 'isTargetTheVan()', 'on foot too close');
  run('stepOut(100)');
  shows('Burn the van', 'isTargetTheVan()', 'far enough before the fire');
  run('tickStory()');
  shows('Wait for the van to blow up', 'isTargetTheVan()', 'burning');
  run('stepOut(99)');
  shows('Leave the van and step back', 'isTargetTheVan()', 'burning and too close');
  run('parkVan(251); stepOut(100)');
  shows('Wait for the van to blow up', 'isTargetTheVan()', 'burning away from the lot');
}

function checkOtherCar(run) {
  console.log('6) the player in another car at the lot');
  run("startEvidence(); reachLot(); stepOut(160); var ride = placeTestCar('burnLot'); ride.x = van.x + 160; seatTestPlayerIn(ride); tickStory()");
  ok(run('storyMissionLine()') === 'Leave the van and step back', `160 px from the van: "${run('storyMissionLine()')}"`);
  run('for (let spent = 0; spent < 60; spent++) tickStory()');
  ok(run('!van.burning'), 'nothing burns in 60 ticks');
  run("player.car = null; ride.driver = null; ride.role = 'parked'; tickStory()");
  ok(run('van.burning && dist(player.x, player.y, van.x, van.y) >= 100'), 'out of the car it burns');
}

for (const violence of [true, false]) {
  console.log(`violence ${violence ? 'on' : 'off'}`);
  const sim = createRuntimeSim({ violence, police: false });
  sim.run(BURN_HELPERS);
  checkLighting(sim.run);
  checkExplosion(sim.run);
  checkEnds(sim.run);
  checkPlayerInside(sim.run);
  checkTargetAndLine(sim.run);
  checkOtherCar(sim.run);
}

finish();
