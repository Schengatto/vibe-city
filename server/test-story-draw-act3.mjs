import { createChecker, REACH_MILO, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
import { GUEST_STEP, ONE, TWO, THREE } from './story-passengers-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createUiSim();
const { run } = sim;

run(`
  var badges = [], rings = [];
  var spotName = (x, y) => Math.round(x + camX) + ':' + Math.round(y + camY);
  var realRing = drawStoryPulseRing, realBadge = drawStoryGuestBadge;
  drawStoryPulseRing = (x, y, color, radius) => { rings.push(spotName(x, y)); realRing(x, y, color, radius); };
  drawStoryGuestBadge = (x, y, number, color) => { badges.push(number + '@' + spotName(x, y + STORY_GUEST_BADGE_RISE)); realBadge(x, y, number, color); };
  var lookAt = (x, y, width, height) => { camX = x; camY = y; vw = width; vh = height; };
  var drawNow = () => { badges.length = 0; rings.length = 0; drawStoryWorld(); };
  var setStatuses = (...statuses) => ${JSON.stringify(GUEST_STEP.guests.map(guest => guest.id))}
    .forEach((id, index) => { storyMission.stepState.guests[id] = statuses[index]; });
`);

const spotOf = place => run(`STORY_PLACES.${place}.x + ':' + STORY_PLACES.${place}.y`);
const marks = (...spots) => spots.map(([number, place]) => `${number}@${spotOf(place)}`).join();
const draw = (...statuses) => run(`setStatuses(...${JSON.stringify(statuses)}); drawNow()`);
const nothingDrawn = () => run('badges.length + rings.length') === 0;
const start = step => {
  sim.reset();
  sim.startMission([step, SAY_IRIS]);
  run('lookAt(16000, 8000, 5000, 11000)');
};

console.log('1) the markers in each state');
{
  start(GUEST_STEP);
  run('drawNow()');
  ok(run('badges.join()') === marks([1, ONE.pickup], [2, TWO.pickup], [3, THREE.pickup]), 'three waiting guests are marked at their pickups');
  ok(run('rings.join()') === [ONE, TWO, THREE].map(guest => spotOf(guest.pickup)).join(), 'each with a ring on the spot');
  draw('riding', 'waiting', 'riding');
  ok(run('badges.join()') === marks([1, ONE.stop], [2, TWO.pickup], [3, THREE.stop]), 'a riding guest is marked at his stop');
  draw('delivered', 'riding', 'delivered');
  ok(run('badges.join()') === marks([2, TWO.stop]) && run('rings.length') === 1, 'nothing for a delivered guest');
}

console.log('2) nothing elsewhere');
{
  start(GUEST_STEP);
  run('lookAt(0, 0, 800, 600); drawNow()');
  ok(nothingDrawn(), 'out of view nothing is drawn');
  start(REACH_MILO);
  run('drawNow()');
  ok(nothingDrawn(), 'another step draws no guest');
  start(GUEST_STEP);
  run("endStoryMission('failed', 'story.fail.down'); drawNow()");
  ok(run('badges.length') === 0, 'without a mission no guest is drawn');
}

finish();
