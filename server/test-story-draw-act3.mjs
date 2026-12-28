import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createChecker, REACH_MILO, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { createUiSim, readJsSource } from './story-ui-test-helpers.mjs';
import { GUEST_STEP, ONE, TWO, THREE } from './story-passengers-test-helpers.mjs';
import { roadblockStep } from './story-roadblock-test-helpers.mjs';

const GUIDE_RING_MAX_RADIUS = 32;

const { ok, finish } = createChecker();
const sim = createUiSim();
const { run } = sim;
vm.runInContext(readJsSource('render/render-cars.js'), sim.context, { filename: 'render/render-cars.js' });

run(`
  var badges = [], rings = [], lights = [], layers = [], pivot = null, turn = null;
  var spotName = (x, y) => Math.round(x + camX) + ':' + Math.round(y + camY);
  var realRing = drawStoryPulseRing, realBadge = drawStoryNumberBadge, realSiren = drawCarSiren, wrappedGuide = drawGuide;
  drawStoryPulseRing = (x, y, color, radius) => { rings.push(spotName(x, y) + '/' + color); realRing(x, y, color, radius); };
  drawStoryNumberBadge = (x, y, number, color) => {
    badges.push(number + '@' + spotName(x, y + STORY_NUMBER_BADGE_RISE) + '/' + color); layers.push('badge'); realBadge(x, y, number, color);
  };
  drawCarSiren = (car, halfHeight) => {
    lights.push({ at: pivot, turn, role: car.role, halfHeight, on: Math.floor(car.lightPhase) % 2 === 0 }); layers.push('light'); realSiren(car, halfHeight);
  };
  drawGuide = (...args) => { layers.push('guide'); wrappedGuide(...args); };
  ctx = new Proxy({}, { get: (target, name) => (...args) => {
    if (name === 'translate') pivot = spotName(...args);
    if (name === 'rotate') turn = args[0];
  } });
  var lookAt = (x, y, width, height) => { camX = x; camY = y; vw = width; vh = height; };
  var forget = () => { badges.length = 0; rings.length = 0; lights.length = 0; layers.length = 0; };
  var drawNow = () => { forget(); drawStoryGuide(); };
  var setStatuses = (...statuses) => ${JSON.stringify(GUEST_STEP.guests.map(guest => guest.id))}
    .forEach((id, index) => { storyMission.stepState.guests[id] = statuses[index]; });
`);

const spotOf = place => run(`STORY_PLACES.${place}.x + ':' + STORY_PLACES.${place}.y`);
const WAITING = run('STORY_TRIGGER_COLORS.person');
const RIDING = run('STORY_GUIDE_COLOR');
const marks = (...guests) => guests.map(([number, place, color]) => `${number}@${spotOf(place)}/${color}`).join();
const draw = (...statuses) => run(`setStatuses(...${JSON.stringify(statuses)}); drawNow()`);
const nothingDrawn = () => run('badges.length + rings.length + lights.length') === 0;
const start = step => {
  sim.reset();
  sim.startMission([step, SAY_IRIS]);
  run('lookAt(12000, 8000, 9000, 13000)');
};

console.log('1) the markers in each state');
{
  start(GUEST_STEP);
  run('drawNow()');
  ok(run('badges.join()') === marks([1, ONE.pickup, WAITING], [2, TWO.pickup, WAITING], [3, THREE.pickup, WAITING]), 'three waiting guests are marked at their pickups, in the person colour');
  ok(run('rings.join()') === [ONE, TWO, THREE].map(guest => `${spotOf(guest.pickup)}/${WAITING}`).join(), 'each with a ring of that colour on the spot');
  draw('riding', 'waiting', 'riding');
  ok(run('badges.join()') === marks([1, ONE.stop, RIDING], [2, TWO.pickup, WAITING], [3, THREE.stop, RIDING]), 'a riding guest is marked at his stop, in the guide colour');
  draw('delivered', 'riding', 'delivered');
  ok(run('badges.join()') === marks([2, TWO.stop, RIDING]) && run('rings.join()') === `${spotOf(TWO.stop)}/${RIDING}`, 'nothing for a delivered guest');
  ok(run('STORY_NUMBER_BADGE_RISE - STORY_NUMBER_BADGE_RADIUS') > GUIDE_RING_MAX_RADIUS, 'the badge stays clear of the guide ring');
}

console.log('2) the pass of the guide');
{
  start(GUEST_STEP);
  run('forget(); drawStoryWorld()');
  ok(nothingDrawn(), 'the world pass draws no guest');
  run('drawNow()');
  ok(run('layers.join()') === 'guide,badge,badge,badge', `the guide first, the badges over it (${run('layers.join()')})`);
}

console.log('3) nothing elsewhere');
{
  start(GUEST_STEP);
  run('lookAt(0, 0, 800, 600); drawNow()');
  ok(nothingDrawn(), 'out of view nothing is drawn');
  start(REACH_MILO);
  run('drawNow()');
  ok(nothingDrawn(), 'another step draws no guest and no light');
  start(GUEST_STEP);
  run("endStoryMission('failed', 'story.fail.down'); drawNow()");
  ok(run('badges.length') === 0, 'without a mission no guest is drawn');
}

console.log('4) the light bars of a roadblock');
{
  start(roadblockStep(['golfEast']));
  run('frame = 0; forget(); drawStoryWorld()');
  ok(nothingDrawn(), 'the world pass draws no light');
  run("drawNow(); var golfCars = storyMission.roadblocks.golfEast");
  ok(run('layers.join()') === 'guide,light,light,light,light', `four lights over the guide (${run('layers.join()')})`);
  ok(run('lights.map(light => light.at).join()') === run('golfCars.map(car => car.x + ":" + car.y).join()'), 'one on each car');
  ok(run("lights.every((light, index) => light.turn === golfCars[index].angle && light.role === 'police' && light.halfHeight === golfCars[index].h / 2)"), 'turned and sized like the bar of a police car');
  ok(run("golfCars.every(car => car.role === 'parked')"), 'the cars keep their role');
  ok(run('lights.every(light => light.on)'), 'at frame 0 the first colour shows');
  run('frame = 5; drawNow()');
  ok(run('lights.every(light => !light.on)'), 'five frames later the colours swap, as on a police car');
  run('lookAt(0, 0, 800, 600); drawNow()');
  ok(run('lights.length') === 0, 'no light for a car out of view');
  run('lookAt(12000, 8000, 9000, 13000); var second = golfCars[1]; golfCars[1] = null; drawNow()');
  ok(run('lights.length') === 3, 'no light for an empty slot');
  run('golfCars[1] = second; explodeCar(second); drawNow()');
  ok(run('lights.length === 3 && !lights.some(light => light.at === second.x + ":" + second.y)'), 'no light for a blown up car');
  run('quitStory(); drawNow()');
  ok(nothingDrawn(), 'without a mission no light is drawn');
}

console.log('5) the garages of a rob');
{
  const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
  const robStep = STORY_MISSIONS.find(mission => mission.id === 29).steps[0];
  const garages = (...numbers) => marks(...numbers.map(number => [number, robStep.places[number - 1], RIDING]));
  start(robStep);
  run('lookAt(11000, 15000, 3000, 3000); drawNow()');
  ok(run('badges.join()') === garages(1, 2, 3, 4), 'the four garages are numbered, in the guide colour');
  ok(run('rings.join()') === robStep.places.map(place => `${spotOf(place)}/${RIDING}`).join(), 'each with a ring on the spot');
  run(`putPlayerAtPlace('${robStep.places[1]}'); tickStory(); drawNow()`);
  ok(run('badges.join()') === garages(1, 3, 4), 'nothing at the emptied garage');
  run('forget(); drawStoryWorld()');
  ok(nothingDrawn(), 'the world pass draws no garage');
  run("endStoryMission('failed', 'story.fail.down'); drawNow()");
  ok(run('badges.length') === 0, 'without a mission no garage is drawn');
}

finish();
