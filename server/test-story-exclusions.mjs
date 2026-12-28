import { createChecker, REACH_MILO } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';

const { ok, finish } = createChecker();

const FETCHED_MISSION = "{ id: 'exclusion-test', index: 0, day: '2026-12-26', job: 'taxi', minutes: 5, mutators: [] }";
const MODES = {
  'network game': { enter: "net = { mode: 'client' }; netActive = () => true" },
  arena: { enter: "ACTIVE_ARENA_ID = 'arena-1'" },
  'challenge run': { enter: "runConfig = { mode: 'shift', job: 'taxi', minutes: 5, mutators: [] }; startRun()" },
  'daily mission': { enter: `startInMatchRun(${FETCHED_MISSION}, makeParked(0, 0, 0))` },
  'survival run': { enter: 'startSurvivalRun()' },
  'other map': { enter: '', roomCode: 'ABCD' },
};

const PROBE = `
  var drawnSpots = 0;
  function armMissionForCar() {} function updateScore() {} function showShiftGoMessage() {} function updateMutatorBadges() {}
  drawStoryBooth = drawStoryMarker = () => { drawnSpots++; };
  function storyTraces() {
    drawnSpots = 0; guideCalls.length = 0; missionLineHistory.length = 0; stubCalls.length = 0;
    for (let index = 0; index < 90; index++) tickStory();
    drawStoryWorld(); drawStoryGuide();
    return {
      actors: liveStoryEntities().length, drawn: drawnSpots, arrows: guideCalls.length, dots: storyMapDots().length,
      rings: stubCalls.filter(call => call.name === 'playPhoneRing').length, offer: storyOffer !== null, mission: isStoryActive(),
    };
  }
  function openEverythingBefore(def) {
    storyProgress = STORY_MISSIONS.filter(other => other.id < def.id).reduce((progress, other) => markStoryDone(progress, other.id), emptyStoryProgress());
  }
`;

const NO_TRACES = JSON.stringify({ actors: 0, drawn: 0, arrows: 0, dots: 0, rings: 0, offer: false, mission: false });

function createExclusionSim(roomCode) {
  const sim = createUiSim({ roomCode });
  sim.run(PROBE);
  sim.reset();
  return sim;
}

function tracesAtEveryTrigger(sim) {
  return JSON.parse(sim.run(`JSON.stringify(STORY_MISSIONS.map(def => {
    openEverythingBefore(def);
    putPlayerAtPlace(def.trigger.place, 10);
    return { id: def.id, traces: storyTraces() };
  }))`));
}

console.log('0) control: free play shows the story');
{
  const rows = tracesAtEveryTrigger(createExclusionSim());
  ok(rows.length > 0 && rows.every(({ traces }) => traces.dots > 0 && traces.drawn > 0), `each of the ${rows.length} triggers has its dot and its marker`);
  ok(rows.some(({ traces }) => traces.actors > 0) && rows.some(({ traces }) => traces.offer), 'people, cars and offers appear');
}

for (const [name, { enter, roomCode }] of Object.entries(MODES)) {
  console.log(`\n${name}`);
  const sim = createExclusionSim(roomCode);
  sim.run(enter);
  const visible = tracesAtEveryTrigger(sim).filter(({ traces }) => JSON.stringify(traces) !== NO_TRACES);
  ok(visible.length === 0, `no trigger, dot, arrow, person, car or ring at any trigger ${JSON.stringify(visible)}`);
  ok(sim.startMission([REACH_MILO]) === false && !sim.run('isStoryActive()'), 'no mission can start');
}

console.log('\nthe mode starts while the story is on screen');
for (const [name, { enter }] of Object.entries(MODES).filter(([, mode]) => !mode.roomCode)) {
  const sim = createExclusionSim();
  sim.run("openEverythingBefore(STORY_MISSIONS[1]); putPlayerAtPlace('sal', 10); tickStory(); tickStory()");
  const offered = sim.run('storyOffer !== null && liveStoryEntities().length > 0');
  sim.run(enter);
  ok(offered && JSON.stringify(sim.run('storyTraces()')) === NO_TRACES, `${name}: the open offer and the people of the story go away`);
}

console.log('\nthe save');
for (const [name, { enter }] of Object.entries(MODES).filter(([, mode]) => !mode.roomCode)) {
  const sim = createExclusionSim();
  sim.run('storyProgress = markStoryDone(emptyStoryProgress(), 1); saveGame()');
  const saved = JSON.stringify([...sim.storage]);
  sim.run(`${enter}; putPlayerAtPlace('sal', 10)`);
  sim.run('storyTraces(); quitStory()');
  ok(saved.includes('story') && JSON.stringify([...sim.storage]) === saved, `${name}: the saved game is not touched`);
  ok(sim.run('storyProgress.done.join()') === '1', `${name}: the progress is not touched`);
}

finish();
