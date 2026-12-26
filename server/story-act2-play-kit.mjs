import { createRequire } from 'node:module';
import { createUiSim } from './story-ui-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const SETTINGS = [true, false].flatMap(violence => [true, false].map(police => ({ violence, police })));

export const ACT_2_MISSIONS = STORY_MISSIONS.filter(mission => mission.act === 2);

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

export function simReadyFor(mission, settings) {
  const sim = createUiSim(settings);
  sim.reset();
  sim.run(`${JSON.stringify(missionsNeededBy(mission))}.forEach(id => { storyProgress = markStoryDone(storyProgress, id); }); storyEnds.length = 0`);
  return sim;
}

export function checkAct2PlayThrough(ok, missions, playMission) {
  for (const mission of missions) {
    for (const settings of SETTINGS) {
      console.log(`mission ${mission.id}, ${mission.key} (violence ${settings.violence ? 'on' : 'off'}, police ${settings.police ? 'on' : 'off'})`);
      const sim = simReadyFor(mission, settings);
      const result = playMission(sim, mission);
      ok(result && result.outcome === 'passed' && result.reasonKey === null, `passed with no failure reason (${result && result.reasonKey})`);
      ok(result && result.reward === mission.reward && sim.run('cash') === mission.reward, `the reward of ${mission.reward} is paid once`);
      ok(sim.run(`storyProgress.done.includes(${mission.id})`), `the progress holds mission ${mission.id}`);
      ok(sim.run('missionsOn === true && !isStoryBusy()'), 'jobs are back on and the story is idle');
      ok(sim.run('liveStoryEntities().length') === 0, 'no story entity is left after the mission');
      ok(!sim.run(`storyTriggerSpots().some(spot => spot.id === ${mission.id})`), 'the mission is not offered again');
    }
  }
}
