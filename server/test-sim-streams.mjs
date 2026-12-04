import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource, extractTopLevel } from './render-test-kit.mjs';
const { BUNDLE, SIM_FILES } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const parseFileList = (source, name) => {
  const match = new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(source);
  return match ? [...match[1].matchAll(/'([^']+)'/g)].map(entry => entry[1]) : null;
};
const countMathRandom = source => (source.match(/Math\.random\(/g) || []).length;

console.log('1) no Math.random in the simulation files');
const runtimeList = parseFileList(fs.readFileSync(path.join(import.meta.dirname, 'sim-runtime.js'), 'utf8'), 'SIM_FILES');
const workerList = parseFileList(readSource('sim-worker.js'), 'SIM_SCRIPT_FILES');
ok(runtimeList && runtimeList.length > 10 && runtimeList.join() === SIM_FILES.join(), `SIM_FILES parsed from sim-runtime.js (${runtimeList && runtimeList.length} files)`);
ok(workerList && workerList.join() === runtimeList.join(), 'sim-worker.js SIM_SCRIPT_FILES equals sim-runtime.js SIM_FILES');
const coreSource = readSource('core/core.js');
const mintStart = coreSource.indexOf('const ROOM_CODE = ROOM_FROM_URL ||');
const mintEnd = coreSource.indexOf('})();', mintStart);
const roomCodeMint = mintStart >= 0 && mintEnd > mintStart ? coreSource.slice(mintStart, mintEnd) : '';
ok(countMathRandom(roomCodeMint) === 2, 'the core.js room-code mint keeps its 2 Math.random calls');
for (const file of runtimeList) {
  const source = file === 'core/core.js' ? coreSource.replace(roomCodeMint, '') : readSource(file);
  ok(countMathRandom(source) === 0, `${file} has no Math.random${file === 'core/core.js' ? ' outside the room-code mint' : ''}`);
}
const ENGINE_DEPENDENT_MATH = /Math\.(sin|cos|tan|atan2|hypot|exp|pow|log|asin|acos|atan|cbrt)\b/;
ok(runtimeList[0] === 'core/dmath.js', 'dmath.js loads first in SIM_FILES');
for (const file of runtimeList.filter(file => file !== 'core/dmath.js')) {
  ok(!ENGINE_DEPENDENT_MATH.test(readSource(file)), `${file} uses dmath.js instead of engine-dependent Math functions`);
}

console.log('2) cosmetic code draws only from the FX stream');
const functionBody = (source, name) => {
  const start = source.search(new RegExp(`^function ${name}\\(`, 'm'));
  if (start < 0) throw new Error(`function not found: ${name}`);
  const open = source.indexOf('{', source.indexOf(')', start));
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`unbalanced body: ${name}`);
};
const SHARED_STREAM_DRAW = /(?<![\w.])(rnd|rndi|pick|random)\(|Math\.random\(/;
const FX_DRAW = /\bfx(Rnd|Rndi|Pick|Random)\(/;
ok(!SHARED_STREAM_DRAW.test('fxRnd(0, 1) + fxRndi(0, 1) + fxPick([1]) + fxRandom()'), 'the shared-stream pattern does not match the fx helpers');
ok(SHARED_STREAM_DRAW.test('rnd(0, 1)') && SHARED_STREAM_DRAW.test('a + pick(list)') && SHARED_STREAM_DRAW.test('Math.random()'), 'the shared-stream pattern matches rnd, pick and Math.random');
const FX_FUNCTIONS = {
  'gameplay/gameplay-fx.js': ['spawnBlood', 'spawnSparks', 'spawnMuzzle', 'spawnExplosion'],
  'gameplay/gameplay-peds.js': ['pedSay'],
  'gameplay/gameplay-car-damage.js': ['updateBurningCars'],
  'gameplay/gameplay-pickups.js': ['updateCoins'],
  'gameplay/gameplay-loop.js': ['updateCamera'],
  'missions/missions.js': ['updateFires'],
  'world/army.js': ['updateRockets'],
};
for (const [file, names] of Object.entries(FX_FUNCTIONS)) {
  const source = readSource(file);
  for (const name of names) {
    const body = functionBody(source, name);
    ok(FX_DRAW.test(body) && !SHARED_STREAM_DRAW.test(body), `${file} ${name} draws only from the FX stream`);
  }
}
for (const name of ['fxRnd', 'fxRndi', 'fxPick']) {
  const helper = extractTopLevel(coreSource, name);
  ok(!/(?<![\w.])(rnd|rndi|pick|random)\(/.test(helper), `${name} does not touch the SIM stream`);
}

console.log('3) stream state, reset and golden values');
const coreContext = vm.createContext({});
vm.runInContext(['hashStr', 'makeRandomStream', 'mulberry32'].map(name => extractTopLevel(coreSource, name)).join('\n'), coreContext);
const GOLDEN = {
  0: [0.26642920868471265, 0.0003297457005828619, 0.2232720274478197, 0.1462021479383111],
  1: [0.6270739405881613, 0.002735721180215478, 0.5274470399599522, 0.9810509674716741],
  3735928559: [0.9413696140982211, 0.26719574979506433, 0.772033357527107, 0.35816076025366783],
};
const draw = (factory, seed) => JSON.stringify(vm.runInContext(`(() => { const next = ${factory}(${seed}); return [next(), next(), next(), next()]; })()`, coreContext));
for (const [seed, expected] of Object.entries(GOLDEN)) {
  ok(draw('mulberry32', seed) === JSON.stringify(expected), `mulberry32(${seed}) golden values unchanged`);
  ok(draw('makeRandomStream', seed) === JSON.stringify(expected), `makeRandomStream(${seed}) matches the mulberry32 golden values`);
}
ok(draw('makeRandomStream', 'hashStr("ABC123")') === JSON.stringify([0.892764909658581, 0.8865442343521863, 0.5969380328897387, 0.22780787758529186]), 'the room-code seed gives the same city stream as before');

const context = vm.createContext(stubs.makeSimStubs('STRM01', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
const run = expr => vm.runInContext(expr, context);

const roundTrip = run(`(() => {
  for (let k = 0; k < 7; k++) random();
  const saved = random.state();
  const first = [random(), random(), random()];
  random.reset(saved);
  return { saved, first, replay: [random(), random(), random()], unsigned: saved === saved >>> 0 };
})()`);
ok(JSON.stringify(roundTrip.first) === JSON.stringify(roundTrip.replay), 'reset(state()) replays the same draws');
ok(roundTrip.unsigned, 'state() is a uint32');

const replay = run(`(() => {
  const sequence = interleavedFxDraws => {
    resetSimRandom();
    const draws = [];
    for (let k = 0; k < 20; k++) { for (let f = 0; f < interleavedFxDraws; f++) { fxRandom(); fxRnd(0, 1); fxRndi(0, 9); fxPick([1, 2, 3]); } draws.push(random()); }
    return JSON.stringify(draws);
  };
  const expected = makeRandomStream(hashStr(ROOM_CODE + ':SIM'));
  return { quiet: sequence(0), noisy: sequence(5), seeded: JSON.stringify(Array.from({ length: 20 }, () => expected())) };
})()`);
ok(replay.quiet === replay.noisy, 'same SIM sequence whatever the FX draws in between');
ok(replay.quiet === replay.seeded, 'resetSimRandom seeds the SIM stream with ROOM_CODE:SIM');

const isolation = run(`(() => {
  resetSimRandom();
  const ped = makePed(player.x, player.y, 'civ');
  const before = random.state();
  pedSay(ped, SAY_GREET, '#20242e', true);
  spawnBlood(10, 10); spawnSparks(10, 10, 4); spawnMuzzle(10, 10, 0.5); spawnExplosion(10, 10);
  shake(5, 3); updateCamera();
  return { before, after: random.state(), fxDiffers: fxRandom.state() !== random.state() };
})()`);
ok(isolation.before === isolation.after, 'speech, particles and camera shake leave the SIM stream untouched');
ok(isolation.fxDiffers, 'the FX stream is a separate stream');

console.log('4) the sim ignores the screen size and the camera shake');
const simSignature = ({ screen = null, shaking = false, camera = false }) => {
  const simContext = vm.createContext(stubs.makeSimStubs('VIEW01', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(BUNDLE, simContext, { timeout: 5000 });
  return JSON.parse(vm.runInContext(`(() => {
    __sim.addPlayer('viewer', 0, 'viewer');
    ${screen ? `vw = ${screen[0]}; vh = ${screen[1]};` : ''}
    for (let tick = 0; tick < 600; tick++) {
      if (${shaking} && tick % 20 === 0) shake(9, 12);
      tickWorld();
      if (${camera}) updateCamera();
    }
    return JSON.stringify({ peds: peds.map(p => [p.x, p.y]), cars: cars.map(c => [c.x, c.y]), coins: coins.map(c => [c.x, c.y]), random: random.state() });
  })()`, simContext, { timeout: 30000 }));
};
const defaultScreen = simSignature({});
ok(defaultScreen.peds.length > 0 && defaultScreen.cars.length > 0, `the sim spawned peds and cars (${defaultScreen.peds.length}, ${defaultScreen.cars.length})`);
ok(JSON.stringify(simSignature({ screen: [1920, 400] })) === JSON.stringify(defaultScreen), 'a different screen size leaves the headless sim unchanged');
ok(JSON.stringify(simSignature({ shaking: true, camera: true })) === JSON.stringify(simSignature({ camera: true })), 'camera shake leaves the sim unchanged');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
