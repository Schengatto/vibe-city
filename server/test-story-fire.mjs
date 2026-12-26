import { createChecker } from './story-runtime-test-helpers.mjs';
import { FIRE_STEPS, createFireSim, startFireMission, reachStopCar } from './story-fire-test-helpers.mjs';

const { ok, finish } = createChecker();

const sim = createFireSim();
const { run, tick } = sim;

console.log('1) extinguish');
{
  startFireMission(sim);
  ok(run('stepType()') === 'extinguish', 'the reach step is done near the first fire');
  ok(run('fires.length') === 3 && run('storyMission.actors.fires.length') === 3, 'three story fires burn');
  const jobBefore = run('JSON.stringify(firejob)');
  ok(run('storyFleeingCar()') === null, 'no fleeing car during extinguish');
  ok(run('storyMissionLine()') === run("t('story.friendlyFire.line2')"), 'the line is the step line while in the engine');
  run("player.car = null; engineNow().driver = null; engineNow().role = 'parked'");
  ok(run('storyMissionTarget() === engineNow()') && run('storyMissionLine()') === run("t('story.need.vehicle')"), 'on foot: the target is the engine and the line asks for it');
  run('seatTestPlayerIn(engineNow())');
  const nearest = run('storyMissionTarget()');
  ok(nearest && run('fires.includes(storyMission.actors.fires.find(fire => fire.x === ' + nearest.x + ' && fire.y === ' + nearest.y + '))'), 'in the engine the target is a story fire');
  run('putOutAllFires(400)');
  ok(run('stepType()') === 'stopCar', 'water on the three fires completes the step');
  ok(run('fires.length') === 0 && run('storyMission.actors.fires.length') === 0, 'the put out fires left both lists');
  ok(run('JSON.stringify(firejob)') === jobBefore, 'the fire job is untouched');
}

{
  startFireMission(sim);
  run('storyMission.actors.fires[0].hp = 0');
  tick(1);
  ok(run('stepType()') === 'extinguish' && run('fires.length') === 2 && run('storyMission.actors.fires.length') === 2, 'one dead fire leaves the other two');
}

{
  sim.reset();
  sim.run('putPlayerAtPlace("fireOne", -100)');
  sim.startMission(FIRE_STEPS, { vehicleKey: 'fireEngine', carPlace: 'fireEngine' });
  run("seatTestPlayerIn(engineNow()); putPlayerAtPlace('fireOne', -100)");
  tick(2);
  run('fires.push({ x: 100, y: 100, r: 20, hp: 0, hp0: 140 })');
  const jobFire = run('fires[fires.length - 1]');
  tick(2);
  ok(run('fires.length') === 4, 'a fire of the fire job is not removed by the story');
  run('quitStory()');
  ok(run('fires.length') === 1 && run('fires[0].x') === 100 && jobFire.hp === 0, 'an abandon removes the story fires and keeps the job fire');
  ok(run('!isStoryBusy()'), 'the story is closed after the abandon');
}

console.log('2) stopCar');
{
  reachStopCar(sim);
  const carsBefore = run('cars.length');
  ok(run('stepType()') === 'stopCar' && run('fleeingNow() !== null'), 'the arsonist car spawned');
  ok(run('fleeingNow().role') === 'getaway' && run('fleeingNow().storyOwned === true'), 'it is a getaway car owned by the story');
  ok(run('storyMission.actors.cars.includes(fleeingNow())') && run('storyFleeingCar() === fleeingNow()'), 'it is tracked and found by storyFleeingCar');
  ok(run('patrol.getaway') === null && run('patrol.crooks.length') === 0, 'the patrol has no getaway car');
  ok(run('fleeingNow().getawayArmed') === (run('violenceOn') === true), 'it is armed with violence on');
  ok(carsBefore >= 2, 'the engine and the car are in the world');
}

{
  reachStopCar(sim);
  const patrolBefore = run('JSON.stringify(patrol)');
  run('fleeingNow().health = 0');
  tick(1);
  ok(run('storyMission.stepIndex') === 3, 'wrecking the car completes the step');
  ok(run('JSON.stringify(patrol)') === patrolBefore, 'the patrol did not change');
}

{
  reachStopCar(sim);
  const patrolBefore = run('JSON.stringify(patrol)');
  run('disableFleeingCar(); holdFleeingCarStill(); standBesideFleeingCar()');
  tick(1);
  ok(run('stepType()') === 'stopCar', 'a disabled car is not enough');
  run('holdFleeingCarStill(); standBesideFleeingCar()');
  ok(run('draggableGetawayCar() === fleeingNow()'), 'the story car is draggable with no patrol getaway');
  ok(run('dragOutGetawayDriver()') === true, 'the driver is pulled out');
  tick(1);
  ok(run('storyMission.stepIndex') === 3, 'pulling the driver out completes the step');
  ok(run('JSON.stringify(patrol)') === patrolBefore, 'the patrol did not change');
}

{
  reachStopCar(sim);
  run('startPatrolAfterMission()');
  ok(run('patrol.getaway !== null && patrol.getaway !== fleeingNow()'), 'a patrol started during the mission has its own car');
  run('fleeingNow().health = 0');
  tick(1);
  ok(run('storyEnds.length') === 0 && run('patrol.getaway !== null'), 'wrecking the story car does not touch the patrol car');
  ok(run('storyFleeingCar()') === null, 'no fleeing car after the step');
}

{
  reachStopCar(sim);
  run('fleeingNow().health = 0');
  tick(1);
  run('finishAfterStop()');
  ok(run('storyEnds[0].outcome') === 'passed', 'the mission ends passed after the stop');
  run('startPatrolAfterMission()');
  ok(run('patrol.getaway !== null && patrol.getaway.storyOwned !== true'), 'a patrol job started right after the mission has its own car');
}

{
  sim.reset();
  run('startPatrolAfterMission()');
  run("const crew = patrol.getaway; crew.speed = 0; player.car = null; player.x = crew.x + 30; player.y = crew.y");
  ok(run('storyFleeingCar()') === null && run('draggableGetawayCar() === patrol.getaway'), 'the patrol car is draggable with no story');
  ok(run('dragOutGetawayDriver()') === true && run('patrol.getaway') === null, 'a patrol drag-out still works');
  ok(run('patrol.stopped') === 1, 'and still counts for the patrol');
}

console.log('3) distance');
{
  reachStopCar(sim);
  run('placePlayerAtDistanceFromFleeingCar(2300)');
  for (let spent = 0; spent < 599; spent++) { run('holdFleeingCarStill(); placePlayerAtDistanceFromFleeingCar(2300)'); tick(1); }
  ok(run('isStoryActive()') && run('storyMission.stepState.lostTicks') === 599, '599 ticks far do not fail');
  run('placePlayerAtDistanceFromFleeingCar(300)');
  tick(1);
  ok(run('storyMission.stepState.lostTicks') === 0, 'one tick near resets the count');
  for (let spent = 0; spent < 600 && run('isStoryActive()'); spent++) { run('holdFleeingCarStill(); placePlayerAtDistanceFromFleeingCar(2300)'); tick(1); }
  ok(!run('isStoryActive()') && run('storyEnds[0].reasonKey') === 'story.fail.lost', '600 in a row fail with story.fail.lost');
}

{
  reachStopCar(sim);
  run('placePlayerAtDistanceFromFleeingCar(2300)');
  for (let spent = 0; spent < 300; spent++) { run('holdFleeingCarStill(); placePlayerAtDistanceFromFleeingCar(1500)'); tick(1); }
  ok(run('isStoryActive()') && run('storyMission.stepState.lostTicks') === 0, 'under 2200 px the car is not lost');
}

console.log('4) ramming with violence off');
{
  const peaceful = createFireSim({ violence: false, police: true });
  reachStopCar(peaceful);
  const patrolBefore = peaceful.run('JSON.stringify(patrol)');
  ok(peaceful.run('fleeingNow().getawayArmed') === false, 'the car is not armed');
  let rams = 0;
  while (peaceful.run('!getawayDisabled(fleeingNow())') && rams < 200) { peaceful.run('ramFleeingCarOnce()'); rams++; }
  console.log('  rams until disabled', rams);
  ok(peaceful.run('getawayDisabled(fleeingNow())') && peaceful.run('stepType()') === 'stopCar', 'real crashes disable the car and the step is still open');
  peaceful.run('holdFleeingCarStill(); standBesideFleeingCar()');
  ok(peaceful.run('dragOutGetawayDriver()') === true, 'the driver is pulled out');
  peaceful.tick(1);
  ok(peaceful.run('storyMission.stepIndex') === 3, 'the step is done');
  ok(peaceful.run('JSON.stringify(patrol)') === patrolBefore, 'the patrol did not change');
}

console.log('5) violence');
for (const violence of [true, false]) {
  const quiet = createFireSim({ violence, police: true });
  reachStopCar(quiet);
  let shots = 0;
  for (let spent = 0; spent < 600 && quiet.run('isStoryActive()'); spent++) {
    quiet.run('holdFleeingCarStill(); placePlayerAtDistanceFromFleeingCar(150)');
    quiet.run('player.health = 100');
    quiet.tick(1);
    shots += quiet.run('enemyBulletsNow()');
  }
  console.log('  violence', violence, 'bullet-ticks', shots);
  ok(violence ? shots > 0 : shots === 0, violence ? 'with violence on the car shoots' : 'with violence off the car does not shoot');
}

finish();
