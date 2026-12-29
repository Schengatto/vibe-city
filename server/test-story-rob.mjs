import { createRequire } from 'node:module';
import { createChecker, createRuntimeSim, SAY_IRIS } from './story-runtime-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
const ROB_STEP = STORY_MISSIONS.find(mission => mission.id === 29).steps[0];
const [ONE, TWO, THREE, FOUR] = ROB_STEP.places;
const ALARM_TICKS = 2700;

const { ok, finish } = createChecker();
const sim = createRuntimeSim();
const { run } = sim;

run(`
  var routeCalls = 0;
  const realRouteTo = storyRouteTo;
  storyRouteTo = (...args) => { routeCalls++; return realRouteTo(...args); };
  var targetKey = () => Object.keys(STORY_PLACES).find(key => STORY_PLACES[key] === storyMissionTarget());
  var standAt = (placeKey, offsetX = 0) => {
    putPlayerAtPlace(placeKey, offsetX);
    if (player.car) { player.car.x = player.x; player.car.y = player.y; }
  };
  var visit = (placeKey, offsetX) => { standAt(placeKey, offsetX); tickStory(); };
  var sitInCar = () => { const car = makeParked(player.x, player.y, 0); cars.push(car); seatTestPlayerIn(car); };
  var emptiedNow = () => storyMission.stepState.emptied.join();
  var nearestByRoad = placeKeys => placeKeys
    .map(key => ({ key, road: storyRoadDistance(realRouteTo(player.x, player.y), STORY_PLACES[key].x, STORY_PLACES[key].y) }))
    .sort((first, second) => first.road - second.road)[0].key;
`);

const start = () => {
  sim.reset();
  run("putPlayerAtPlace('phoneAuction')");
  sim.startMission([ROB_STEP, SAY_IRIS]);
};
const visit = (...places) => places.forEach(place => run(`visit('${place}')`));
const stepIndex = () => run('storyMission && storyMission.stepIndex');
const isActive = () => run('isStoryActive()');
const line = () => run('storyMissionLine()');
const text = (key, values) => run(`t('${key}', ${JSON.stringify(values || {})})`);
const robLine = (done, seconds) => text('story.line.rob', { done, total: 4, seconds });

console.log('1) any order');
start();
visit(THREE, ONE, FOUR);
ok(run('emptiedNow()') === [THREE, ONE, FOUR].join() && stepIndex() === 0, 'three garages in a free order');
visit(THREE);
ok(run('emptiedNow()') === [THREE, ONE, FOUR].join(), 'an emptied garage counts once');
visit(TWO);
ok(stepIndex() === 1, 'the fourth one ends the step');

console.log('2) no time passes before the first garage');
start();
run('matchElapsedFrames += 100000; tickStory()');
ok(isActive() && run('storyMission.stepState.alarmFrame === null && storyMission.deadlineFrame === null'), 'no alarm and no deadline');
ok(line() === text(ROB_STEP.line), 'the line of the step shows');

console.log('3) the alarm');
start();
visit(ONE);
ok(run('storyMission.stepState.alarmFrame - matchElapsedFrames') === ALARM_TICKS, `the alarm is ${ALARM_TICKS} ticks after the first garage`);
visit(TWO, THREE);
run(`matchElapsedFrames += ${ALARM_TICKS}; visit('${FOUR}')`);
ok(stepIndex() === 1, 'the last garage at the tick of the alarm is in time');
start();
visit(ONE, TWO, THREE);
run(`matchElapsedFrames += ${ALARM_TICKS - 1}; standAt('phoneAuction'); tickStory()`);
ok(isActive(), 'one tick before the alarm the step goes on');
run('matchElapsedFrames += 1; tickStory()');
ok(!isActive() && run('storyEnds.at(-1).reasonKey') === 'story.fail.alarm', 'at the alarm with one garage left it fails');
start();
visit(ONE, TWO, THREE);
run(`for (let tick = 0; tick <= ${ALARM_TICKS} && storyMission; tick++) { matchElapsedFrames++; tickStory(); }; visit('${FOUR}')`);
ok(!isActive() && run('storyEnds.length === 1 && storyEnds[0].reasonKey') === 'story.fail.alarm', 'ticking frame by frame, a garage at tick 2701 is too late');

console.log('4) stopped in a vehicle or on foot');
start();
run(`standAt('${ONE}'); sitInCar(); player.car.speed = 3; tickStory()`);
ok(run('emptiedNow()') === '' && line() === text('story.need.stop'), 'a moving car empties nothing and the line says why');
run('player.car.speed = 0; tickStory()');
ok(run('emptiedNow()') === ONE, 'stopped, it empties the garage');
run(`visit('${TWO}', 100)`);
ok(run('emptiedNow()') === [ONE, TWO].join(), 'a car works from 100 px');
run(`player.car = null; visit('${THREE}', 100)`);
ok(run('emptiedNow()') === [ONE, TWO].join(), 'on foot 100 px is too far');
visit(THREE);
ok(run('emptiedNow()') === [ONE, TWO, THREE].join(), 'on foot at the door it works');

console.log('5) the target');
start();
const targetIsNearest = left => run('targetKey()') === run(`nearestByRoad(${JSON.stringify(left)})`);
ok(targetIsNearest([ONE, TWO, THREE, FOUR]), `the nearest garage by road at the start (${run('targetKey()')})`);
run('routeCalls = 0; for (let tick = 0; tick < 30; tick++) tickStory()');
ok(run('routeCalls') === 0, 'no route while nothing changes');
const left = [ONE, TWO, THREE, FOUR];
for (const place of [TWO, FOUR, ONE]) {
  run(`routeCalls = 0; visit('${place}'); tickStory()`);
  left.splice(left.indexOf(place), 1);
  ok(run('routeCalls') === 1 && targetIsNearest(left), `after ${place}: one route, to the nearest one left (${run('targetKey()')})`);
}
run(`routeCalls = 0; visit('${THREE}'); tickStory()`);
ok(run('routeCalls') === 0, `no route after the last garage (${run('routeCalls')})`);

console.log('6) the line');
start();
run(`standAt('${ONE}'); sitInCar(); player.car.speed = 3; tickStory()`);
ok(line() === text('story.need.stop'), 'a need text while something is missing');
run('player.car.speed = 0; tickStory()');
ok(line() === robLine(1, 45), `after the first garage: ${line()}`);
run("matchElapsedFrames += 61; visit('phoneAuction')");
ok(line() === robLine(1, 44), `whole seconds, rounded up: ${line()}`);
run(`matchElapsedFrames += ${ALARM_TICKS}`);
ok(line() === robLine(1, 0), `never under 0: ${line()}`);

console.log('7) the worst order fits in the time');
const orders = list => (list.length < 2 ? [list] : list.flatMap(first => orders(list.filter(other => other !== first)).map(rest => [first, ...rest])));
const roadTicks = order => order.slice(1).reduce((total, place, index) => total + run(`(() => {
  const from = STORY_PLACES.${order[index]}, to = STORY_PLACES.${place};
  return storyRoadDistance(storyRouteTo(to.x, to.y), from.x, from.y);
})()`), 0) / run('STORY_PACE_PX_PER_TICK');
const worst = Math.ceil(Math.max(...orders(ROB_STEP.places).map(roadTicks)));
ok(worst <= ROB_STEP.clock * run('STORY_TICKS_PER_SECOND'), `the worst order takes ${worst} ticks of ${ROB_STEP.clock * 60}`);

finish();
