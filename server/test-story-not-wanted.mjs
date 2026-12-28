import { createRequire } from 'node:module';
import { createChecker, REACH_MILO, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const [BOARD_STEP, LEG_STEP, SAY_STEP] = STORY_MISSIONS.find(mission => mission.id === 21).steps;
const { ok, finish } = createChecker();

const setStars = (sim, stars) => sim.run(`wanted = ${stars}; wantedHeat = ${stars ? stars + 0.5 : 0}; crimeCd = ${stars ? 540 : 0}`);
const lastReason = sim => sim.run('storyEnds.length ? storyEnds.at(-1).reasonKey : null');
const stepIndex = sim => sim.run('storyMission.stepIndex');

function simWithSteps(steps, settings) {
  const sim = createUiSim(settings);
  sim.reset();
  sim.startMission(steps);
  return sim;
}

function getInTheCar(sim) {
  sim.run("putPlayerAtPlace('bodyCar', 60); tickStory(); seatTestPlayerIn(storyVehicle('bodyCar')); tickStory()");
}

function startTheLeg(settings) {
  const sim = simWithSteps([BOARD_STEP, LEG_STEP, SAY_STEP], settings);
  getInTheCar(sim);
  return sim;
}

console.log('1) one star fails the leg of mission 21');
{
  const sim = startTheLeg();
  ok(stepIndex(sim) === 1, 'the player is in the car and the leg starts');
  sim.run('for (let spent = 0; spent < 120; spent++) tickStory()');
  ok(sim.run('isStoryActive()'), 'with no star the mission goes on');
  setStars(sim, 1);
  sim.run('tickStory()');
  ok(!sim.run('isStoryActive()') && lastReason(sim) === 'story.fail.wanted', `one star ends it (${lastReason(sim)})`);
  ok(sim.run('storyEnds.at(-1).outcome') === 'failed' && sim.run('cash') === 0, 'as a failure with no reward');
}
{
  const sim = startTheLeg();
  sim.run('commitCrime(2)');
  ok(sim.run('wanted') > 0, 'a real crime gives a star');
  sim.tick(1);
  ok(lastReason(sim) === 'story.fail.wanted', 'and the mission ends in the same way');
}

console.log('2) a step without the rule');
{
  const sim = simWithSteps([REACH_MILO, SAY_IRIS]);
  setStars(sim, 3);
  sim.run('tickStory()');
  ok(sim.run('isStoryActive()') && lastReason(sim) === null, 'three stars do not fail it');
}
{
  const sim = startTheLeg();
  sim.run("const car = storyVehicle('bodyCar'); car.x = STORY_PLACES.bodyDump.x; car.y = STORY_PLACES.bodyDump.y; car.speed = 0; player.x = car.x; player.y = car.y; tickStory()");
  ok(stepIndex(sim) === 2, 'at the pier the leg is complete');
  setStars(sim, 1);
  sim.run('tickStory()');
  ok(sim.run('isStoryActive()'), 'a star during the closing words does not fail the mission');
}

console.log('3) the stars held when the mission starts');
{
  const sim = simWithSteps([BOARD_STEP, LEG_STEP, SAY_STEP]);
  setStars(sim, 2);
  sim.run("var deliveredCar = spawnStoryVehicle('informerCar', 'informerCar'); storyMission.hitCount = 3; putPlayerAtPlace('bodyCar', 60); tickStory()");
  ok(sim.run('storyMissionLine()') === 'Lose the police first', 'on foot with stars the line already says to lose the police');
  getInTheCar(sim);
  ok(sim.run('isStoryActive()') && stepIndex(sim) === 0, 'with stars the player sits in the car and the step waits');
  ok(sim.run('storyMission.hitCount === 3 && deliveredCar.storyOwned'), 'while it waits the hits stay and no delivered car is released');
  ok(sim.run('storyMissionLine()') === 'Lose the police first', `the line says why: ${sim.run('storyMissionLine()')}`);
  setStars(sim, 0);
  sim.run('tickStory()');
  ok(sim.run('isStoryActive()') && stepIndex(sim) === 1, 'with no star left the leg starts');
  ok(sim.run('storyMission.hitCount === 0 && !deliveredCar.storyOwned'), 'with the hits at 0 and the delivered car released');
  sim.run('tickStory()');
  ok(sim.run('isStoryActive()') && sim.run('storyMissionLine()').startsWith('Take it to the pier, no wanted stars'), `and the line changes: ${sim.run('storyMissionLine()')}`);
}
{
  const { notWanted, ...plainBoard } = BOARD_STEP;
  const sim = simWithSteps([plainBoard, SAY_STEP]);
  setStars(sim, 2);
  getInTheCar(sim);
  ok(notWanted && stepIndex(sim) === 1, 'a board step without the rule completes with stars');
}

console.log('4) police off');
{
  const sim = startTheLeg({ police: false });
  ok(stepIndex(sim) === 1, 'the board step completes');
  sim.run('commitCrime(3); for (let spent = 0; spent < 60; spent++) tickStory()');
  ok(sim.run('isStoryActive()') && sim.run('wanted') === 0, 'a crime gives no star and the leg goes on');
}

console.log('5) the order of the failures');
{
  const failureWith = change => {
    const sim = startTheLeg();
    sim.run('storyMission.deadlineFrame = matchElapsedFrames');
    sim.run(change);
    return sim.run('storyFailureKey(storyMission)');
  };
  ok(failureWith('wanted = 0') === 'story.fail.time', 'no star: the time');
  ok(failureWith('wanted = 1') === 'story.fail.wanted', 'a star comes before the time');
  ok(failureWith('wanted = 1; storyCargoSpoiled = () => true') === 'story.fail.cargo', 'the cargo comes before the star');
  ok(failureWith("wanted = 1; storyVehicle('bodyCar').exploded = true") === 'story.fail.vehicle', 'and so does the lost car');
}

finish();
