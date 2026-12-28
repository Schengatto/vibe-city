import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
import { playPhoneMission, playPersonMission, playCarMission } from './story-act1-driver.mjs';

const { ok, finish } = createChecker();
const SAVE_KEY = 'vibeCity.save';
const REWARDS = { 1: 100, 2: 250, 3: 250, 4: 300, 5: 350, 6: 400, 7: 450, 8: 0, 9: 500 };
const PLAYERS = { 1: playPhoneMission, 2: playPersonMission, 3: playCarMission, 4: playPhoneMission, 5: playPhoneMission, 6: playPersonMission, 7: playCarMission, 8: playPhoneMission, 9: playPersonMission };

function loadSession(save) {
  const sim = createUiSim();
  sim.reset();
  if (save) sim.run(`applySave(${save})`);
  sim.run('storyEnds.length = 0');
  return sim;
}

console.log('the whole of act 1, one mission per session, a save and reload after each');
let save = null;
let expectedCash = 0;
let lastEnd = null;
for (let id = 1; id <= 9; id++) {
  const sim = loadSession(save);
  const doneBefore = sim.run('storyProgress.done.join()');
  ok(doneBefore === Array.from({ length: id - 1 }, (_, index) => index + 1).join(','), `mission ${id}: the reload brings back the progress (${doneBefore})`);
  ok(sim.run('cash') === expectedCash, `mission ${id}: the reload brings back the cash ${expectedCash}`);
  if (id < 8) ok(!sim.run('storyTriggerSpots().some(spot => spot.id === 8)'), `mission ${id}: mission 8 is still locked`);
  const result = PLAYERS[id](sim, id);
  ok(result && result.outcome === 'passed', `mission ${id} is passed`);
  expectedCash += REWARDS[id];
  ok(sim.run('cash') === expectedCash, `mission ${id}: the cash is ${expectedCash}`);
  lastEnd = sim.run('storyEnds.at(-1)');
  ok((id === 9) === !!lastEnd.actComplete, `mission ${id}: the act is ${id === 9 ? '' : 'not '}complete`);
  save = sim.storage.get(SAVE_KEY);
  ok(!!save, `mission ${id}: a save is on the storage`);
  if (id === 9) {
    ok(sim.run("$('#storyCardAct').textContent") === sim.run("t('story.card.act', { act: 1 })"), 'the card says the act is complete');
    ok(sim.run('storyTriggerSpots().map(spot => spot.id).join()') === '10,16,22', 'only missions 10, 16 and 22 are offered after the act');
  }
}

console.log('after the last reload');
{
  const sim = loadSession(save);
  ok(sim.run('cash') === 2600 && expectedCash === 2600, 'the act paid 2600 in total');
  ok(sim.run('storyProgress.done.join()') === '1,2,3,4,5,6,7,8,9', 'all nine missions are done');
  ok(sim.run('storyTriggerSpots().map(spot => spot.id).join()') === '10,16,22', 'only missions 10, 16 and 22 are offered after the reload');
}

finish();
