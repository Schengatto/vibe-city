import { createChecker, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { ROADBLOCK_KEYS } from './story-roadblock-test-helpers.mjs';
import { chasedStep, createChasedSim } from './story-chased-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createChasedSim();
const { run } = sim;
const FAR_GOAL = 'lambertiCar';
const BRIDGES = [
  { key: 'golfEast', x: 16016, y: 10972 }, { key: 'coralEast', x: 16016, y: 16196 }, { key: 'pelican', x: 12816, y: 20819 },
];
const BY_THE_WATER = { x: 17844, y: 6492 };
const BEFORE_THE_BRIDGE = 15630;

run(`
  var spawnRoads = [];
  const realSpawnHunters = spawnStoryHunters;
  spawnStoryHunters = (...args) => {
    const created = realSpawnHunters(...args);
    spawnRoads.push(...created.map(roadToPlayer));
    return created;
  };
  var keepOffsetsAcross = bridgeX => {
    const closed = storyClosedEdges();
    const across = STORY_HUNTER_OFFSETS.filter(offset => {
      const spot = storyHunterRoadSpot(offset, {}, Infinity, closed);
      return spot && (edgePos(edges[spot.edgeIndex], spot.t).x - bridgeX) * (player.x - bridgeX) < 0;
    });
    allOffsets = STORY_HUNTER_OFFSETS.splice(0, STORY_HUNTER_OFFSETS.length, ...across);
    return across.length;
  };
  var allOffsets = [];
  var restoreOffsets = () => STORY_HUNTER_OFFSETS.splice(0, STORY_HUNTER_OFFSETS.length, ...allOffsets);
`);

console.log('1) not beyond water when the road is long');
{
  sim.startChase([chasedStep(FAR_GOAL), SAY_IRIS], BY_THE_WATER.x, BY_THE_WATER.y);
  run('spawnRoads.length = 0');
  sim.hold(1);
  const roads = run('spawnRoads.map(Math.round)');
  ok(roads.length === 2 && roads.every(road => road <= 2400), `both within 2400 px by road (${roads})`);
  sim.startChase([SAY_IRIS], BY_THE_WATER.x, BY_THE_WATER.y);
  const unlimited = Math.round(run('roadToPlayer(spawnStoryHunters(1)[0])'));
  ok(unlimited > 2400, `without the limit the first spot is ${unlimited} px by road`);
}

console.log('2) not beyond a closed bridge');
for (const { key, y } of BRIDGES.slice(0, 2)) {
  sim.startChase([chasedStep(FAR_GOAL, { cars: 2 }, { roadblocks: [key] }), SAY_IRIS], BEFORE_THE_BRIDGE, y);
  const across = run('keepOffsetsAcross(16016)');
  sim.hold(300);
  ok(across > 0 && run('chaseList().length') === 0, `${key}: nobody appears across it (${across} spots there)`);
  const unlimited = Math.round(run('roadToPlayer(spawnStoryHunters(1, Infinity, storyMission.chase)[0])'));
  ok(unlimited > 2400, `${key}: without the limit one would, ${unlimited} px by road`);
  run('restoreOffsets()');
}

console.log('3) cut off by a closed bridge');
{
  const cutOff = extra => {
    sim.startChase([chasedStep(FAR_GOAL, { cars: 2 }, extra), SAY_IRIS], BEFORE_THE_BRIDGE, 10972);
    sim.hold(1);
    run(`var stranded = chaseList()[0]; matchElapsedFrames += 60 - matchElapsedFrames % 60;
      Object.assign(stranded, { x: 16400, y: 10972, edge: nearestRoadSpot(16400, 10972).edgeIndex }); tickStory()`);
    return run('!chaseList().includes(stranded)');
  };
  ok(!cutOff({}), 'with the bridge open a hunter on the far bank stays');
  ok(cutOff({ roadblocks: ['golfEast'] }), 'with the bridge closed it is let go');
  sim.hold(600);
  ok(run('chaseList().length') === 2, 'and replaced');
}

console.log('4) never on a closed edge');
{
  const straight = [], byRoad = [];
  for (const { key, x, y } of BRIDGES) {
    for (const offsetX of [-500, -150, 150, 500]) {
      const onTheClosedRoad = Math.abs(offsetX) < 500;
      sim.startChase([chasedStep(FAR_GOAL, { cars: 2 }, { roadblocks: ROADBLOCK_KEYS }), SAY_IRIS]);
      run(`player.x = ${x + offsetX}; player.y = ${y}; spawnRoads.length = 0`);
      const seen = run(`(() => {
        const closed = storyClosedEdges(), known = new Set(), streaks = new Map(), straight = [];
        let spawnedOn = 0, longest = 0;
        holdPlayerAndTick(900, () => {
          for (const car of chaseList()) {
            if (!known.has(car)) {
              known.add(car);
              straight.push(Math.round(distanceToPlayer(car)));
              if (closed.has(car.edge)) spawnedOn++;
            }
            streaks.set(car, closed.has(car.edge) ? (streaks.get(car) || 0) + 1 : 0);
            longest = Math.max(longest, streaks.get(car));
          }
        });
        tickStory();
        return { count: known.size, spawnedOn, longest, straight, left: chaseList().filter(car => closed.has(car.edge)).length };
      })()`);
      straight.push(...seen.straight);
      byRoad.push(...run('spawnRoads.map(Math.round)'));
      ok((onTheClosedRoad ? seen.count === 0 : seen.count >= 2) && seen.spawnedOn === 0 && seen.longest <= 1 && seen.left === 0,
        `${key} ${offsetX}: ${seen.count} hunters, ${seen.spawnedOn} appear on a closed edge, ${seen.longest} ticks on one at most`);
    }
  }
  ok(byRoad.every(road => road <= 2400), `every hunter appears within 2400 px by road`);
  console.log(`  hunters appear ${Math.min(...straight)}-${Math.max(...straight)} px away, ${Math.min(...byRoad)}-${Math.max(...byRoad)} px by road`);
}

console.log('5) no spot on a closed edge');
{
  const onTheBridge = roadblocks => {
    sim.startChase([{ type: 'reach', place: FAR_GOAL, roadblocks, line: 'story.salsBill.line1' }, SAY_IRIS], 15300, 10972);
    return run(`(() => {
      const all = STORY_HUNTER_OFFSETS.splice(0, STORY_HUNTER_OFFSETS.length);
      STORY_HUNTER_OFFSETS.push(...all.filter(offset => storyHunterRoadSpot(offset, {}, Infinity, new Set())?.edgeIndex === 718));
      const found = { offsets: STORY_HUNTER_OFFSETS.length, hunters: spawnStoryHunters(1, Infinity, {}).length };
      STORY_HUNTER_OFFSETS.splice(0, STORY_HUNTER_OFFSETS.length, ...all);
      return found;
    })()`);
  };
  const open = onTheBridge([]), closed = onTheBridge(['golfEast']);
  ok(open.offsets > 0 && open.hunters === 1, `a hunter can appear on the open bridge (${open.offsets} spots)`);
  ok(closed.offsets > 0 && closed.hunters === 0, 'none appears there once it is closed');
}

finish();
