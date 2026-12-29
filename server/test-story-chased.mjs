import { createChecker, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { chasedStep, createChasedSim } from './story-chased-test-helpers.mjs';

const { ok, finish } = createChecker();
const sim = createChasedSim();
const { run } = sim;
const FAR_GOAL = 'lambertiCar';
const startOne = () => {
  sim.startChase([chasedStep(FAR_GOAL), SAY_IRIS]);
  sim.hold(1);
};
const advanceAt = () => {
  run('STORY_PLACES.probeGoal = { x: player.x, y: player.y }');
  sim.hold(1);
};

console.log('1) never more hunters than asked');
for (const size of [1, 2]) {
  sim.startChase([chasedStep(FAR_GOAL, { cars: size }), SAY_IRIS]);
  const most = run(`(() => {
    let most = 0;
    holdPlayerAndTick(900, () => { if (storyMission.chase) most = Math.max(most, chaseList().length, huntersNow().length); });
    return most;
  })()`);
  ok(most === size, `cars ${size}: at most ${most} hunters in 900 ticks`);
}

console.log('2) the same hunters over two steps');
{
  run('STORY_PLACES.probeGoal = { x: -9999, y: -9999 }');
  sim.startChase([chasedStep('probeGoal'), chasedStep(FAR_GOAL), SAY_IRIS]);
  sim.hold(5);
  run('var firstList = [...chaseList()], firstRoute = firstList[0].storyDrive.route');
  advanceAt();
  ok(run('storyMission.stepIndex') === 1 && run('chaseList().length === 2 && chaseList().every((car, index) => car === firstList[index])'), 'the same two cars chase in the next step');
  ok(run('chaseList().every(car => car.storyDrive.route !== firstRoute && car.storyDrive.route === chaseList()[0].storyDrive.route)'), 'they get a new shared route');
}

console.log('3) a destroyed hunter is replaced after 600 ticks');
{
  startOne();
  ok(run('chaseList().length') === 2, 'two hunters in the first tick');
  run('var wreck = chaseList()[0]; wreck.exploded = true');
  sim.hold(1);
  ok(run('chaseList().length === 1 && !chaseList().includes(wreck) && isUnflagged(wreck)'), 'the destroyed one is let go');
  run('var survivor = chaseList()[0]');
  sim.hold(599);
  ok(run('chaseList().length') === 1, 'still one 599 ticks later');
  sim.hold(1);
  ok(run('chaseList().length') === 2, 'two again at 600');
  ok(run('chaseList().some(car => car !== survivor && car !== wreck)'), 'the second one is a new car');
}

console.log('4) the other ways to be lost');
{
  const lost = breakIt => {
    startOne();
    run(`matchElapsedFrames += 61 - matchElapsedFrames % 60; var hunter = chaseList()[0]; ${breakIt}; tickStory()`);
    return run('!chaseList().includes(hunter) && storyMission.chase.hunterNextTry === matchElapsedFrames + 600');
  };
  ok(lost('hunter.x = player.x + 1801; hunter.y = player.y'), '1801 px away is lost');
  run('var survivor = chaseList()[0]');
  sim.hold(599);
  ok(run('chaseList().length === 1 && chaseList()[0] === survivor'), 'only the other one 599 ticks later');
  sim.hold(1);
  ok(run('chaseList().length === 2 && chaseList().some(car => car !== survivor && car !== hunter)'), 'a new car takes its place at 600');
  ok(!lost('hunter.x = player.x + 1799; hunter.y = player.y'), '1799 px away is not');
  ok(lost('hunter.health = Math.floor(hunter.getawayFullHealth * 0.3)'), 'stopped for damage is lost');
  ok(lost('cars.splice(cars.indexOf(hunter), 1)'), 'gone from the cars is lost');
}

console.log('5) both lost and the player far away');
{
  startOne();
  run(`var farSpot = (() => {
    const route = storyRouteTo(player.x, player.y);
    const points = edges.flatMap(edge => [0.2, 0.4, 0.6, 0.8].map(t => edgePos(edge, t)));
    const roadTo = point => storyRoadDistance(route, point.x, point.y);
    const point = points.reduce((best, next) => Math.abs(roadTo(next) - 6000) < Math.abs(roadTo(best) - 6000) ? next : best);
    return { x: point.x, y: point.y, road: roadTo(point) };
  })()`);
  run('chaseList().forEach(car => { car.exploded = true; })');
  sim.hold(1);
  run('putPlayerOnRoad(farSpot.x, farSpot.y)');
  sim.hold(599);
  ok(run('chaseList().length') === 0, 'none before 600 ticks');
  sim.hold(1);
  const roads = run('chaseList().map(car => Math.round(roadToPlayer(car)))');
  ok(roads.length === 2 && roads.every(road => road <= 2400), `two hunters again, ${roads} px by road after the player moved ${Math.round(run('farSpot.road'))} px`);
}

console.log('6) released when the next step has no chase');
{
  run('STORY_PLACES.probeGoal = { x: -9999, y: -9999 }');
  sim.startChase([chasedStep('probeGoal'), SAY_IRIS]);
  sim.hold(5);
  run('var released = [...chaseList()]');
  advanceAt();
  ok(run('storyMission.stepIndex === 1 && !storyMission.chase'), 'the chase ends with the step');
  ok(run('released.length === 2 && released.every(isUnflagged) && storyMission.actors.cars.length === 0'), 'the two cars carry no story flag');
  sim.hold(700);
  ok(run('huntersNow().length') === 0, 'no hunter comes back');
}

console.log('7) none left after the end');
for (const [label, end] of [['passed', "endStoryMission('passed')"], ['failed', "endStoryMission('failed', 'story.fail.time')"], ['quit', 'quitStory()']]) {
  startOne();
  run(`var ended = [...chaseList()]; ${end}`);
  ok(run('ended.length === 2 && ended.every(isUnflagged) && huntersNow().length === 0 && liveStoryEntities().length === 0'), `${label}: no hunter and no flag`);
}

console.log('8) only while the police is off');
{
  sim.startChase([chasedStep(FAR_GOAL, { cars: 2, whenPoliceOff: true }), SAY_IRIS]);
  sim.hold(900);
  ok(run('chaseList().length === 0 && huntersNow().length === 0'), 'none with the police on');
  run('policeOn = false');
  sim.hold(61);
  ok(run('chaseList().length') === 2, 'two with the police off');
  run('var stoodDown = [...chaseList()]; policeOn = true');
  sim.hold(1);
  ok(run('chaseList().length === 0 && stoodDown.every(isUnflagged)'), 'turning the police on releases them');
  ok(run('isStoryActive()'), 'and the mission goes on');
}

console.log('9) a hunter appears out of view when it can');
{
  const BOTH_VIEWS = 10000;
  startOne();
  run(`var allOffsets = [...STORY_HUNTER_OFFSETS], fullView = { width: simViewW, height: simViewH, followsCamera: cameraActive };
    var pointOf = spot => edgePos(edges[spot.edgeIndex], spot.t);
    var boxReach = offset => {
      const spot = storyHunterRoadSpot(offset, {}, 2400, storyClosedEdges());
      return spot ? Math.max(Math.abs(pointOf(spot).x - player.x), Math.abs(pointOf(spot).y - player.y)) : null;
    };
    var usable = allOffsets.filter(offset => boxReach(offset) !== null).sort((a, b) => boxReach(a) - boxReach(b));
    var near = usable[0], far = usable[usable.length - 1];
    var offeredSpot = offset => pointOf(storyHunterRoadSpot(offset, {}, 2400, storyClosedEdges()));
    var onlyOffsets = list => STORY_HUNTER_OFFSETS.splice(0, STORY_HUNTER_OFFSETS.length, ...list);
    var halfwayView = boxReach(near) + boxReach(far) - 2 * STORY_VIEW_MARGIN;`);
  const halfway = run('halfwayView');
  const spotTakenAt = (view, steps, spawn) => {
    sim.startChase(steps);
    run(`cameraActive = false; simViewW = ${view}; simViewH = ${view}; onlyOffsets([near, far]); var expected = { near: offeredSpot(near), far: offeredSpot(far) }`);
    run(spawn);
    return run(`Object.keys(expected).find(key => huntersNow().some(car => dist(car.x, car.y, expected[key].x, expected[key].y) < 40)) || null`);
  };
  const chasing = [chasedStep(FAR_GOAL, { cars: 1 }), SAY_IRIS];
  ok(run('boxReach(far) - boxReach(near)') > 100, 'one spot nearer and one farther to tell apart');
  ok(spotTakenAt(halfway, chasing, 'tickStory()') === 'far', 'the hidden spot wins over the visible one that comes first');
  ok(spotTakenAt(BOTH_VIEWS, chasing, 'tickStory()') === 'near', 'with only visible spots a hunter still comes, on the first one');
  ok(spotTakenAt(halfway, [SAY_IRIS], 'spawnStoryHunters(1, Infinity, {})') === 'near', 'an escape keeps the first valid spot, in view or not');
  run('onlyOffsets(allOffsets); simViewW = fullView.width; simViewH = fullView.height; cameraActive = fullView.followsCamera');
}

console.log('10) no hunter is sent to a player on a closed road');
{
  sim.startChase([chasedStep(FAR_GOAL, { cars: 2 }, { roadblocks: ['golfEast'] }), SAY_IRIS]);
  sim.hold(1);
  run(`var openSpot = { x: player.x, y: player.y }, closedIndex = STORY_ROADBLOCKS.golfEast.edgeIndex;
    var sent = new Set();
    var holdAndCount = ticks => { for (let tick = 0; tick < ticks; tick++) { holdPlayerAndTick(1, null); chaseList().forEach(car => sent.add(car)); } };
    var onClosedRoad = edgePos(edges[closedIndex], 0.5);
    putPlayerOnRoad(onClosedRoad.x, onClosedRoad.y)`);
  ok(run('nearestRoadSpot(player.x, player.y).edgeIndex === closedIndex && storyClosedEdges().has(closedIndex)'), 'the player stands on the closed road');
  run('holdAndCount(3000)');
  ok(run('sent.size <= 2 && chaseList().length === 0'), `${run('sent.size')} hunter cars made in 3000 ticks, ${run('chaseList().length')} chasing`);
  run('putPlayerOnRoad(openSpot.x, openSpot.y)');
  sim.hold(600);
  ok(run('chaseList().length') === 2, 'two hunters come again on an open road');
}

finish();
