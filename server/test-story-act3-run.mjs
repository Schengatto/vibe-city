import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
import { ACT_3_MISSIONS } from './story-act3-play-kit.mjs';
import { playAct3Mission } from './story-act3-driver.mjs';

const { ok, finish } = createChecker();
const SAVE_KEY = 'vibeCity.save';
const ORDER = [...Array.from({ length: 12 }, (_, index) => index + 26), 39, 38];
const ACT_2_CASH = 6750;
const ACT_3_CASH = 6250;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

function loadSession(save) {
  const sim = createUiSim();
  sim.reset();
  if (save) sim.run(`applySave(${save})`);
  sim.run('storyEnds.length = 0; updateCoins = () => {}');
  return sim;
}

function saveWith(done) {
  const sim = loadSession(null);
  sim.run(`storyProgress = cleanStoryProgress({ done: ${JSON.stringify(done)}, choices: { ally: 'qiu' } }); cash = ${ACT_2_CASH}; saveGame()`);
  return sim.storage.get(SAVE_KEY);
}

const isShown = (sim, id) => sim.run(`storyTriggerSpots().some(spot => spot.id === ${id})`);

function playAndCheckCard(sim, id, { actComplete, done }) {
  const mission = ACT_3_MISSIONS.find(candidate => candidate.id === id);
  const result = playAct3Mission(sim, mission);
  ok(result && result.outcome === 'passed', `mission ${id} is passed (${result && result.reasonKey})`);
  const actText = actComplete ? sim.run("t('story.card.act', { act: 3 })") : '';
  ok(sim.run("$('#storyCardAct').textContent") === actText, `mission ${id}: the card ${actComplete ? 'says' : 'does not say'} act 3 complete`);
  ok(sim.run("$('#storyCardProgress').textContent") === sim.run(`t('story.card.progress', { done: ${done}, total: 56 })`), `mission ${id}: the card counts ${done} of 56`);
  return mission.reward;
}

console.log('an act 2 save');
let save = saveWith(range(1, 25));
{
  const sim = loadSession(save);
  ok(sim.run('JSON.stringify(storyProgress)') === JSON.stringify({ done: range(1, 25), choices: { ally: 'qiu' } }) && sim.run('cash') === ACT_2_CASH, 'loads unchanged');
  ok(isShown(sim, 26), 'and offers mission 26');
}

console.log('the whole of act 3, a save and reload after each mission');
let expectedCash = ACT_2_CASH;
let expectedDone = 25;
for (const id of ORDER) {
  const sim = loadSession(save);
  ok(sim.run('storyProgress.done.length') === expectedDone && sim.run('cash') === expectedCash, `mission ${id}: the reload brings back ${expectedDone} missions and ${expectedCash} in cash`);
  expectedDone += 1;
  expectedCash += playAndCheckCard(sim, id, { actComplete: id === 39, done: expectedDone });
  save = sim.storage.get(SAVE_KEY);
}

console.log('after the last reload');
{
  const sim = loadSession(save);
  ok(sim.run('cash') === ACT_2_CASH + ACT_3_CASH && expectedCash === ACT_2_CASH + ACT_3_CASH, `the act paid ${ACT_3_CASH} in total (${sim.run('cash') - ACT_2_CASH})`);
  ok(sim.run('storyProgress.done.length') === 39, 'all 39 missions are done');
  ok(ACT_3_MISSIONS.every(({ id }) => !isShown(sim, id)), 'no trigger of act 3 is left');
}

console.log('without 23, 24 and 38');
{
  const sim = loadSession(saveWith([...range(1, 22), 25, ...range(26, 37)]));
  playAndCheckCard(sim, 39, { actComplete: true, done: 36 });
}

finish();
