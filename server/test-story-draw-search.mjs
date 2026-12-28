import { createRequire } from 'node:module';
import { createChecker, REACH_MILO } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const SEARCH_STEP = STORY_MISSIONS.find(mission => mission.id === 22).steps[0];
const { ok, finish } = createChecker();
const sim = createUiSim();
const { run } = sim;

run(`
  var sketches = [], rings = [];
  var spotName = (x, y) => Math.round(x + camX) + ':' + Math.round(y + camY);
  var realRing = drawStoryPulseRing;
  drawStoryPulseRing = (x, y, color, radius) => { rings.push(spotName(x, y)); realRing(x, y, color, radius); };
  Object.entries(STORY_FIND_SKETCHES).forEach(([key, sketch]) => {
    STORY_FIND_SKETCHES[key] = (x, y) => { sketches.push(key + '@' + spotName(x, y)); sketch(x, y); };
  });
  var lookAtSearch = () => { camX = 6500; camY = 16500; vw = 2200; vh = 2600; };
  function drawWorld() { sketches.length = 0; rings.length = 0; drawStoryWorld(); }
  function drawFrom(placeKey, offsetX) { putPlayerAtPlace(placeKey, offsetX); drawWorld(); }
`);

const spotOf = place => run(`STORY_PLACES.${place}.x + ':' + STORY_PLACES.${place}.y`);
const nothingDrawn = () => run('sketches.length + rings.length') === 0;
const start = step => {
  sim.reset();
  run('lookAtSearch()');
  sim.startMission([step]);
  run('tickStory()');
};

console.log('1) the dog and the key near the player');
for (const [key, place] of [['dog', 'hideDog'], ['key', 'hideKey']]) {
  start(SEARCH_STEP);
  run(`drawFrom('${place}', -249)`);
  ok(run('sketches.join()') === `${key}@${spotOf(place)}`, `the ${key} is drawn at its place from 249 px`);
  ok(run('rings.join()') === spotOf(place), 'with a pulse ring');
  run(`drawFrom('${place}', -251)`);
  ok(nothingDrawn(), `the ${key} is not drawn from 251 px`);
  run(`putPlayerAtPlace('${place}'); tickStory(); drawWorld()`);
  ok(nothingDrawn(), `the ${key} is not drawn once found`);
}

console.log("2) Milo's car has a ring only");
{
  start(SEARCH_STEP);
  run("drawFrom('hideCar', -200)");
  ok(run('sketches.length') === 0 && run('rings.join()') === spotOf('hideCar'), 'the real car needs no sketch');
}

console.log('3) nothing elsewhere');
{
  start(SEARCH_STEP);
  run("putPlayerAtPlace('hideDog', -100); camX = 0; camY = 0; vw = 800; vh = 600; drawWorld()");
  ok(nothingDrawn(), 'out of view nothing is drawn');
  start(REACH_MILO);
  run("drawFrom('hideDog', -100)");
  ok(nothingDrawn(), 'another step draws no find');
  start(SEARCH_STEP);
  run("endStoryMission('failed', 'story.fail.down'); drawFrom('hideDog', -100)");
  ok(run('sketches.length') === 0, 'after the mission no find is drawn');
}

finish();
