import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createChecker, REACH_MILO, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { createUiSim, readJsSource } from './story-ui-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const stepOf = (missionId, matches) => STORY_MISSIONS.find(mission => mission.id === missionId).steps.find(matches);
const CONTEST_STEP = stepOf(11, step => step.type === 'contest');
const BLOCKADE_STEP = stepOf(19, step => step.type === 'blockade');
const BOOTH_STEP = stepOf(20, step => step.booth);
const GARAGE_STEPS = [4, 8].map(missionId => [missionId, stepOf(missionId, step => step.place === 'salGarage')]);
const { ok, finish } = createChecker();
const sim = createUiSim();
const { run } = sim;
vm.runInContext(readJsSource('render/render-pickups-signals.js'), sim.context, { filename: 'render/render-pickups-signals.js' });

run(`
  var crateBoxes = [], booths = [], markers = 0, rings = 0, pads = [], shadows = 0;
  var roundRect = (x, y) => { crateBoxes.push(Math.round(x + 11 + camX) + ':' + Math.round(y + 10 + camY)); };
  var drawShadow = () => { shadows++; };
  var realBooth = drawStoryBooth, realMarker = drawStoryMarker, realRing = drawStoryPulseRing;
  drawStoryBooth = spot => { booths.push(spot); realBooth(spot); };
  drawStoryMarker = spot => { markers++; realMarker(spot); };
  drawStoryPulseRing = (...args) => { rings++; realRing(...args); };
  drawGaragePad = (x, y) => { pads.push({ x, y }); };
  var lookAtCrates = () => { camX = 5000; camY = 8500; vw = 4500; vh = 4000; };
  function drawWorld() {
    crateBoxes.length = 0; booths.length = 0; pads.length = 0; markers = 0; rings = 0; shadows = 0;
    drawStoryWorld();
  }
`);

const drawnCrates = () => [...new Set(run('crateBoxes'))];
const spotOf = place => run(`STORY_PLACES.${place}.x + ':' + STORY_PLACES.${place}.y`);
const triggersDrawn = () => run('booths.length + markers');
const nothingDrawn = () => drawnCrates().length === 0 && triggersDrawn() === 0 && run('pads.length + rings + shadows') === 0;
const start = step => {
  sim.reset();
  run('lookAtCrates()');
  sim.startMission([step]);
};

console.log('1) the crates of a contest');
{
  sim.reset();
  run('lookAtCrates(); drawWorld()');
  ok(triggersDrawn() > 0 && drawnCrates().length === 0, 'with no mission the triggers are drawn and no crate');
  start(CONTEST_STEP);
  run('drawWorld()');
  ok(drawnCrates().sort().join() === ['crateOne', 'crateTwo', 'crateThree', 'crateFour'].map(spotOf).sort().join(), 'the four crates are drawn at their places');
  ok(run('rings') === 4 && run('shadows') === 4 && triggersDrawn() === 0, 'each has a ring and a shadow, and no trigger is drawn');
  run("putPlayerAtPlace('crateTwo'); tickStory(); drawWorld()");
  ok(drawnCrates().length === 3 && !drawnCrates().includes(spotOf('crateTwo')), 'a crate taken is not drawn');
  run('camX = 0; camY = 0; vw = 800; vh = 600; drawWorld()');
  ok(nothingDrawn(), 'crates out of view are not drawn');
  run("lookAtCrates(); endStoryMission('failed', 'story.fail.rivals'); drawWorld()");
  ok(drawnCrates().length === 0 && triggersDrawn() > 0, 'after the mission no crate is drawn and the triggers are back');
}

console.log('2) steps without a drawing');
for (const [label, step] of [['a say step', SAY_IRIS], ['a reach step', REACH_MILO]]) {
  start(step);
  run('drawWorld()');
  ok(nothingDrawn(), `${label} draws nothing`);
}

console.log('3) the garage pad');
for (const [missionId, step] of GARAGE_STEPS) {
  start(step);
  run('drawWorld()');
  ok(run('pads.length === 1 && pads[0].x === STORY_PLACES.salGarage.x && pads[0].y === STORY_PLACES.salGarage.y'), `mission ${missionId}, ${step.type} step: the pad is drawn`);
}

console.log('4) the booth of a step');
{
  start({ ...REACH_MILO, booth: true });
  run('drawWorld()');
  ok(run('booths.length === 1 && booths[0].x === STORY_PLACES.miloHouse.x && booths[0].y === STORY_PLACES.miloHouse.y'), 'a booth is drawn at the place of the step');
  ok(run('booths[0].color === STORY_TRIGGER_COLORS.phone'), 'in the colour of a phone');
  start(BOOTH_STEP);
  run('drawWorld()');
  ok(run('booths.length === 1 && booths[0].x === STORY_PLACES.informerPhone.x && booths[0].y === STORY_PLACES.informerPhone.y'), 'mission 20: the phone of the informer is drawn');
}

console.log('5) the oil trail');
{
  const oilStep = stepOf(18, step => step.trail);
  run(`var oilSpots = 0, oilStreaks = [], streakStart = 0, strokes = 0;
    var spyOnSpot = (x, y) => { if (y + camY === 8600 && x + camX >= 4100 && x + camX <= 4280) oilSpots++; };
    var countOilSpots = () => {
      const realContext = ctx;
      const spies = {
        ellipse: spyOnSpot, stroke: () => { strokes++; }, moveTo: x => { streakStart = Math.round(x + camX); },
        lineTo: x => { oilStreaks.push(streakStart + '-' + Math.round(x + camX)); }
      };
      ctx = new Proxy({}, { get: (target, name) => spies[name] || (() => {}) });
      oilSpots = 0; oilStreaks = []; strokes = 0; drawStoryWorld(); ctx = realContext; return oilSpots;
    };
    var lookAtTrail = () => { camX = 4000; camY = 8500; vw = 800; vh = 600; };`);
  const layTrail = () => run('storyMission.stepState.trail = [0, 1, 2].map(number => ({ x: 4100 + number * 90, y: 8600, number }))');
  start(oilStep);
  layTrail();
  run('lookAtTrail()');
  ok(run('countOilSpots()') === 3, 'a dark spot for each point of the trail');
  ok(run('oilStreaks.join()') === '4100-4190,4190-4280' && run('strokes') === 1, 'a streak joins each point to the next');
  run('storyMission.vehicles.oilTruck = { x: 4330, y: 8600 }');
  ok(run('countOilSpots()') === 3 && run('oilStreaks.join()') === '4100-4190,4190-4280,4280-4330', 'and the newest point to the lorry');
  ok(run('oilSlicks.length') === 0, 'no spot is an oil slick');
  run('camX = 20000; camY = 20000');
  ok(run('countOilSpots()') === 0 && run('oilStreaks.length') === 0, 'spots and streaks out of view are not drawn');
  run('delete storyMission.vehicles.oilTruck');
  start({ ...oilStep, trail: false });
  layTrail();
  run('lookAtTrail()');
  ok(run('countOilSpots()') === 0, 'a step without a trail draws none');
  start(oilStep);
  layTrail();
  run("lookAtTrail(); endStoryMission('failed', 'story.fail.time')");
  ok(run('countOilSpots()') === 0, 'after the mission the trail is gone');
}

console.log('6) the zone of the blockade');
{
  run(`var zoneBoxes = [];
    var drawZones = () => {
      const realContext = ctx;
      const pen = { strokeRect: (x, y, width, height) => zoneBoxes.push([pen.strokeStyle, x + camX, y + camY, width, height].join()) };
      ctx = new Proxy(pen, { get: (target, name) => target[name] || (() => {}) });
      zoneBoxes = []; drawStoryWorld(); ctx = realContext; return zoneBoxes;
    };
    var lookAtBlock = () => { camX = 7600; camY = 20100; vw = 800; vh = 600; };`);
  const zoneIn = color => `${run(color)},7940,20360,184,120`;
  const [openZone, heldZone] = ['STORY_BLOCKADE_OPEN_COLOR', 'STORY_BLOCKADE_HELD_COLOR'].map(zoneIn);
  start(BLOCKADE_STEP);
  run('lookAtBlock()');
  ok(run('drawZones()').includes(openZone) && !run('zoneBoxes').includes(heldZone), 'the zone is marked on the road');
  run("storyMission.stepState.status = 'hold'");
  ok(run('drawZones()').includes(heldZone) && !run('zoneBoxes').includes(openZone), 'in another colour while the block holds');
  run('camX = 8200');
  ok(run('drawZones().length') === 0, 'out of view it is not drawn');
  start(REACH_MILO);
  run('lookAtBlock()');
  ok(run('drawZones().length') === 0, 'nor in another step');
  start(BLOCKADE_STEP);
  run("endStoryMission('failed', 'story.fail.down')");
  ok(run('drawZones().length') === 0, 'nor after the mission');
}

console.log('7) the registry');
{
  run(`var drawnKeys = [];
    ['reach', 'slack', 'vehicle'].forEach(key => registerStoryDrawing(key, (step, mission) => drawnKeys.push(key + (step === mission.step ? '' : '?'))));`);
  start({ ...REACH_MILO, slack: 1.5 });
  run('drawWorld()');
  ok(run('drawnKeys.join()') === 'reach,slack', 'the key of the step type and of a field set on the step run, with step and mission');
}

finish();
