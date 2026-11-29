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
  for (const file of ['job-score.js', 'run.js', 'race.js']) vm.runInContext(readSource(file), context, { filename: file });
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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
