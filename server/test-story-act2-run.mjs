import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
import { ACT_2_MISSIONS } from './story-act2-play-kit.mjs';
import { playAct2Mission } from './story-act2-driver.mjs';
import { playFerroMission } from './story-act2-driver-ferro.mjs';
import { playEndMission } from './story-act2-driver-end.mjs';

const { ok, finish } = createChecker();
const SAVE_KEY = 'vibeCity.save';
const ORDER = [...Array.from({ length: 13 }, (_, index) => index + 10), 25, 23, 24];
const DONE_AFTER = { 25: 23, 23: 24, 24: 25 };

function playerFor(id) {
  if (id <= 15) return playAct2Mission;
  return id <= 21 ? playFerroMission : playEndMission;
}

function loadSession(save) {
  const sim = createUiSim();
  sim.reset();
  if (save) sim.run(`applySave(${save})`);
  sim.run('storyEnds.length = 0');
  return sim;
}

function act1Save() {
  const sim = loadSession(null);
  sim.run('storyProgress = cleanStoryProgress({ done: [1, 2, 3, 4, 5, 6, 7, 8, 9] }); saveGame()');
  return sim.storage.get(SAVE_KEY);
}

function checkCard(sim, id) {
  const actText = id === 25 ? sim.run("t('story.card.act', { act: 2 })") : '';
  ok(sim.run("$('#storyCardAct').textContent") === actText, `mission ${id}: the card ${id === 25 ? 'says' : 'does not say'} act 2 complete`);
  const progress = sim.run(`t('story.card.progress', { done: ${DONE_AFTER[id]}, total: 56 })`);
  ok(sim.run("$('#storyCardProgress').textContent") === progress, `mission ${id}: the card counts ${DONE_AFTER[id]} of 56`);
}

console.log('the whole of act 2, a save and reload after each mission');
let save = act1Save();
let expectedCash = 0;
let expectedDone = 9;
for (const id of ORDER) {
  const mission = ACT_2_MISSIONS.find(candidate => candidate.id === id);
  const sim = loadSession(save);
  ok(sim.run('storyProgress.done.length') === expectedDone && sim.run('cash') === expectedCash, `mission ${id}: the reload brings back ${expectedDone} missions and ${expectedCash} in cash`);
  const result = playerFor(id)(sim, mission);
  ok(result && result.outcome === 'passed', `mission ${id} is passed`);
  expectedCash += mission.reward;
  expectedDone += 1;
  if (DONE_AFTER[id]) checkCard(sim, id);
  save = sim.storage.get(SAVE_KEY);
}

console.log('after the last reload');
{
  const sim = loadSession(save);
  ok(sim.run('cash') === 6750 && expectedCash === 6750, `the act paid 6750 in total (${expectedCash})`);
  ok(sim.run('storyProgress.done.length') === 25, 'all 25 missions are done');
  ok(sim.run('storyProgress.choices.ally') === 'qiu', 'the ally is remembered');
}

finish();
