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
  const oldSave = run('JSON.parse(JSON.stringify(captureSave()))');
  delete oldSave.story;
  oldSave.minutes = 77;
  oldSave.name = 'Tester';
  const withEmptyStory = { ...oldSave, story: run('JSON.parse(JSON.stringify(emptyStoryProgress()))') };
  const capturedAfterLoading = save => {
    run('storyProgress = markStoryDone(storyProgress, 1)');
    run(`applySave(${JSON.stringify(save)})`);
    const captured = run('JSON.parse(JSON.stringify(captureSave()))');
    delete captured.date;
    return captured;
  };
  const fromOld = capturedAfterLoading(oldSave);
  const fromNew = capturedAfterLoading(withEmptyStory);
  ok(JSON.stringify(fromOld.story) === run('JSON.stringify(emptyStoryProgress())'), 'a save without story gives the empty progress');
  ok(JSON.stringify(fromOld) === JSON.stringify(fromNew), 'every other field loads the same as in a save with an empty story');
  const loadedFields = Object.keys(oldSave).filter(key => !['date', 'story'].includes(key));
  const changed = loadedFields.filter(key => JSON.stringify(fromOld[key]) !== JSON.stringify(oldSave[key]));
  ok(changed.length === 0, `every field of the old save survives the load${changed.length ? ' (differs: ' + changed.join(', ') + ')' : ''}`);
  ok(fromOld.minutes === 77 && fromOld.name === 'Tester', 'the edited fields carry the new values');
  for (const bad of ['"text"', '42', 'null', '{"done":"x","choices":7}', '{"done":[1,1,"a",-3,9999],"choices":[]}']) {
    oldSave.story = JSON.parse(bad);
    run(`applySave(${JSON.stringify(oldSave)})`);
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
  const source = readFileSync(new URL('../js/ui/ui-match.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const blockStart = source.indexOf('  if (!resume) {');
  const newGameBlock = source.slice(blockStart, source.indexOf('\n  }\n', blockStart) + 4);
  ok(newGameBlock.includes('storyProgress = cleanStoryProgress()'), 'the not-resume block of startMatch holds the reset');
  run(`globalThis.runNewGameBlock = resume => { ${newGameBlock} }`);
  sim.reset();
  run('storyProgress = markStoryDone(storyProgress, 1)');
  run('runNewGameBlock(true)');
  ok(run('storyProgress.done.length') === 1, 'resuming a game keeps the progress');
  run('runNewGameBlock(false)');
  ok(run('storyProgress.done.length') === 0, 'starting a new game empties the progress');
}

console.log('6) the missions switch while a mission is busy');
{
  const source = readFileSync(new URL('../js/ui/input.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf('function toggleMissions() {');
  run(source.slice(start, source.indexOf('\n}\n', start) + 2));
  sim.reset();
  sim.startMission([REACH_MILO, SAY_IRIS]);
  const toastsBefore = sim.calls('toast').length;
  run('toggleMissions()');
  ok(run('missionsOn') === false, 'the switch leaves missions off while busy');
  ok(sim.calls('toast').length === toastsBefore + 1 && sim.calls('toast').at(-1)[0] === run("t('story.busy')"), 'it shows the busy text');
}

finish();
