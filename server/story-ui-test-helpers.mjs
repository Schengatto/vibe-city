import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';
import { createRuntimeSim } from './story-runtime-test-helpers.mjs';

const { JS_DIR } = runtime;
const STORY_UI_FILES = ['ui/story-panel.js', 'ui/story-card.js', 'render/render-pads-guides.js'];

const UI_STUBS = `
  var storyTimers = [], missionLineHistory = [], guideCalls = [];
  var setTimeout = (callback, delay) => { storyTimers.push({ callback, delay }); return storyTimers.length; };
  var clearTimeout = () => {};
  var setMissionLine = text => { missionLineHistory.push(text); };
`;

const WRAP_GUIDE = `
  ['drawTaxiGuide', 'drawPizzaGuide', 'drawTruckerGuide', 'drawRescueGuide', 'drawPatrolGuide', 'drawFireGuide', 'drawGiftGuide', 'drawPhoneFetchGuide']
    .forEach(name => { globalThis[name] = () => {}; });
  var realDrawGuide = drawGuide;
  drawGuide = (target, color, label) => { guideCalls.push({ target, color, label }); realDrawGuide(target, color, label); };
`;

export function readJsSource(file) {
  return fs.readFileSync(path.join(JS_DIR, file), 'utf8').replace(/\r\n/g, '\n');
}

const CAR_ENTRY_STUBS = `
  var usingTouch = false, mClicked = false;
  if (typeof net === 'undefined') globalThis.net = { mode: null };
  ['netAssignCarId', 'netAbandonCar'].filter(name => typeof globalThis[name] === 'undefined').forEach(name => { globalThis[name] = () => {}; });
`;

const CAR_ENTRY_FUNCTIONS = [
  ['ui/hud.js', 'nearestEnterableCar'], ['ui/input.js', 'armMissionForCar'], ['ui/input.js', 'tossDriver'], ['ui/input.js', 'toggleCar'],
];

function functionSource(file, name) {
  const source = readJsSource(file), start = source.indexOf(`function ${name}(`);
  return source.slice(start, source.indexOf('\n}\n', start) + 2);
}

export function loadCarEntry(sim) {
  sim.run(CAR_ENTRY_STUBS);
  sim.run(readJsSource('ui/hud.js').match(/^const CAR_ENTER_RADIUS = .*$/m)[0]);
  CAR_ENTRY_FUNCTIONS.forEach(([file, name]) => sim.run(functionSource(file, name)));
}

export function guidePassSource() {
  const frameSource = readJsSource('render/render-frame.js');
  const start = frameSource.indexOf('drawTaxiGuide();');
  const end = frameSource.indexOf("missionLineFrameText = '';") + "missionLineFrameText = '';".length;
  return frameSource.slice(start, end);
}

export function createUiSim(options) {
  const sim = createRuntimeSim(options);
  sim.run(UI_STUBS);
  STORY_UI_FILES.forEach(file => vm.runInContext(readJsSource(file), sim.context, { filename: file }));
  sim.run(WRAP_GUIDE);
  sim.guidePass = () => sim.run(guidePassSource());
  sim.panel = () => sim.run('$("#phoneCall")').classes;
  return sim;
}
