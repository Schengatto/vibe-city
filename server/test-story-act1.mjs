import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
import { playPhoneMission, playPersonMission, playCarMission } from './story-act1-driver.mjs';
const { ok, finish } = createChecker();

const SETTINGS = [
  { violence: true, police: true },
  { violence: true, police: false },
  { violence: false, police: true },
  { violence: false, police: false },
];

for (const settings of SETTINGS) {
  const label = `violence ${settings.violence ? 'on' : 'off'}, police ${settings.police ? 'on' : 'off'}`;
  console.log(`mission 1, first ring (${label})`);
  const sim = createUiSim(settings);
  sim.reset();
  sim.run('storyEnds.length = 0');
  const result = playPhoneMission(sim, 1);
  ok(result && result.outcome === 'passed' && result.reasonKey === null, 'passed with no failure reason');
  ok(result && result.reward === 100 && sim.run('cash') === 100, 'the reward of 100 is paid once');
  ok(sim.run('storyProgress.done.join()') === '1' && result.done === 1, 'the progress holds mission 1');
  ok(sim.run('missionsOn === true && !isStoryBusy()'), 'jobs are back on and the story is idle');
  ok(sim.run('storyTriggerSpots().every(spot => spot.id !== 1)') && sim.run('storyRingSpotId') === 0, 'the first phone is gone after the mission');
}

const AFTER_FIRST = 'storyProgress = markStoryDone(emptyStoryProgress(), 1); cash = 0; storyEnds.length = 0';

for (const settings of SETTINGS) {
  const label = `violence ${settings.violence ? 'on' : 'off'}, police ${settings.police ? 'on' : 'off'}`;
  for (const [id, name, play] of [[2, 'hot delivery', playPersonMission], [3, 'unplanned stop', playCarMission]]) {
    for (let run = 1; run <= 2; run++) {
      console.log(`mission ${id}, ${name} (${label}, run ${run})`);
      const sim = createUiSim(settings);
      sim.reset();
      sim.run(AFTER_FIRST);
      const result = play(sim, id);
      ok(result && result.outcome === 'passed' && result.reasonKey === null, 'passed with no failure reason');
      ok(result && result.reward === 250 && sim.run('cash') === 250, 'the reward of 250 is paid once');
      ok(sim.run('storyProgress.done.join()') === '1,' + id, 'the progress holds missions 1 and ' + id);
      ok(sim.run('missionsOn === true && !isStoryBusy()'), 'jobs are back on and the story is idle');
      ok(sim.run('liveStoryEntities().length === 0') && sim.run('Object.keys(storyTriggerEntities).length === 0'), 'no story entity is left after the mission');
      const other = id === 2 ? 3 : 2;
      ok(sim.run(`storyTriggerSpots().some(spot => spot.id === ${other}) && !storyTriggerSpots().some(spot => spot.id === ${id})`), `mission ${other} is still offered and mission ${id} is gone`);
    }
  }
}

finish();
