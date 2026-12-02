import vm from 'node:vm';
import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';
import { readSource } from './render-test-kit.mjs';
const { BUNDLE, JS_DIR } = runtime;
const { makeSimStubs } = createRequire(import.meta.url)(JS_DIR + '/sim-stubs.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const raceContext = code => {
  const context = makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: 5000 });
  for (const file of ['job-score.js', 'run.js', 'race-rival.js', 'race.js']) vm.runInContext(readSource(file), context, { filename: file });
  return context;
};

const RACE_SIMULATION = index => `(() => {
  const track = raceTrack(raceGraphFromCity(), RACE_CATALOGUE[${index}].code, ${index});
  const rivals = RACE_RIVALS.map((profile, slot) => makeRaceRival(track, slot + 1, profile));
  const gridOnRoad = rivals.map(car => tileAt(Math.floor(car.x / T), Math.floor(car.y / T)) === ROAD);
  cars.length = 0;
  cars.push(...rivals);
  raceState = { track, rivals, phase: 'racing', next: 0, splits: [], car: rivals[0], dnf: null };
  for (let frames = 0; frames < RACE_DNF_FRAMES && rivals.some(car => car.rival.finishFrame === null); frames++) {
    rivals.forEach(car => updateRaceRival(car, frames));
  }
  return {
    gridOnRoad, parMs: track.parMs, checkpoints: track.checkpoints.length,
    rivals: rivals.map(car => ({ next: car.rival.next, finishFrame: car.rival.finishFrame, ms: car.rival.finishFrame === null ? null : raceFramesToMs(car.rival.finishFrame) })),
  };
})()`;

vm.runInContext('RACE_CATALOGUE', raceContext('PHRBR2')).forEach(({ code, time }, index) => {
  const label = `${code}#${index} (${time})`;
  console.log(`race ${label}`);
  const result = JSON.parse(vm.runInContext(`JSON.stringify(${RACE_SIMULATION(index)})`, raceContext(code), { timeout: 60000 }));
  const [first, second] = result.rivals;
  const { gold, silver, bronze } = result.parMs;
  console.log(`   par gold ${gold} / silver ${silver} / bronze ${bronze} ms; rival 0 ${first.ms} ms, rival 1 ${second.ms} ms`);
  ok(result.gridOnRoad.every(Boolean), `${label}: both grid slots are on a ROAD tile`);
  ok(first.finishFrame !== null && second.finishFrame !== null, `${label}: both rivals finish within the DNF limit`);
  ok(result.rivals.every(rival => rival.next === result.checkpoints), `${label}: both rivals pass every checkpoint in order`);
  ok(first.finishFrame !== null && second.finishFrame !== null && first.finishFrame < second.finishFrame, `${label}: rival 0 beats rival 1`);
  ok(first.ms !== null && first.ms >= 0.85 * gold && first.ms <= 1.15 * gold, `${label}: rival 0 within 0.85-1.15 x gold par`);
  ok(second.ms !== null && second.ms > gold && second.ms <= 1.15 * bronze, `${label}: rival 1 between gold par and 1.15 x bronze par`);
});

const TRAFFIC_SIMULATION = laneOffsets => `(() => {
  const track = raceTrack(raceGraphFromCity(), RACE_CATALOGUE[0].code, 0);
  const onRoad = (x, y) => tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD;
  const pointAt = (from, forward, along, offset) => ({ x: from.x + forward.x * along - forward.y * offset, y: from.y + forward.y * along + forward.x * offset });
  const straight = index => {
    const from = track.path[index - 1], to = track.path[index], forward = raceUnitDirection(from, to);
    if (dist(from.x, from.y, to.x, to.y) < 600) return false;
    for (let along = 0; along <= 520; along += 16) {
      if (![LANE, -LANE].every(offset => onRoad(pointAt(from, forward, along, offset).x, pointAt(from, forward, along, offset).y))) return false;
    }
    return true;
  };
  const pathIndex = track.path.findIndex((node, index) => index > 0 && index < track.path.length - 1 && straight(index));
  const from = track.path[pathIndex - 1], forward = raceUnitDirection(from, track.path[pathIndex]);
  const angle = datan2(forward.y, forward.x), blockerAlong = 340;
  const rival = makeRaceRival(track, 1, RACE_RIVALS[0]);
  placeRaceCar(rival, { ...pointAt(from, forward, 60, LANE), angle });
  rival.rival.pathIndex = pathIndex;
  const blockers = ${JSON.stringify(laneOffsets)}.map(offset => { const spot = pointAt(from, forward, blockerAlong, offset); return makeParked(spot.x, spot.y, angle); });
  const blockerStart = blockers.map(car => ({ x: car.x, y: car.y }));
  cars.length = 0;
  cars.push(rival, ...blockers);
  raceState = { track, rivals: [rival], phase: 'racing', next: 0, splits: [], car: rival, dnf: null };
  const alongOf = car => (car.x - from.x) * forward.x + (car.y - from.y) * forward.y;
  let passedFrame = null, maxStuck = 0, maxAlong = 0;
  for (let frame = 0; frame < 150 && passedFrame === null; frame++) {
    updateRaceRival(rival, frame);
    resolveCarCollisions();
    maxStuck = Math.max(maxStuck, rival.rival.stuckFrames);
    maxAlong = Math.max(maxAlong, alongOf(rival));
    if (alongOf(rival) > blockerAlong + rival.w) passedFrame = frame;
  }
  const blockerMoved = Math.max(...blockers.map((car, index) => dist(car.x, car.y, blockerStart[index].x, blockerStart[index].y)));
  return { found: pathIndex > 0, passedFrame, maxStuck, blockerMoved, maxAlong, blockerAlong, finalSpeed: rival.speed, length: rival.w };
})()`;

console.log('rival traffic');
const trafficRun = laneOffsets => JSON.parse(vm.runInContext(`JSON.stringify(${TRAFFIC_SIMULATION(laneOffsets)})`, raceContext('PHRBR2'), { timeout: 60000 }));
const overtake = trafficRun([18]);
ok(overtake.found, 'the first catalogue race has a straight two-lane segment');
ok(overtake.passedFrame !== null, `the rival passes a stopped car in its lane (frame ${overtake.passedFrame})`);
ok(overtake.maxStuck < vm.runInContext('RACE_RIVAL_STUCK_FRAMES', raceContext('PHRBR2')), `the overtake needs no unstick teleport (max stuck ${overtake.maxStuck})`);
ok(overtake.blockerMoved <= 1, `the overtaken car is never touched (moved ${overtake.blockerMoved.toFixed(2)} px)`);
const wall = trafficRun([18, -18]);
ok(wall.passedFrame === null && wall.maxAlong < wall.blockerAlong - wall.length, 'the rival stays behind two cars blocking both lanes');
ok(wall.finalSpeed < 0.2, `the rival brakes to a stop before them (speed ${wall.finalSpeed.toFixed(2)})`);
ok(wall.blockerMoved <= 1, `the blocking cars are never touched (moved ${wall.blockerMoved.toFixed(2)} px)`);

const catchUp = JSON.parse(vm.runInContext(`JSON.stringify((() => {
  const track = raceTrack(raceGraphFromCity(), RACE_CATALOGUE[0].code, 0);
  const rival = makeRaceRival(track, 1, RACE_RIVALS[0]);
  const fast = makeRaceRival(track, 2, { ...RACE_RIVALS[0], cruise: RACE_CAR.top, corner: RACE_CAR.top });
  raceState = { track, rivals: [rival, fast], next: 0 };
  const level = raceRivalTargetSpeed(rival, track.path);
  raceState.next = 1;
  return { level, behind: raceRivalTargetSpeed(rival, track.path), capped: raceRivalTargetSpeed(fast, track.path), top: RACE_CAR.top };
})())`, raceContext('PHRBR2')));
ok(catchUp.behind > catchUp.level && catchUp.behind <= catchUp.top, 'a rival behind the player on checkpoints drives faster, never above the race car top speed');
ok(catchUp.capped === catchUp.top, 'the catch-up boost is capped at the race car top speed');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
