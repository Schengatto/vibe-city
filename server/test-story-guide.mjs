import { createChecker, REACH_MILO, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
const { ok, finish } = createChecker();
const sim = createUiSim();
const { run, tick } = sim;
const line = key => run(`t('${key}')`);
const lastLine = () => run('missionLineHistory.at(-1)');
const pass = () => { run('guideCalls.length = 0; missionLineHistory.length = 0'); sim.guidePass(); };
const calls = () => run('guideCalls');
const seconds = label => { const [, minutes, rest] = /· (\d+):(\d\d)$/.exec(label); return Number(minutes) * 60 + Number(rest); };
const place = key => run(`({ x: STORY_PLACES.${key}.x, y: STORY_PLACES.${key}.y })`);
const sameSpot = (target, key) => target.x === place(key).x && target.y === place(key).y;

console.log('1) the line and the guide during a mission');
{
  sim.reset();
  sim.startMission([REACH_MILO]);
  pass();
  ok(calls().length === 1 && sameSpot(calls()[0].target, 'miloHouse'), 'the story is the only caller of drawGuide and points at the goal');
  ok(calls()[0].label === line('story.firstRing.line1') && lastLine() === calls()[0].label, 'after a full guide pass the mission line is the story line');
  run("drawGuide({ x: 0, y: 0 }, '#fff', 'other line'); drawStoryGuide();");
  ok(run('missionLineFrameText') === line('story.firstRing.line1'), 'the story line wins when another guide drew first');
  run("missionLineFrameText = ''");
  sim.reset();
  sim.startMission([{ ...REACH_MILO, slack: 1.5 }]);
  pass();
  const before = seconds(calls()[0].label);
  tick(180);
  pass();
  ok(/^.+ · \d+:\d\d$/.test(calls()[0].label) && seconds(calls()[0].label) < before, 'a timed step adds the time left as m:ss and it counts down');
  sim.reset();
  sim.startMission([SAY_IRIS]);
  pass();
  ok(calls().length === 0 && lastLine() === line('story.firstRing.line3'), 'a step with no target sends its line to setMissionLine');
  run("LANG = 'it'");
  pass();
  ok(lastLine() === line('story.firstRing.line3') && lastLine() !== 'Look around the house', 'the language switched during a mission changes the next line');
  run("LANG = 'en'");
}

console.log('2) a step that needs a vehicle');
{
  sim.reset();
  const step = { type: 'reach', place: 'miloHouse', vehicle: 'taxi', line: 'story.firstRing.line1' };
  sim.startMission([step], { vehicleKey: 'taxi', carPlace: 'taxiStand' });
  pass();
  ok(calls()[0].label === line('story.need.vehicle') && calls()[0].target === run('storyMission.vehicles.taxi'), 'on foot the guide points at the vehicle with the need line');
  run('seatTestPlayerIn(storyMission.vehicles.taxi)');
  pass();
  ok(calls()[0].label === line('story.firstRing.line1') && sameSpot(calls()[0].target, 'miloHouse'), 'in the vehicle it points at the goal again');
  sim.reset();
  sim.startMission([{ type: 'board', vehicle: 'taxi', place: 'taxiStand', line: 'story.unplannedStop.line1' }], { vehicleKey: 'taxi', carPlace: 'taxiStand' });
  pass();
  ok(calls()[0].label === line('story.unplannedStop.line1'), 'a board step keeps its own line');
}

console.log('3) the arrow with no mission');
{
  sim.reset();
  pass();
  ok(calls().length === 1 && sameSpot(calls()[0].target, 'spawnPhone') && calls()[0].label === '', 'a new game points at the first phone with an empty line');
  run("taxi.phase = 'pickup'"); pass();
  ok(calls().length === 0, 'no arrow while a free play job is active');
  run("taxi.phase = 'idle'; phoneFetch = { car: { x: 0, y: 0 } }"); pass();
  ok(calls().length === 0, 'no arrow while a daily fetch is active');
  run('phoneFetch = null');
  run("drawGuide({ x: 0, y: 0 }, '#fff', 'other line')"); run('guideCalls.length = 0; drawStoryGuide()');
  ok(calls().length === 0, 'no arrow when another guide already wrote a line');
  run("missionLineFrameText = ''; started = false"); pass();
  ok(calls().length === 0, 'no arrow when the story is unavailable');
  run('started = true; storyProgress = markStoryDone(emptyStoryProgress(), 1)'); pass();
  const nearest = run(`availableStoryMissions(storyProgress).map(def => STORY_PLACES[def.trigger.place])
    .sort((a, b) => dist(player.x, player.y, a.x, a.y) - dist(player.x, player.y, b.x, b.y))[0]`);
  ok(calls().length === 1 && calls()[0].target.x === nearest.x && calls()[0].target.y === nearest.y, 'it points at the nearest available trigger');
}

console.log('4) minimap dots');
{
  sim.reset();
  const dots = () => run('storyMapDots()');
  ok(dots().length === 1 && sameSpot(dots()[0], 'spawnPhone'), 'a new game shows the first phone');
  const colors = run('Object.values(STORY_TRIGGER_COLORS)');
  ok(colors.length === 3 && new Set(colors).size === 3, 'phone, person and car have three different colours');
  run('storyProgress = markStoryDone(markStoryDone(emptyStoryProgress(), 1), 2)');
  const available = run('availableStoryMissions(storyProgress).map(def => def.trigger.type)');
  ok(dots().length === available.length && dots().length >= 2, 'one dot for every available mission');
  ok(dots().every((dot, index) => dot.color === run(`STORY_TRIGGER_COLORS.${available[index]}`)), 'each dot has the colour of its trigger type');
  const lostSpot = run('storyTriggerSpots()[0]');
  run('player.x = storyTriggerSpots()[0].x; player.y = storyTriggerSpots()[0].y');
  ok(run('nearestStoryTrigger().id === storyTriggerSpots()[0].id'), 'the guide aims at the spot under the player');
  run('storyLostSpots = { [storyTriggerSpots()[0].id]: true }');
  ok(dots().length === available.length - 1 && !dots().some(dot => dot.x === lostSpot.x && dot.y === lostSpot.y), 'a lost spot has no dot');
  ok(run('nearestStoryTrigger() !== null && nearestStoryTrigger().id !== storyTriggerSpots()[0].id'), 'the guide skips a lost spot');
  run('storyLostSpots = {}');
  run('storyProgress = emptyStoryProgress()');
  sim.startMission([REACH_MILO]);
  ok(dots().length === 0, 'the running mission has no dot');
  sim.reset();
  run('started = false');
  ok(dots().length === 0, 'no dots when the story is unavailable');
  run('started = true');
}

console.log('5) world markers');
{
  sim.reset();
  run('storyProgress = markStoryDone(emptyStoryProgress(), 1); camX = 5800; camY = 4300; vw = 1600; vh = 1200');
  run('globalThis.arcCalls = 0; var realSin = Math.sin; Math.sin = value => { arcCalls++; return realSin(value); }');
  run('drawStoryWorld()');
  ok(run('arcCalls') >= 1, 'person and car triggers in view get a pulsing marker');
  run('arcCalls = 0; storyTriggerSpots().forEach(spot => { storyLostSpots[spot.id] = true; }); drawStoryWorld(); storyLostSpots = {}');
  ok(run('arcCalls') === 0, 'a lost spot has no marker');
  run('arcCalls = 0; camX = 0; camY = 0; vw = 400; vh = 300; drawStoryWorld()');
  ok(run('arcCalls') === 0, 'markers out of view are not drawn');
  run('camX = 5800; camY = 4300; vw = 1600; vh = 1200');
  sim.startMission([REACH_MILO]);
  run('arcCalls = 0; drawStoryWorld()');
  ok(run('arcCalls') === 0, 'no markers during a mission');
  run('Math.sin = realSin; camX = 0; camY = 0; vw = 800; vh = 600');
}

finish();
