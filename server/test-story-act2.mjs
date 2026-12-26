import { createRequire } from 'node:module';
import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
import { acceptAct2Mission, playAct2Mission } from './story-act2-driver.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const { ok, finish } = createChecker();
const ACT_2_MISSIONS = STORY_MISSIONS.filter(mission => mission.act === 2);
const SETTINGS = [true, false].flatMap(violence => [true, false].map(police => ({ violence, police })));

function missionsNeededBy(mission) {
  const needed = new Set();
  const collect = ids => ids.forEach(id => {
    if (needed.has(id)) return;
    needed.add(id);
    collect(STORY_MISSIONS.find(other => other.id === id).after);
  });
  collect(mission.after);
  return [...needed].sort((first, second) => first - second);
}

function simReadyFor(mission, settings) {
  const sim = createUiSim(settings);
  sim.reset();
  sim.run(`${JSON.stringify(missionsNeededBy(mission))}.forEach(id => { storyProgress = markStoryDone(storyProgress, id); }); storyEnds.length = 0`);
  return sim;
}

for (const mission of ACT_2_MISSIONS) {
  for (const settings of SETTINGS) {
    console.log(`mission ${mission.id}, ${mission.key} (violence ${settings.violence ? 'on' : 'off'}, police ${settings.police ? 'on' : 'off'})`);
    const sim = simReadyFor(mission, settings);
    const result = playAct2Mission(sim, mission);
    ok(result && result.outcome === 'passed' && result.reasonKey === null, `passed with no failure reason (${result && result.reasonKey})`);
    ok(result && result.reward === mission.reward && sim.run('cash') === mission.reward, `the reward of ${mission.reward} is paid once`);
    ok(sim.run(`storyProgress.done.includes(${mission.id})`), `the progress holds mission ${mission.id}`);
    ok(sim.run('missionsOn === true && !isStoryBusy()'), 'jobs are back on and the story is idle');
    ok(sim.run('liveStoryEntities().length') === 0, 'no story entity is left after the mission');
    ok(!sim.run(`storyTriggerSpots().some(spot => spot.id === ${mission.id})`), 'the mission is not offered again');
  }
}

console.log('the men and the car of Ferro wait for the way back of mission 13');
{
  const mission = ACT_2_MISSIONS.find(({ id }) => id === 13);
  const sim = simReadyFor(mission, {});
  ok(acceptAct2Mission(sim, mission), 'mission 13 starts');
  sim.run("putPlayerAtPlace('shopFiveFerro'); while (storyMission.step.type !== 'escape') storyAdvance(storyMission); tickStory()");
  ok(sim.run('storyMission.stepState.gunmen.length') === 3, 'three men are posted');
  ok(sim.run('storyMission.stepState.hunterCars.length') === 1, 'one car hunts the player');
  sim.run("putPlayerAtPlace('shopFour'); tickStory()");
  ok(sim.run('storyEnds.at(-1).outcome') === 'passed' && sim.run('liveStoryEntities().length') === 0, 'the fourth shop ends the chase');
}

console.log('Madame Qiu gets in the car when the first step of mission 10 is done');
{
  const mission = ACT_2_MISSIONS.find(({ id }) => id === 10);
  const sim = simReadyFor(mission, {});
  const qiuCount = () => sim.run("peds.filter(person => person.who === 'qiu').length");
  ok(acceptAct2Mission(sim, mission) && qiuCount() === 1, 'one Qiu waits in the street when the mission starts');
  sim.tick(5);
  ok(sim.run('storyMission.stepIndex') === 0 && sim.run('storyMissionLine()') === 'You need a car, not a bike', 'on foot the first step waits and asks for a car');
  sim.run(`(() => { const bike = makeParked(player.x + 200, player.y, 0); bike.isBike = true; cars.push(bike); seatTestPlayerIn(bike);
    bike.x = STORY_PLACES.qiu.x + 60; player.x = bike.x; })()`);
  sim.run('tickStory()');
  ok(sim.run('storyMission.stepIndex') === 0 && sim.run('storyMissionLine()') === 'You need a car, not a bike', 'a bike is not enough');
  sim.run('player.car.isBike = false; tickStory()');
  ok(sim.run('storyMission.stepIndex') === 1 && qiuCount() === 0, 'with a car the tour starts and Qiu is gone from the street');
  sim.run("tickStory(); endStoryMission('failed', 'story.fail.time')");
  ok(sim.run('storyTriggerSpots().some(spot => spot.id === 10)'), 'after a failure the mission is offered again');
}

finish();
