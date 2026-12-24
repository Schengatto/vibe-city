import { readFileSync } from 'node:fs';
import { createChecker, createRuntimeSim, REACH_MILO, SAY_IRIS } from './story-runtime-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run, tick } = sim;
const savedJson = () => sim.storage.get('vibeCity.save');
const withoutDate = json => { const save = JSON.parse(json); delete save.date; return JSON.stringify(save); };

console.log('1) the save carries the story progress');
{
  sim.reset();
  run('storyProgress = markStoryDone(storyProgress, 1)');
  const save = run('JSON.parse(JSON.stringify(captureSave()))');
  ok(Array.isArray(save.story.done) && save.story.done.includes(1), 'captureSave has the story with the done missions');
  run('storyProgress = emptyStoryProgress()');
  run(`applySave(${JSON.stringify(save)})`);
  ok(run('storyProgress.done.includes(1)'), 'applySave restores the progress');
}

console.log('2) old and malformed saves');
{
  sim.reset();
  const save = run('JSON.parse(JSON.stringify(captureSave()))');
  delete save.story;
  save.minutes = 77;
  run('storyProgress = markStoryDone(storyProgress, 1)');
  run(`applySave(${JSON.stringify(save)})`);
  ok(run('JSON.stringify(storyProgress)') === run('JSON.stringify(emptyStoryProgress())'), 'a save without story gives the empty progress');
  ok(run('gameMinutes') === 77, 'the other fields of an old save still load');
  for (const bad of ['"text"', '42', 'null', '{"done":"x","choices":7}', '{"done":[1,1,"a",-3,9999],"choices":[]}']) {
    save.story = JSON.parse(bad);
    run(`applySave(${JSON.stringify(save)})`);
    ok(run('Array.isArray(storyProgress.done) && typeof storyProgress.choices === "object" && !Array.isArray(storyProgress.choices)'), `malformed story ${bad} is cleaned`);
  }
}

console.log('3) saving around a mission');
{
  sim.reset();
  sim.startMission([REACH_MILO, SAY_IRIS]);
  ok(run('autosaveFreePlay()') === false && run('saveGame()') === false, 'no save is written while a mission runs');
  ok(run('canSave()') === true, 'canSave is unchanged');
  sim.reset();
  sim.storage.clear();
  sim.startMission([REACH_MILO, SAY_IRIS]);
  const startSave = withoutDate(savedJson());
  ok(run('quitStory()') === true, 'quit ends the mission');
  ok(withoutDate(savedJson()) === startSave, 'a quit leaves the start save as it was');
  ok(withoutDate(JSON.stringify(run('captureSave()'))) === startSave, 'a save made after the quit equals the one made at start');
  ok(run('autosaveFreePlay()') === true, 'the autosave works again after the mission');
}

console.log('4) a mission failed by going down does not save while down');
{
  sim.reset();
  sim.storage.clear();
  sim.startMission([REACH_MILO, SAY_IRIS]);
  const startSave = savedJson();
  run('downT = 100');
  tick(1);
  ok(run('storyMission') === null && run('storyEnds[0].outcome') === 'failed', 'the mission failed');
  ok(savedJson() === startSave, 'the failure wrote no save');
  run('storyProgress = emptyStoryProgress()');
  run(`applySave(${startSave})`);
  ok(run('availableStoryMissions(storyProgress).some(mission => mission.id === 1)'), 'the start save loads with the mission available');
}

console.log('5) a new game resets the progress');
{
  const source = readFileSync(new URL('../js/ui/ui-match.js', import.meta.url), 'utf8');
  const block = source.slice(source.indexOf('if (!resume) {'));
  const firstClose = block.indexOf('\n  }');
  ok(/storyProgress = cleanStoryProgress\(\)/.test(block.slice(0, firstClose)), 'startMatch sets an empty progress in the not-resume block');
}

finish();
