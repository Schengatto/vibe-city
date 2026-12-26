import { createChecker, createRuntimeSim, REACH_MILO, SAY_IRIS } from './story-runtime-test-helpers.mjs';
const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run, tick } = sim;
const reachStep = extra => ({ type: 'reach', place: 'miloHouse', line: 'story.firstRing.line1', ...extra });
const needLine = key => run(`t('story.need.${key}')`);
const missionLine = () => run('storyMissionLine()');

console.log('1) say lasts the typing time plus 120 ticks and hides the panel');
{
  sim.reset();
  sim.startMission([SAY_IRIS]);
  ok(run('storyMission.stepState.endFrame - matchElapsedFrames') === 120, 'with no panel the hold is 120 ticks');
  tick(119);
  ok(run('storyMission') !== null, 'still running after 119 ticks');
  tick(1);
  ok(run('storyMission') === null && run('storyEnds[0].outcome') === 'passed', 'passed on the 120th tick');

  run("globalThis.speechCalls = []; globalThis.hideCalls = 0; globalThis.showStorySpeech = (who, text) => { speechCalls.push([who, text]); return 1000; }; globalThis.hideStoryPanel = () => { hideCalls++; }");
  sim.reset();
  sim.startMission([SAY_IRIS]);
  ok(run('storyMission.stepState.endFrame - matchElapsedFrames') === 180, 'one second of typing adds 60 ticks');
  ok(run('speechCalls[0][0]') === 'iris' && run('speechCalls[0][1]') === run("t('story.firstRing.say3')"), 'the panel gets the speaker and the translated text');
  tick(180);
  ok(run('hideCalls') === 1, 'the panel is hidden once when the step ends');
  run('delete globalThis.showStorySpeech; delete globalThis.hideStoryPanel');
}

console.log('2) reach waits for a stopped player inside the radius');
{
  sim.reset();
  sim.startMission([reachStep({})]);
  run("putPlayerAtPlace('miloHouse', 300)");
  tick(1);
  ok(run('storyMission') !== null && missionLine() === run("t('story.firstRing.line1')"), 'far away the line is the objective');
  run("putPlayerAtPlace('miloHouse', 140)");
  tick(1);
  ok(run('storyMission') !== null, 'on foot 140 px away is outside the 40 px radius');
  run("putPlayerAtPlace('miloHouse', 39)");
  tick(1);
  ok(run('storyMission') === null && run('storyEnds[0].outcome') === 'passed', 'on foot 39 px away it completes');

  sim.reset();
  sim.startMission([reachStep({})]);
  run("seatTestPlayerIn(placeTestCar('miloHouse')); player.car.x += 140; player.car.speed = 0; player.x = player.car.x");
  tick(1);
  ok(run('storyEnds.length') === 1 && run('storyEnds[0].outcome') === 'passed', 'a driver 140 px away completes the 150 px radius');

  sim.reset();
  sim.startMission([reachStep({ onFoot: true })]);
  run("seatTestPlayerIn(placeTestCar('miloHouse')); player.car.x += 140; player.x = player.car.x");
  tick(1);
  ok(run('storyMission') !== null && missionLine() === needLine('foot'), 'a driver 140 px away on an onFoot step sees the foot line');

  sim.reset();
  sim.startMission([reachStep({ radius: 400, rolling: true })]);
  run("putPlayerAtPlace('miloHouse', 350)");
  run("seatTestPlayerIn(placeTestCar('miloHouse')); storyMission.def.steps[0].radius = 400");
  run('player.car.speed = 5');
  tick(1);
  ok(run('storyEnds.length') === 1, 'a rolling reach completes at speed within its own radius');
}

console.log('3) reach says what is missing');
{
  sim.reset();
  sim.startMission([reachStep({ vehicle: 'taxi' })], { vehicleKey: 'taxi', carPlace: 'taxiStand' });
  run("putPlayerAtPlace('miloHouse')");
  tick(1);
  ok(run('storyMission') !== null && missionLine() === needLine('vehicle'), 'on foot without the mission vehicle');
  run("seatTestPlayerIn(storyVehicle('taxi')); putPlayerAtPlace('miloHouse'); player.car.x = player.x; player.car.y = player.y; player.car.speed = 4");
  tick(1);
  ok(run('storyMission') !== null && missionLine() === needLine('stop'), 'in the vehicle but moving');
  run('player.car.speed = 0');
  tick(1);
  ok(run('storyEnds[0].outcome') === 'passed', 'stopped in the mission vehicle completes');

  sim.reset();
  sim.startMission([reachStep({ onFoot: true })]);
  run("seatTestPlayerIn(placeTestCar('miloHouse'))");
  tick(1);
  ok(run('storyMission') !== null && missionLine() === needLine('foot'), 'in a car when the step wants the player on foot');
  run("player.car.driver = null; player.car.role = 'parked'; player.car = null; putPlayerAtPlace('miloHouse', 60)");
  tick(1);
  ok(run('storyMission') !== null, 'on foot 60 px away is outside the 40 px radius');
  run("putPlayerAtPlace('miloHouse', 10)");
  tick(1);
  ok(run('storyEnds[0].outcome') === 'passed', 'on foot 10 px away completes');

  sim.reset();
  sim.startMission([reachStep({ notWanted: true })]);
  run("putPlayerAtPlace('miloHouse'); wanted = 1; wantedHeat = 1.5; crimeCd = 600");
  tick(1);
  ok(run('storyMission') !== null && missionLine() === needLine('calm'), 'wanted when the step forbids it');
  run('wanted = 0; wantedHeat = 0; crimeCd = 0');
  tick(1);
  ok(run('storyEnds[0].outcome') === 'passed', 'clean completes');
}

console.log('4) board spawns the vehicle and completes when the player drives it');
{
  sim.reset();
  run("placeTestCar('taxiStand').runVehicle = true");
  sim.startMission([{ type: 'board', vehicle: 'taxi', place: 'taxiStand', stars: 1, line: 'story.firstRing.line1' }, SAY_IRIS]);
  tick(2);
  ok(run("storyVehicle('taxi')") === null, 'a blocked spot spawns nothing');
  run('cars.length = 0; peds.length = 0');
  tick(1);
  ok(run("storyVehicle('taxi') !== null && storyVehicle('taxi').storyOwned === true && storyVehicle('taxi').isTaxi === true"), 'the taxi appears once the spot is free');
  ok(run('storyMissionTarget() === storyVehicle("taxi")'), 'the target is the vehicle');
  tick(1);
  ok(run('storyMission.stepIndex') === 0 && run('wanted') === 0, 'walking about does not complete the step');
  run("seatTestPlayerIn(storyVehicle('taxi'))");
  tick(1);
  ok(run('storyMission.stepIndex') === 1 && run('wanted') === 1, 'driving it completes the step and gives 1 star');
}

console.log('5) loseCops raises the wanted level and ends at 0');
{
  sim.reset();
  sim.startMission([{ type: 'loseCops', stars: 2, line: 'story.firstRing.line1' }, SAY_IRIS]);
  ok(run('wanted') === 2 && run('wantedHeat') === 2.5 && run('crimeCd') === 540, 'the step starts with 2 stars, heat 2.5 and a 540 tick cooldown');
  tick(1);
  ok(run('storyMission.stepIndex') === 0, 'it does not end while wanted');
  run('wanted = 0; wantedHeat = 0; crimeCd = 0');
  tick(1);
  ok(run('storyMission.stepIndex') === 1, 'it ends once wanted is 0');

  const quiet = createRuntimeSim({ police: false });
  quiet.reset();
  quiet.startMission([{ type: 'loseCops', stars: 3, line: 'story.firstRing.line1' }, SAY_IRIS]);
  ok(quiet.run('wanted') === 0, 'with the police off no star is given');
  quiet.tick(1);
  ok(quiet.run('storyMission.stepIndex') === 1 && quiet.run('wanted') === 0, 'with the police off it completes at once and wanted stays 0');
}

console.log('6) loseCops with a vehicle modifier');
{
  const loseInCar = { type: 'loseCops', stars: 1, vehicle: 'taxi', line: 'story.firstRing.line1' };
  for (const police of [true, false]) {
    const world = createRuntimeSim({ police });
    const state = label => `${label} (police ${police ? 'on' : 'off'})`;
    world.reset();
    world.startMission([loseInCar, SAY_IRIS], { vehicleKey: 'taxi', carPlace: 'taxiStand' });
    world.run('wanted = 0; wantedHeat = 0; crimeCd = 0');
    world.tick(1);
    ok(world.run('storyMission.stepIndex') === 0 && world.run("storyMissionLine()") === world.run("t('story.need.vehicle')"), state('on foot it waits and asks for the vehicle'));
    world.run("seatTestPlayerIn(placeTestCar('miloHouse'))");
    world.tick(1);
    ok(world.run('storyMission.stepIndex') === 0, state('in another car it waits'));
    world.run("player.car.driver = null; player.car.role = 'parked'; player.car = null");
    world.run("seatTestPlayerIn(storyVehicle('taxi'))");
    world.run('wanted = 0; wantedHeat = 0; crimeCd = 0');
    world.tick(1);
    ok(world.run('storyMission.stepIndex') === 1, state('in the right car with no stars it completes'));
  }
  sim.reset();
  sim.startMission([loseInCar, SAY_IRIS], { vehicleKey: 'taxi', carPlace: 'taxiStand' });
  run("seatTestPlayerIn(storyVehicle('taxi'))");
  tick(1);
  ok(run('storyMission.stepIndex') === 0, 'with stars on, the right car alone does not complete the step');
  const noVehicle = { type: 'loseCops', stars: 1, line: 'story.firstRing.line1' };
  sim.reset();
  sim.startMission([noVehicle, SAY_IRIS]);
  run('wanted = 0; wantedHeat = 0; crimeCd = 0');
  tick(1);
  ok(run('storyMission.stepIndex') === 1, 'without a vehicle on the step, being on foot is enough');
}

console.log('7) the mission line and target follow the step');
{
  sim.reset();
  sim.startMission([REACH_MILO, SAY_IRIS]);
  ok(missionLine() === run("t('story.firstRing.line1')"), 'the line is the translated step line');
  ok(run('storyMissionTarget().x') === run('STORY_PLACES.miloHouse.x'), 'the target is the place');
  sim.reset();
  ok(run('storyMissionLine()') === '' && run('storyMissionTarget()') === null, 'no mission gives no line and no target');
}

finish();
