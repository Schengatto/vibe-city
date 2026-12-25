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

const AFTER_SECOND = 'storyProgress = markStoryDone(markStoryDone(emptyStoryProgress(), 1), 2); cash = 0; storyEnds.length = 0';
const AFTER_FOURTH = 'storyProgress = markStoryDone(markStoryDone(markStoryDone(emptyStoryProgress(), 1), 2), 4); cash = 0; storyEnds.length = 0';
const AFTER_FIFTH = 'storyProgress = markStoryDone(markStoryDone(markStoryDone(emptyStoryProgress(), 1), 3), 5); cash = 0; storyEnds.length = 0';
const AFTER_THIRD = 'storyProgress = markStoryDone(markStoryDone(emptyStoryProgress(), 1), 3); cash = 0; storyEnds.length = 0';

for (const settings of SETTINGS) {
  const label = `violence ${settings.violence ? 'on' : 'off'}, police ${settings.police ? 'on' : 'off'}`;
  const missions = [
    { id: 4, name: 'borrowed car', before: AFTER_SECOND, reward: 300, done: '1,2,4', other: 3 },
    { id: 5, name: 'code red', before: AFTER_THIRD, reward: 350, done: '1,3,5', other: 2 },
    { id: 6, name: 'accountant', before: AFTER_FOURTH, reward: 400, done: '1,2,4,6', other: 3, play: playPersonMission },
    { id: 7, name: 'friendly fire', before: AFTER_FIFTH, reward: 450, done: '1,3,5,7', other: 2, play: playCarMission },
  ];
  for (const { id, name, before, reward, done, other, play = playPhoneMission } of missions) {
    console.log(`mission ${id}, ${name} (${label})`);
    const sim = createUiSim(settings);
    sim.reset();
    sim.run(before);
    const result = play(sim, id);
    ok(result && result.outcome === 'passed' && result.reasonKey === null, 'passed with no failure reason');
    ok(result && result.reward === reward && sim.run('cash') === reward, `the reward of ${reward} is paid once`);
    ok(sim.run('storyProgress.done.join()') === done, `the progress holds ${done}`);
    ok(sim.run('missionsOn === true && !isStoryBusy()'), 'jobs are back on and the story is idle');
    ok(sim.run('liveStoryEntities().length === 0') && sim.run('Object.keys(storyTriggerEntities).length === 0'), 'no story entity is left after the mission');
    ok(sim.run(`storyTriggerSpots().some(spot => spot.id === ${other}) && !storyTriggerSpots().some(spot => spot.id === ${id})`), `mission ${other} is still offered and mission ${id} is gone`);
  }
}

finish();
