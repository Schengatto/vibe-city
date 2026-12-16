import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

export const T = 32;
export const DOOR_A = { x: 20.5 * T, y: 21.5 * T };

export function createCounter() {
  const counter = { pass: 0, fail: 0 };
  counter.ok = (cond, msg) => {
    if (cond) { counter.pass++; console.log('  OK ', msg); } else { counter.fail++; console.log('  XX FAIL:', msg); }
  };
  counter.finish = () => {
    console.log(`\n${counter.pass} passed, ${counter.fail} failed`);
    process.exit(counter.fail ? 1 : 0);
  };
  return counter;
}

export function createXmasRunHarness() {
  const events = [];
  const handlers = {};
  const randomSequence = [0.5];
  const stored = {};
  const sandbox = {
    Math, Date, Number,
    T, IS_ISLAND: false, WORLD_W: 6400, WORLD_H: 4800, SHIFT_SPAWN_MAX_DISTANCE: 340, SHIFT_RULES_VERSION: 4, SHIFT_MINUTES: 5,
    bldgs: [], cars: [], events, handlers, runModes: {}, isXmasRun: () => true,
    player: { x: 0, y: 0, car: { speed: 0 } },
    runState: null, frame: 0, timeLeft: 18000, gameMinutes: 0, policeOn: true, missionsOn: true, wanted: 3, wantedHeat: 9,
    worldChunks: new Map([['0,0', 1]]), startCalls: [], parkingCalls: [], seated: [], wreckChecks: 0, pops: [],
    gameEvents: {
      emit: (type, payload) => events.push({ type, frame: sandbox.frame, ...payload }),
      on: (type, handler) => { (handlers[type] ||= []).push(handler); },
    },
    jobRandom: () => randomSequence[0],
    scorePop: points => sandbox.pops.push(points),
    endShiftOnVehicleLoss: () => { sandbox.wreckChecks++; },
    updateStars: () => {},
    makeSleigh: spot => ({ isSleigh: true, ...spot }),
    randomParkingNear: (...args) => { sandbox.parkingCalls.push(args); return { x: 100, y: 200, angle: 0 }; },
    seatPlayerIn: car => sandbox.seated.push(car),
    setInterval: () => 1, clearInterval: () => {},
    $: () => null, t: key => key, formatRunScore: value => String(value),
    store: { get: (key, fallback) => (key in stored ? stored[key] : fallback), set: (key, value) => { stored[key] = value; } },
  };
  const context = vm.createContext(sandbox);
  const run = code => vm.runInContext(code, context);
  for (const file of ['race/race-track.js', 'world/building-doors.js', 'events/xmas-event.js','runs/mutators.js', 'runs/run-log.js', 'events/xmas-gifts.js', 'events/xmas-run.js']) {
    vm.runInContext(readSource(file), context, { filename: file });
  }
  const house = (tile, face = 0, style = 'house') => ({ x0: tile, y0: tile, x1: tile, y1: tile, face, style });
  const placePlayerAt = (x, y, speed = 0) => { sandbox.player.x = x; sandbox.player.y = y; sandbox.player.car = { speed }; };
  const names = () => events.map(event => event.type + ':' + (event.reason || event.job || ''));
  return { sandbox, run, events, handlers, randomSequence, stored, house, placePlayerAt, names };
}
