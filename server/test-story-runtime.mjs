import { createChecker, createRuntimeSim, REACH_MILO, SAY_IRIS } from './story-runtime-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run, tick } = sim;
const HOLD_TICKS = 120;

const finishReachAndSay = () => {
  run("putPlayerAtPlace('miloHouse')");
  tick(1);
  tick(HOLD_TICKS + 1);
};

console.log('1) a reach and say mission passes and pays once');
{
  sim.reset();
  ok(sim.startMission([REACH_MILO, SAY_IRIS]) === true, 'the mission starts');
  ok(run('isStoryActive() && isStoryBusy()') === true, 'a running mission is active and busy');
  finishReachAndSay();
  ok(run('storyMission') === null, 'the mission is over');
  ok(run('storyEnds.length') === 1 && run('storyEnds[0].outcome') === 'passed', 'one story:end with outcome passed');
  ok(run('cash') === 100 && run('storyEnds[0].reward') === 100, 'the reward of 100 was paid');
  ok(run('storyProgress.done.includes(1)') === true && run('storyEnds[0].done') === 1, 'the mission is marked done');
  ok(run('storyEnds[0].actComplete') === false, 'act 1 is not complete yet');
  sim.startMission([REACH_MILO, SAY_IRIS]);
  finishReachAndSay();
  ok(run('cash') === 100 && run('storyEnds[1].reward') === 0, 'played again with the id done it pays 0');
}

console.log('2) the last required mission of the act completes it');
{
  sim.reset();
  run('storyProgress = markStoryDone(storyProgress, 2)');
  const otherRequired = run('STORY_MISSIONS.filter(mission => mission.act === 1 && !mission.optional && mission.id !== 1).map(mission => mission.id)');
  run(`storyProgress = { done: ${JSON.stringify(otherRequired)}, choices: {} }`);
  sim.startMission([REACH_MILO, SAY_IRIS]);
  finishReachAndSay();
  ok(run('storyEnds[0].actComplete') === true, 'story:end reports the completed act');
}

console.log('3) a second start while one runs changes nothing');
{
  sim.reset();
  run('missionsOn = false');
  sim.startMission([REACH_MILO, SAY_IRIS], { id: 1 });
  const before = run('JSON.stringify({ id: storyMission.def.id, saved: storyMission.savedMissionsOn, step: storyMission.stepIndex })');
  ok(sim.startMission([REACH_MILO], { id: 2 }) === false, 'the second start returns false');
  ok(run('JSON.stringify({ id: storyMission.def.id, saved: storyMission.savedMissionsOn, step: storyMission.stepIndex })') === before, 'the running mission is untouched');
}

console.log('4) an active taxi job is cancelled and missionsOn comes back after every outcome');
{
  for (const previous of [true, false]) {
    for (const outcome of ['passed', 'failed', 'abandoned', 'quit']) {
      sim.reset();
      run(`missionsOn = ${previous}; taxi.phase = 'dropoff'`);
      sim.startMission([REACH_MILO, SAY_IRIS]);
      const duringMission = run("({ phase: taxi.phase, missionsOn })");
      run(`endStoryMission('${outcome}')`);
      ok(duringMission.phase === 'idle' && duringMission.missionsOn === false, `taxi job cancelled and missions off during the mission (${outcome}, was ${previous})`);
      ok(run('missionsOn') === previous && run('storyMission') === null, `missionsOn is ${previous} again after ${outcome}`);
    }
  }
}

console.log('5) going down ends the mission as failed, even on the tick of the last step');
{
  sim.reset();
  sim.startMission([REACH_MILO]);
  run("putPlayerAtPlace('miloHouse'); downT = 60");
  tick(1);
  ok(run('storyEnds.length') === 1 && run('storyEnds[0].outcome') === 'failed', 'one story:end, outcome failed');
  ok(run('storyEnds[0].reasonKey') === 'story.fail.down' && run('cash') === 0, 'reason is down and nothing is paid');
  ok(run('storyProgress.done.length') === 0, 'the mission is not marked done');
}

console.log('6) the time limit fails at the deadline tick, not before');
{
  sim.reset();
  run("putPlayerAtPlace('dropOne', 400)");
  sim.startMission([{ type: 'reach', place: 'dropOne', slack: 1, line: 'story.firstRing.line1' }]);
  const deadline = run('storyMission.deadlineFrame');
  const ticksToLastGoodFrame = deadline - 1 - run('matchElapsedFrames');
  ok(ticksToLastGoodFrame > 20, `the limit is ${ticksToLastGoodFrame + 1} ticks`);
  tick(ticksToLastGoodFrame);
  ok(run('storyMission') !== null && run('matchElapsedFrames') === deadline - 1, 'still running one tick before the deadline');
  tick(1);
  ok(run('storyMission') === null && run('storyEnds[0].reasonKey') === 'story.fail.time', 'fails on the deadline tick');
}

console.log('7) a destroyed vehicle fails only when a later step needs it');
{
  const needed = [{ type: 'board', vehicle: 'taxi', place: 'taxiStand', line: 'story.firstRing.line1' },
    { type: 'reach', place: 'taxiDrop', vehicle: 'taxi', line: 'story.firstRing.line2' }];
  sim.reset();
  sim.startMission(needed);
  tick(1);
  run("seatTestPlayerIn(storyVehicle('taxi'))");
  tick(1);
  run("explodeCar(storyVehicle('taxi'))");
  tick(1);
  ok(run('storyEnds[0].reasonKey') === 'story.fail.vehicle', 'fails when the next step still needs the vehicle');

  sim.reset();
  sim.startMission([needed[0], { type: 'reach', place: 'dropOne', line: 'story.firstRing.line2' }]);
  tick(1);
  run("seatTestPlayerIn(storyVehicle('taxi'))");
  tick(1);
  run("explodeCar(storyVehicle('taxi'))");
  tick(1);
  ok(run('storyMission') !== null && run('storyMission.stepIndex') === 1, 'keeps running when no later step names the vehicle');
}

console.log('8) failures are checked in a fixed order');
{
  sim.reset();
  sim.startMission([{ type: 'reach', place: 'taxiDrop', vehicle: 'taxi', maxDamage: 0.35, line: 'story.firstRing.line1' }],
    { vehicleKey: 'taxi', carPlace: 'taxiStand' });
  const failKey = () => run('storyFailureKey(storyMission)');
  ok(failKey() === null, 'nothing fails at the start');
  run('storyMission.deadlineFrame = matchElapsedFrames');
  ok(failKey() === 'story.fail.time', 'time is up');
  run("storyVehicle('taxi').health = 60");
  ok(failKey() === 'story.fail.damage', 'damage comes before time');
  run("cars.splice(cars.indexOf(storyVehicle('taxi')), 1)");
  ok(failKey() === 'story.fail.vehicle', 'a lost vehicle comes before damage');
  run('downT = 5');
  ok(failKey() === 'story.fail.down', 'down comes before everything');
}

console.log('9) a vehicle may lose less than maxDamage of its health');
{
  sim.reset();
  sim.startMission([{ type: 'reach', place: 'taxiDrop', vehicle: 'taxi', maxDamage: 0.35, line: 'story.firstRing.line1' }],
    { vehicleKey: 'taxi', carPlace: 'taxiStand' });
  run("storyVehicle('taxi').health = 70");
  tick(1);
  ok(run('storyMission') !== null, 'a loss of 30 percent keeps the mission');
  run("storyVehicle('taxi').health = 64");
  tick(1);
  ok(run('storyEnds[0].reasonKey') === 'story.fail.damage', 'a loss of 36 percent fails it');
}

console.log('10) an unregistered step type abandons the mission without a crash');
{
  sim.reset();
  ok(sim.startMission([{ type: 'unknownStep', line: 'story.firstRing.line1' }]) === true, 'the start does not throw');
  ok(run('storyMission') === null && run('storyEnds[0].outcome') === 'abandoned', 'the mission ends as abandoned');
  ok(run('missionsOn') === true && run('cash') === 0, 'state is restored and nothing is paid');
}

console.log('11) endGame closes a running mission with no card event');
{
  for (const reason of ['time', 'quit']) {
    sim.reset();
    sim.startMission([REACH_MILO, SAY_IRIS]);
    run(`endGame('${reason}')`);
    ok(run('storyMission') === null && run('started') === false, `endGame('${reason}') closes the mission`);
    ok(run('storyEnds.length') === 0, `endGame('${reason}') emits no story:end`);
    ok(run('missionsOn') === true && run('liveStoryEntities().length') === 0, `endGame('${reason}') restores missions and clears the world`);
  }
  sim.reset();
  ok(run('quitStory()') === false, 'quitStory returns false with no mission');
  sim.startMission([REACH_MILO]);
  ok(run('quitStory()') === true, 'quitStory returns true when a mission was active');
}

finish();
