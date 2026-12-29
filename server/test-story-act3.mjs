import { createChecker } from './story-runtime-test-helpers.mjs';
import { ACT_3_MISSIONS, checkStoryPlayThrough, simReadyFor } from './story-act3-play-kit.mjs';
import { acceptAct3Mission, playAct3Mission } from './story-act3-driver.mjs';

const { ok, finish } = createChecker();

const GANG_MISSIONS = ACT_3_MISSIONS.filter(({ id }) => id <= 31);
const playedIds = GANG_MISSIONS.map(({ id }) => id).join();
ok(playedIds === '26,27,28,29,30,31', `the played ids are ${playedIds}`);
checkStoryPlayThrough(ok, GANG_MISSIONS, playAct3Mission);

const BUSINESS_CARD = ACT_3_MISSIONS.find(({ id }) => id === 26);

function startBusinessCard(settings) {
  const sim = simReadyFor(BUSINESS_CARD, settings);
  ok(acceptAct3Mission(sim, BUSINESS_CARD), 'mission 26 starts');
  return sim;
}

console.log('the car of mission 26 and its time limit');
{
  const sim = startBusinessCard({});
  ok(sim.run("player.car === storyVehicle('spider') && player.car.livery === 'spider'"), 'the player drives the spider');
  const { roadPixels, ticks } = sim.run(`(() => {
    const spot = STORY_PLACES.spiderStart, goal = STORY_PLACES.lambertiHotel;
    const roadPixels = storyRoadDistance(storyRouteTo(goal.x, goal.y), spot.x, spot.y);
    return { roadPixels, ticks: storyTimeLimitTicks(roadPixels, storyMission.step.slack) };
  })()`);
  ok(Math.abs(roadPixels - 11322) <= 113, `the road to the hotel is ${Math.round(roadPixels)} px against 11322`);
  ok(Math.abs(ticks - 3538) <= 36, `the limit is ${ticks} ticks against 3538`);
  const left = sim.run('storyMission.deadlineFrame - matchElapsedFrames');
  ok(left > 3200 && left <= 3600, `the step holds that limit (${left} ticks left)`);
}

console.log('not a scratch');
{
  const sim = startBusinessCard({});
  sim.run('storyVehicleImpact(player.car, 2.4); tickStory()');
  ok(sim.run('isStoryActive() && storyMission.hitCount === 0'), 'an impact of 2.4 goes on');
  sim.run('storyVehicleImpact(player.car, 2.5); tickStory()');
  ok(!sim.run('isStoryActive()') && sim.run('storyEnds.at(-1).reasonKey') === 'story.fail.hits', 'an impact of 2.5 fails for the hits');
}

console.log('the golf bridge in mission 28');
{
  const mission = ACT_3_MISSIONS.find(({ id }) => id === 28);
  const sim = simReadyFor(mission, {});
  ok(acceptAct3Mission(sim, mission), 'mission 28 starts');
  const closedNow = () => sim.run('[...storyClosedEdges()].join()');
  const roadblockCars = () => sim.run('cars.filter(car => car.storyBlocker).length');
  const limitLeft = () => sim.run('storyMission.deadlineFrame - matchElapsedFrames');
  const reachTarget = () => sim.run(`(() => {
    const target = storyMissionTarget();
    player.x = target.x; player.y = target.y;
    tickStory();
  })()`);
  ok(closedNow() === '' && roadblockCars() === 0, 'the first step closes nothing');
  ok(Math.abs(limitLeft() - 2431) <= 25, `it gives ${limitLeft()} ticks against 2431`);
  reachTarget();
  ok(sim.run('storyMission.stepIndex') === 1 && closedNow() === '718' && roadblockCars() > 0, 'the second step closes golfEast');
  ok(Math.abs(limitLeft() - 1834) <= 19, `it gives ${limitLeft()} ticks against 1834`);
  reachTarget();
  ok(sim.run('storyMission.stepIndex') === 2 && closedNow() === '', 'the third step closes nothing');
  sim.run('matchElapsedFrames += 10000; tickStory()');
  ok(!sim.run('isStoryActive()') && roadblockCars() === 0, 'no roadblock car is left after the mission');
}

console.log('mission 31 waits for 29 and 30');
const VOTE_TRADING = ACT_3_MISSIONS.find(({ id }) => id === 31);
{
  const sim = simReadyFor(VOTE_TRADING, {});
  const isOffered = () => sim.run('availableStoryMissions(storyProgress).some(mission => mission.id === 31)');
  ok(isOffered(), 'offered with 29 and 30 done');
  for (const missing of [29, 30]) {
    sim.run(`var allDone = storyProgress; storyProgress = cleanStoryProgress({ done: allDone.done.filter(id => id !== ${missing}) })`);
    ok(!isOffered(), `not offered without ${missing}`);
    sim.run('storyProgress = allDone');
  }
}

console.log('the trap of mission 31');
const ESCAPE_INDEX = VOTE_TRADING.steps.findIndex(step => step.type === 'escape');
const goOn = sim => {
  sim.run(`(() => {
    const target = storyMissionTarget();
    player.health = 100;
    if (target) { player.x = target.x; player.y = target.y; }
  })()`);
  sim.tick(1);
};
for (const police of [true, false]) {
  const sim = simReadyFor(VOTE_TRADING, { police });
  const stars = police ? 2 : 0;
  ok(acceptAct3Mission(sim, VOTE_TRADING), `mission 31 starts, police ${police ? 'on' : 'off'}`);
  for (let tick = 0; tick < 3000 && sim.run('storyMission.stepIndex') < ESCAPE_INDEX; tick++) goOn(sim);
  const seenStars = new Set([sim.run('wanted')]);
  for (let tick = 0; tick < 120; tick++) {
    sim.run('player.health = 100');
    sim.tick(1);
    seenStars.add(sim.run('wanted'));
  }
  ok([...seenStars].join() === String(stars), `the escape holds ${stars} stars (${[...seenStars]})`);
  sim.run('var trapHunters = [...storyMission.stepState.hunterCars], trapGunmen = [...storyMission.stepState.gunmen]');
  ok(sim.run('trapHunters.length === 2 && trapGunmen.length === 2'), 'two hunters and two gunmen');
  ok(sim.run('storyMissionTarget() === STORY_PLACES.lambertiCampaign'), 'the escape ends at the campaign office');
  goOn(sim);
  ok(sim.run('storyMission.stepIndex') === ESCAPE_INDEX + 1 && sim.run('wanted') === 0, 'no star once there');
  ok(sim.run('[...trapHunters, ...trapGunmen].every(entity => !entity.storyOwned && !entity.storyDrive)'), 'hunters and gunmen are released');
  ok(sim.run('storyMission.actors.people.length === 0 && storyMission.actors.cars.length === 0'), 'the mission holds none of them');
  for (let tick = 0; tick < 3000 && sim.run('isStoryActive()'); tick++) goOn(sim);
  ok(sim.run('storyEnds.at(-1).outcome === "passed" && wanted === 0'), 'no star after the mission');
}

finish();
