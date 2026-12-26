import { createRequire } from 'node:module';
import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const MISSION_11 = STORY_MISSIONS.find(mission => mission.id === 11);
const CONTEST_STEP = MISSION_11.steps[0];
const { ok, finish } = createChecker();

const HELPERS = `
  var contestState = () => storyMission.stepState;
  var cratesLeft = () => contestState().cratesLeft.map(crate => crate.place).join();
  var guards = () => peds.filter(person => person.storyHome);
  var lastEnd = () => storyEnds.length ? storyEnds.at(-1).outcome + ' ' + storyEnds.at(-1).reasonKey : null;
  function standAt(placeKey, offsetX = 0) { putPlayerAtPlace(placeKey, offsetX); player.health = 100; tickStory(); }
  function tickAtAge(age) { matchElapsedFrames = contestState().startFrame + age; player.health = 100; tickStory(); }
  function isTarget(placeKey) { return storyMissionTarget() === storyPlace(placeKey); }
`;

function createContestSim(options) {
  const sim = createUiSim(options);
  sim.run(HELPERS);
  sim.startContest = () => {
    sim.reset();
    sim.startMission([CONTEST_STEP]);
    sim.run('tickStory()');
  };
  return sim;
}

const peaceful = createContestSim({ violence: false });
const violent = createContestSim({ violence: true });

console.log('1) the crates in any order');
{
  const { run, startContest } = peaceful;
  startContest();
  ok(run('cratesLeft()') === 'crateTwo,crateFour,crateThree,crateOne', 'four crates wait');
  for (const place of ['crateOne', 'crateTwo', 'crateFour']) run(`standAt('${place}', 39)`);
  ok(run('isStoryActive()') && run('cratesLeft()') === 'crateThree', 'three crates taken on foot out of order, one left');
  run("standAt('crateThree', 40)");
  ok(run('isStoryActive()'), '40 px away on foot is too far');
  run("standAt('crateThree')");
  ok(run('lastEnd()') === 'passed null', 'the fourth crate completes the step');
}

console.log('2) the limits');
{
  const { run, startContest } = peaceful;
  startContest();
  run('tickAtAge(1419)');
  ok(run('isStoryActive()'), 'the first crate holds for 1419 ticks');
  run('tickAtAge(1420)');
  ok(run('lastEnd()') === 'failed story.fail.rivals', 'at its limit Ferro has it');
  startContest();
  run("standAt('crateTwo'); tickAtAge(1420)");
  ok(run('isStoryActive()'), 'a crate taken before its limit does not fail');
  run('tickAtAge(2499)');
  ok(run('isStoryActive()'), 'the next limit is 2500');
  run('tickAtAge(2500)');
  ok(run('lastEnd()') === 'failed story.fail.rivals', 'the next crate fails at 2500');
  startContest();
  run("putPlayerAtPlace('crateTwo'); tickAtAge(1420)");
  ok(run('isStoryActive()') && !run('cratesLeft()').includes('crateTwo'), 'a crate taken on the tick of its limit counts');
}

console.log('3) the target and the line');
{
  const { run, tick, startContest } = peaceful;
  startContest();
  ok(run("isTarget('crateTwo')"), 'the target is the crate with the nearest limit');
  ok(run('storyMissionLine()') === 'Take the crates. 0/4, 0:24', `the line shows crates and time (${run('storyMissionLine()')})`);
  tick(60);
  ok(run('storyMissionLine()') === 'Take the crates. 0/4, 0:23', 'the time counts down');
  run("standAt('crateTwo')");
  ok(run("isTarget('crateFour')") && /1\/4, 0:41$/.test(run('storyMissionLine()')), 'the target and the time move to the next limit');
  run("standAt('crateThree')");
  ok(run("isTarget('crateFour')") && run('storyMissionLine()').includes('2/4'), 'a later crate does not move the target');
}

console.log('4) stop the car at a crate');
{
  const { run, startContest } = peaceful;
  startContest();
  run("var ride = placeTestCar('crateOne'); seatTestPlayerIn(ride); ride.speed = 3; standAt('crateOne', 149)");
  ok(run('storyMissionLine()') === run("t('story.need.stop')") && run('cratesLeft()').includes('crateOne'), 'a moving car is told to stop and the far crates keep the message');
  run("standAt('crateOne', 150)");
  ok(run('storyMissionLine()').startsWith('Take the crates.'), 'out of range the message goes');
  run("ride.speed = 0; standAt('crateOne', 149)");
  ok(!run('cratesLeft()').includes('crateOne'), 'a stopped car takes the crate at 149 px');
}

console.log('5) the men at the last crate');
for (const [violence, sim] of [[false, peaceful], [true, violent]]) {
  const { run, startContest } = sim;
  startContest();
  run("standAt('crateOne', 1501)");
  ok(run('guards().length') === 0, 'no man while the player is 1501 px away');
  run("standAt('crateOne', 1500)");
  ok(run('guards().length') === 2, 'two men at 1500 px');
  ok(run('guards().every(man => dist(man.x, man.y, STORY_PLACES.crateOne.x, STORY_PLACES.crateOne.y) <= 281)'), 'they stand at the last crate');
  ok(run(`guards().every(man => man.storyOwned && man.armed === ${violence})`), `armed: ${violence}`);
  run("guards().forEach(man => peds.splice(peds.indexOf(man), 1)); standAt('crateOne', 3000); standAt('crateOne', 500)");
  ok(run('guards().length') === 0, 'they never come back');
}

console.log('6) fewer free spots than men');
{
  const { run, startContest } = peaceful;
  startContest();
  run(`var realSpotFree = storyGunmanSpotFree, onlySpot = null;
    storyGunmanSpotFree = spot => {
      if (!realSpotFree(spot)) return false;
      onlySpot = onlySpot || { ...spot };
      return spot.x === onlySpot.x && spot.y === onlySpot.y;
    };
    standAt('crateOne', 500)`);
  ok(run('guards().length') === 1, 'one free spot gives one man');
  run("standAt('crateOne', 500); standAt('crateOne', 500)");
  ok(run('guards().length') === 1, 'no second man while only the used spot is free');
  run("storyGunmanSpotFree = realSpotFree; standAt('crateOne', 500); standAt('crateOne', 500)");
  ok(run('guards().length') === 2, 'the missing man comes later, never more than two');
  ok(run('new Set(guards().map(man => man.storyHome.x + ":" + man.storyHome.y)).size') === 2, 'the two men have different homes');
}

console.log('7) after the mission');
{
  const { run, startContest } = violent;
  startContest();
  run("standAt('crateOne', 500)");
  ok(run('guards().length') === 2, 'the men are there');
  run("var posted = guards(); endStoryMission('failed', 'story.fail.rivals')");
  ok(run('guards().length') === 0 && run('liveStoryEntities().length') === 0, 'no man is armed or tracked after the mission');
  ok(run("posted.every(man => man.role === 'civ' && !man.armed)"), 'the near men are passers-by');
}

console.log('8) the men stand down when the crates are taken');
{
  const { run, tick } = violent;
  violent.reset();
  violent.startMission(MISSION_11.steps);
  run("tickStory(); standAt('crateTwo'); standAt('crateFour'); standAt('crateThree'); standAt('crateOne', 100)");
  run('var posted = guards(); var shotAt = false;');
  run("for (let spent = 0; spent < 600 && !shotAt; spent++) { player.health = 100; update(); shotAt = player.health < 100; }");
  ok(run('posted.length === 2 && shotAt'), 'before the last crate the men shoot the player');
  run(`var near = posted[0], far = posted[1];
    near.x = STORY_PLACES.crateOne.x + 200; near.y = STORY_PLACES.crateOne.y; near.ko = false;
    far.x = STORY_PLACES.crateOne.x + 2000; bullets.length = 0; player.health = 100;
    standAt('crateOne')`);
  ok(run('storyMission.step.type') === 'say', 'the last crate is taken and Qiu speaks');
  ok(run('posted.every(man => !storyMission.actors.people.includes(man) && !(man.armed && peds.includes(man)))'), 'no man of the step is armed or tracked');
  ok(run("peds.includes(near) && near.role === 'civ' && STORY_ENTITY_FLAGS.every(flag => !(flag in near))"), 'the near man is a passer-by with no story flag');
  ok(run('!peds.includes(far)'), 'the far man is removed');
  run('var lowestHealth = 100');
  for (let spent = 0; spent < 600 && run('isStoryActive()'); spent++) { tick(1); run('lowestHealth = Math.min(lowestHealth, player.health)'); }
  ok(run('lowestHealth') === 100 && run('lastEnd()') === 'passed null', 'the player keeps his health until the mission passes');
}

console.log('9) mission 11 is not on the way to mission 14');
{
  const offered = done => peaceful.run(`availableStoryMissions({ done: ${JSON.stringify(done)}, choices: {} }).map(mission => mission.id).join()`);
  const actOne = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  ok(['11', '12'].every(id => offered(actOne).split(',').includes(id)), 'after mission 10 both 11 and 12 are offered');
  ok(offered([...actOne, 12]).split(',').includes('14'), '14 is offered without 11');
}

finish();
