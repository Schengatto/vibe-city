import { createRequire } from 'node:module';
import { createChecker, REACH_MILO } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const CHOICE_STEP = STORY_MISSIONS.find(mission => mission.id === 25).steps[1];
const { ok, finish } = createChecker();
const sim = createUiSim();
const { run } = sim;

run(`
  var rings = [], names = [], arcs = [];
  var spotName = (x, y) => Math.round(x + camX) + ':' + Math.round(y + camY);
  var realRing = drawStoryPulseRing, realName = drawStoryChoiceName, realArc = drawStoryChoiceArc;
  drawStoryPulseRing = (x, y, color, radius) => { realRing(x, y, color, radius); rings.push([spotName(x, y), color, radius, ctx.lineWidth].join('|')); };
  drawStoryChoiceName = (x, y, who) => { names.push(who + '@' + Math.round(x + camX)); realName(x, y, who); };
  drawStoryChoiceArc = (x, y, share) => { arcs.push(spotName(x, y) + '|' + share); realArc(x, y, share); };
  var lookAtTable = () => { camX = 7200; camY = 12000; vw = 900; vh = 700; };
  function drawWorld() { rings.length = 0; names.length = 0; arcs.length = 0; drawStoryWorld(); }
`);

const spotOf = place => run(`STORY_PLACES.${place}.x + ':' + STORY_PLACES.${place}.y`);
const nothingDrawn = () => run('rings.length + names.length + arcs.length') === 0;
const start = step => {
  sim.reset();
  run('lookAtTable(); putPlayerAtPlace("restaurantTable")');
  sim.startMission([step]);
  run('tickStory()');
};

console.log('1) the two options look the same');
{
  start(CHOICE_STEP);
  run('drawWorld()');
  const [first, second] = run('rings.join(";")').split(';').map(ring => ring.split('|'));
  ok(run('rings.length') === 2 && first[0] === spotOf('restaurantQiu') && second[0] === spotOf('restaurantFerro'), 'a ring at each option');
  ok(first.slice(1).join() === second.slice(1).join(), 'same colour, size and weight');
  ok(run('names.join()') === 'qiu@7520,ferro@7680', 'each with its name');
  ok(run('arcs.length') === 0, 'no progress away from both');
}

console.log('2) the progress arc grows on the ring of the option');
{
  run("putPlayerAtPlace('restaurantFerro', 20); for (let n = 0; n < 30; n++) tickStory(); drawWorld()");
  ok(run('arcs.join()') === `${spotOf('restaurantFerro')}|0.5`, 'half way after 30 ticks');
  start(CHOICE_STEP);
  run("endStoryMission('abandoned'); putPlayerAtPlace('restaurantQiu', 20)");
  sim.startMission([CHOICE_STEP]);
  run('for (let n = 0; n < 30; n++) tickStory(); drawWorld()');
  ok(run('arcs.join()') === `${spotOf('restaurantQiu')}|0.1`, 'a tenth after 30 ticks when near from the start');
}

console.log('3) the time left is on the mission line');
{
  start(CHOICE_STEP);
  run('drawStoryGuide()');
  ok(run('guideCalls.at(-1).label === t("story.tableForThree.line2") + " · 0:40"'), 'the line ends with the clock');
}

console.log('4) nothing elsewhere');
{
  start(CHOICE_STEP);
  run('camX = 0; camY = 0; vw = 800; vh = 600; drawWorld()');
  ok(nothingDrawn(), 'out of view nothing is drawn');
  start(REACH_MILO);
  run('drawWorld()');
  ok(nothingDrawn(), 'another step draws no option');
  start(CHOICE_STEP);
  run("endStoryMission('failed', 'story.fail.down'); drawWorld()");
  ok(run('names.length + arcs.length') === 0, 'after the mission no option is drawn');
}

finish();
