import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';
import { createRuntimeSim } from './story-runtime-test-helpers.mjs';

const { JS_DIR } = runtime;
const STORY_UI_FILES = ['ui/story-panel.js', 'ui/story-card.js', 'render/render-pads-guides.js', 'render/render-story.js'];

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
