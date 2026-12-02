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
  for (const file of ['job-score.js', 'run.js', 'race-rival-traffic.js', 'race-rival.js', 'race.js']) vm.runInContext(readSource(file), context, { filename: file });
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

const TRAFFIC_SIMULATION = ({ others, frames = 150 }) => `(() => {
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
  const angle = datan2(forward.y, forward.x), others = ${JSON.stringify(others)};
  const blockerAlong = Math.max(...others.filter(other => !other.speed).map(other => other.along));
  const rival = makeRaceRival(track, 1, RACE_RIVALS[0]);
  placeRaceCar(rival, { ...pointAt(from, forward, 60, LANE), angle });
  rival.rival.pathIndex = pathIndex;
  const blockers = others.map(({ along, offset, speed = 0 }) => {
    const spot = pointAt(from, forward, along, offset), car = makeParked(spot.x, spot.y, speed ? angle + Math.PI : angle);
    return Object.assign(car, { speed, role: speed ? 'traffic' : 'parked' });
  });
  const parked = blockers.filter(car => !car.speed), parkedStart = parked.map(car => ({ x: car.x, y: car.y }));
  cars.length = 0;
  cars.push(rival, ...blockers);
  raceState = { track, rivals: [rival], phase: 'racing', next: 0, splits: [], car: rival, dnf: null };
  const alongOf = car => (car.x - from.x) * forward.x + (car.y - from.y) * forward.y;
  let passedFrame = null, maxStuck = 0, maxAlong = 0, unsticks = 0, worstStep = 0, trafficGap = Infinity;
  for (let frame = 0; frame < ${frames} && passedFrame === null; frame++) {
    others.forEach((other, index) => { if (frame === other.leaveAt) cars.splice(cars.indexOf(blockers[index]), 1); });
    blockers.forEach(car => { car.x += Math.cos(car.angle) * car.speed; car.y += Math.sin(car.angle) * car.speed; });
    const before = alongOf(rival);
    updateRaceRival(rival, frame);
    resolveCarCollisions();
    const step = alongOf(rival) - before;
    if (step > RACE_CAR.top * 2) unsticks++;
    worstStep = Math.min(worstStep, step);
    blockers.filter(car => car.speed && cars.includes(car)).forEach(car => { trafficGap = Math.min(trafficGap, dist(car.x, car.y, rival.x, rival.y)); });
    maxStuck = Math.max(maxStuck, rival.rival.stuckFrames);
    if (!unsticks) maxAlong = Math.max(maxAlong, alongOf(rival));
    if (alongOf(rival) > blockerAlong + rival.w) passedFrame = frame;
  }
  const blockerMoved = Math.max(...parked.map((car, index) => dist(car.x, car.y, parkedStart[index].x, parkedStart[index].y)));
  return { found: pathIndex > 0, passedFrame, maxStuck, blockerMoved, maxAlong, blockerAlong, finalSpeed: rival.speed, length: rival.w, unsticks, worstStep, trafficGap, finalLane: rival.rival.laneOffset };
})()`;

console.log('rival traffic');
const trafficRun = scenario => JSON.parse(vm.runInContext(`JSON.stringify(${TRAFFIC_SIMULATION(scenario)})`, raceContext('PHRBR2'), { timeout: 60000 }));
const stuckLimit = vm.runInContext('RACE_RIVAL_STUCK_FRAMES', raceContext('PHRBR2'));
const overtake = trafficRun({ others: [{ along: 340, offset: 18 }] });
ok(overtake.found, 'the first catalogue race has a straight two-lane segment');
ok(overtake.passedFrame !== null, `the rival passes a stopped car in its lane (frame ${overtake.passedFrame})`);
ok(overtake.maxStuck < stuckLimit, `the overtake needs no unstick teleport (max stuck ${overtake.maxStuck})`);
ok(overtake.blockerMoved <= 1, `the overtaken car is never touched (moved ${overtake.blockerMoved.toFixed(2)} px)`);
const waited = trafficRun({ others: [{ along: 280, offset: 18 }, { along: 350, offset: -18, speed: 2, leaveAt: 80 }], frames: 400 });
ok(waited.passedFrame !== null && waited.unsticks === 0, `a rival held back by oncoming traffic pulls out around the stopped car once the lane clears (frame ${waited.passedFrame})`);
ok(waited.blockerMoved <= 1 && waited.worstStep > -1, `the waiting rival never touches the stopped car nor rolls back (moved ${waited.blockerMoved.toFixed(2)} px, worst step ${waited.worstStep.toFixed(2)} px)`);
const headOn = trafficRun({ others: [{ along: 340, offset: 18 }, { along: 520, offset: -18, speed: 2.5 }], frames: 80 });
ok(headOn.finalLane === 18 && headOn.trafficGap > headOn.length, `a rival that meets oncoming traffic before reaching the stopped car falls back to its lane (closest ${headOn.trafficGap.toFixed(0)} px)`);
const wall = trafficRun({ others: [{ along: 340, offset: 18 }, { along: 340, offset: -18 }], frames: 120 });
ok(wall.passedFrame === null && wall.maxAlong < wall.blockerAlong - wall.length, 'the rival stays behind two cars blocking both lanes');
ok(wall.finalSpeed < 0.2, `the rival brakes to a stop before them (speed ${wall.finalSpeed.toFixed(2)})`);
ok(wall.blockerMoved <= 1, `the blocking cars are never touched (moved ${wall.blockerMoved.toFixed(2)} px)`);
const unstuck = trafficRun({ others: [{ along: 340, offset: 18 }, { along: 340, offset: -18 }], frames: 600 });
ok(unstuck.passedFrame !== null && unstuck.unsticks === 1, `a rival stuck behind both lanes is placed past them once, not looped (unsticks ${unstuck.unsticks})`);
ok(unstuck.worstStep > -1, `the unstick never moves the rival back along the path (worst step ${unstuck.worstStep.toFixed(2)} px)`);
ok(unstuck.blockerMoved <= 1, `the blocking cars are never touched (moved ${unstuck.blockerMoved.toFixed(2)} px)`);

const checkpointUnstick = JSON.parse(vm.runInContext(`JSON.stringify((() => {
  const track = raceTrack(raceGraphFromCity(), RACE_CATALOGUE[0].code, 0);
  const segmentLength = index => dist(track.path[index - 1].x, track.path[index - 1].y, track.path[index].x, track.path[index].y);
  const nodeIndex = track.path.findIndex((node, index) => index > 0 && index < track.path.length - 1 && segmentLength(index) >= 200
    && track.checkpoints.slice(0, -1).some(checkpoint => checkpoint.x === node.x && checkpoint.y === node.y));
  const checkpointIndex = track.checkpoints.findIndex(checkpoint => checkpoint.x === track.path[nodeIndex].x && checkpoint.y === track.path[nodeIndex].y);
  const from = track.path[nodeIndex - 1], forward = raceUnitDirection(from, track.path[nodeIndex]), length = segmentLength(nodeIndex);
  const pointAt = (along, offset) => ({ x: from.x + forward.x * along - forward.y * offset, y: from.y + forward.y * along + forward.x * offset });
  const rival = makeRaceRival(track, 1, RACE_RIVALS[0]);
  placeRaceCar(rival, { ...pointAt(length - 150, LANE), angle: datan2(forward.y, forward.x) });
  Object.assign(rival.rival, { pathIndex: nodeIndex, next: checkpointIndex, stuckFrames: RACE_RIVAL_STUCK_FRAMES - 1 });
  const blockers = [LANE, -LANE].map(offset => makeParked(pointAt(length - 20, offset).x, pointAt(length - 20, offset).y, 0));
  cars.length = 0;
  cars.push(rival, ...blockers);
  raceState = { track, rivals: [rival], phase: 'racing', next: 0, splits: [], car: rival, dnf: null };
  const before = { x: rival.x, y: rival.y };
  unstickRaceRival(rival, track, 0, 1);
  return { checkpointIndex, nodeIndex, next: rival.rival.next, pathIndex: rival.rival.pathIndex, moved: dist(before.x, before.y, rival.x, rival.y),
    clear: Math.min(...blockers.map(car => dist(car.x, car.y, rival.x, rival.y))), finishFrame: rival.rival.finishFrame };
})())`, raceContext('PHRBR2')));
ok(checkpointUnstick.nodeIndex > 0 && checkpointUnstick.moved > 150, `an unstick next to a checkpoint places the rival past the blockage on the next path segment (moved ${checkpointUnstick.moved.toFixed(0)} px)`);
ok(checkpointUnstick.next === checkpointUnstick.checkpointIndex + 1 && checkpointUnstick.pathIndex === checkpointUnstick.nodeIndex + 1, 'the checkpoint the unstick drives through is credited, the next one is not');
ok(checkpointUnstick.clear >= 60 && checkpointUnstick.finishFrame === null, 'the unstick spot is clear of the blocking cars');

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
