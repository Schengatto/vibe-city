import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE, JS_DIR } = runtime;

const PHONE_FETCH_FILES = [
  'missions/job-score.js', 'runs/run.js', 'runs/run-log.js', 'missions/shift.js', 'missions/shift-vehicle.js',
  'challenges/challenge-def.js', 'challenges/challenge-results.js', 'challenges/challenge-run.js',
  'challenges/phone-missions-def.js', 'challenges/phone-progress.js', 'runs/run-client.js',
  'runs/inmatch-run.js', 'missions/phone-fetch.js', 'ui/phone-result-card.js',
];

const PHONE_CALL_FILES = ['core/save.js', 'ui/phone-ring-schedule.js', 'ui/phone-call.js'];

const STORY_FILES_IN_LOAD_ORDER = [
  'story/story-places-act3.js', 'story/story-places-act2.js', 'story/story-places.js',
  'story/story-missions-act3.js', 'story/story-missions-act2.js', 'story/story-missions.js', 'story/story-progress.js', 'story/story-route.js',
  'story/story-spots.js', 'story/story-modifiers.js', 'story/story-actors.js', 'story/story-release.js', 'story/story-roadblocks.js', 'story/story-gunmen.js',
  'story/story-failure.js', 'story/story-runtime.js', 'story/story-steps.js', 'story/story-steps-passengers.js', 'story/story-steps-rob.js', 'story/story-bomb.js', 'story/story-cargo.js', 'story/story-disguise.js', 'story/story-trail.js', 'story/story-drive.js',
  'story/story-steps-tail.js', 'story/story-steps-fire.js', 'story/story-steps-burn.js', 'story/story-steps-escape.js', 'story/story-chased.js', 'story/story-steps-defend.js', 'story/story-steps-contest.js', 'story/story-steps-blockade.js',
  'story/story-steps-search.js', 'story/story-steps-wreck.js', 'story/story-steps-choice.js',
  'story/story-triggers.js', 'story/story-trigger-entities.js',
  'render/render-garage.js', 'render/render-story.js', 'render/render-story-act2.js', 'render/render-story-act3.js',
];

const SANDBOX_STUBS = `
  var stubCalls = [], panelElements = {};
  var recordStubCall = (name, args) => { stubCalls.push({ name, args: Array.from(args) }); };
  var makePanelElement = () => {
    const element = { textContent: '', classes: new Set(['hidden']), onclick: null };
    element.classList = {
      add: name => element.classes.add(name), remove: name => element.classes.delete(name),
      toggle: (name, force) => (force ? element.classes.add(name) : element.classes.delete(name)),
      contains: name => element.classes.has(name),
    };
    return element;
  };
  $ = selector => panelElements[selector] || (panelElements[selector] = makePanelElement());
  sfx = new Proxy({}, { get: (target, name) => (...args) => recordStubCall('sfx.' + String(name), args) });
  var boundButtons = {};
  function bindBtn(id, handler) { boundButtons[id] = handler; }
  function toast(...args) { recordStubCall('toast', args); }
  function playPhoneRing() { recordStubCall('playPhoneRing', []); return () => recordStubCall('stopPhoneRing', []); }
  function playPhoneVoice(...args) { recordStubCall('playPhoneVoice', args); return 1000; }
  function typePhoneText(...args) { recordStubCall('typePhoneText', args); }
  function stopPhoneTyping() { recordStubCall('stopPhoneTyping', []); }
  function captureSimInput() {}
  function statsTrack() {} function careerPlayFlush() {} function resetActionDock() {} function firstHintsHide() {}
  function engineGain() {} function saveScore() { return 1; } function showRunResult() {}
  function showFreePlayResult(...args) { recordStubCall('showFreePlayResult', args); }
`;

function endGameSource() {
  const matchSource = fs.readFileSync(path.join(JS_DIR, 'ui/ui-match.js'), 'utf8').replace(/\r\n/g, '\n');
  const endGameStart = matchSource.indexOf('function endGame(reason) {');
  return matchSource.slice(endGameStart, matchSource.indexOf('\n}\n', endGameStart) + 2);
}

function loadScript(context, file) {
  vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), context, { filename: file });
}

export function loadStoryScripts(context, files = STORY_FILES_IN_LOAD_ORDER) {
  files.forEach(file => loadScript(context, file));
}

export function createStorySim({ violence = true, police = true, loadStory = true, roomCode = 'ISLAND' } = {}) {
  const storage = new Map();
  const context = vm.createContext(stubs.makeSimStubs(roomCode, 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  context.localStorage = {
    getItem: key => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  };
  Object.assign(context, { ACTIVE_ARENA_ID: null, runConfig: null, survivalRun: null });
  vm.runInContext(BUNDLE, context, { timeout: 30000 });
  const run = expression => vm.runInContext(expression, context);
  run("LANG = 'en';");
  PHONE_FETCH_FILES.forEach(file => loadScript(context, file));
  vm.runInContext(endGameSource(), context, { filename: 'ui/ui-match.js' });
  run(SANDBOX_STUBS);
  PHONE_CALL_FILES.forEach(file => loadScript(context, file));
  if (loadStory) loadStoryScripts(context);
  run(`MP = null; started = true; paused = false; violenceOn = ${violence}; policeOn = ${police};`);
  return {
    run,
    context,
    storage,
    tick: count => run(`for (let step = 0; step < ${count}; step++) update();`),
    putPlayer: (x, y) => run(`player.x = ${x}; player.y = ${y};`),
    calls: name => run('stubCalls').filter(call => call.name === name).map(call => call.args),
  };
}
