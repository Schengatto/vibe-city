import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { TAXI_BOOT, bootWith, loadReplayFixture, replayPrefix, runClientScript } from './replay-test-kit.mjs';

const require = createRequire(import.meta.url);
const { createReplayContext, createReplaySim, replayRun, replayBundleSource, REPLAY_FILES, REPLAY_JS_DIR } = require('./replay-runtime.js');
const { SIM_FILES } = require('./sim-runtime.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const firstDifference = (a, b) => a.findIndex((value, index) => value !== b[index]);

const taxi = loadReplayFixture('replay-taxi');
const daily = loadReplayFixture('replay-daily');
const replayFixture = (fixture, betweenTicks) => replayPrefix(fixture.header.boot, fixture.records, fixture.header.frames, betweenTicks);

console.log('1) two fresh contexts, same header and stream');
const dailyA = replayFixture(daily), dailyB = replayFixture(daily);
ok(daily.hashes.length === 6 && same(dailyA.recording.hashes, dailyB.recording.hashes), 'two fresh contexts give the same 6 hashes');
ok(same(dailyA.recording.hashes, daily.hashes), 'the replay hashes equal the hashes the client recorded');
ok(dailyA.score === daily.expect.score && dailyA.score > 0, `the daily replay score equals the client score (${daily.expect.score})`);
ok(same(dailyA.recording.records, daily.records), 'the replay re-records the same input stream');

console.log('2) cosmetic randomness and camera shake do not touch the hashes');
const burnCosmetics = (read, tick) => read(`for (let i = 0; i < ${1 + (tick % 7)}; i++) fxRandom(); shake(9, 20); updateCamera();`);
const taxiPlain = replayFixture(taxi), taxiBurned = replayFixture(taxi, burnCosmetics);
ok(same(taxiPlain.recording.hashes, taxi.hashes), 'the taxi replay equals the client hashes');
ok(same(taxiBurned.recording.hashes, taxiPlain.recording.hashes), 'burning fxRandom and shaking the camera between ticks keeps every hash');
ok(taxi.expect.maxMultiplier > 1 && taxiPlain.maxMultiplier === taxi.expect.maxMultiplier, `the combo multiplier reaches x${taxi.expect.maxMultiplier} in the replay too`);
ok(taxiPlain.score === taxi.expect.score && taxiBurned.score === taxi.expect.score, `the combo run replay score equals the client score (${taxi.expect.score})`);

console.log('3) one input bit or one mutator changes the hashes');
const flipAt = taxi.records.findIndex(record => record.kind === 1 && record.t > 650);
const flipped = taxi.records.map((record, index) => index === flipAt ? { ...record, value: record.value ^ 1 } : record);
const flippedRun = replayPrefix(TAXI_BOOT, flipped, 1800);
const flipCheckpoint = Math.floor(taxi.records[flipAt].t / 600);
ok(firstDifference(flippedRun.recording.hashes, taxi.hashes) === flipCheckpoint, `a flipped dirs bit at tick ${taxi.records[flipAt].t} changes the hash from checkpoint ${flipCheckpoint}`);
const mutated = replayPrefix(bootWith({ mutators: ['traffic2x'] }), taxi.records, 600);
ok(mutated.recording.hashes[0] !== taxi.hashes[0], 'a different mutator changes the first checkpoint hash');

console.log('4) the client input path and the replay glue agree');
const tap = code => client => { client.press(code); client.release(code); };
const hold = code => client => client.press(code);
const lift = code => client => client.release(code);
const PATROL_SCRIPT = new Map([
  [5, [tap('KeyE')]], [8, [hold('KeyW'), client => client.aim(0.7)]], [20, [client => client.mouseDown()]], [21, [client => client.mouseUp()]],
  [30, [lift('KeyW'), hold('KeyS')]], [44, [lift('KeyS'), tap('KeyE')]], [50, [hold('KeyW'), hold('KeyD')]], [90, [lift('KeyD'), tap('Space')]],
  [150, [tap('KeyM')]], [180, [tap('KeyM')]], [200, [client => client.resize(1024, 600)]], [250, [tap('Digit3')]],
  [300, [lift('KeyW'), hold('KeyS')]], [340, [lift('KeyS'), tap('KeyE')]], [360, [hold('KeyA')]], [380, [lift('KeyA')]],
]);
const patrolBoot = bootWith({ job: 'patrol' });
const patrolClient = runClientScript(patrolBoot, PATROL_SCRIPT, 660);
const patrolReplay = replayPrefix(patrolBoot, patrolClient.recording.records, 660);
const kindsUsed = new Set(patrolClient.recording.records.map(record => record.kind));
ok([1, 2, 3, 5, 6].every(kind => kindsUsed.has(kind)), 'the scripted patrol run records dirs, fire, aim, actions and a resize');
ok(patrolClient.recording.hashes.length === 2 && same(patrolReplay.recording.hashes, patrolClient.recording.hashes), 'the SP recorder fed by input.js listeners equals the replay glue hashes');
ok(patrolReplay.score === patrolClient.score, 'the patrol replay score equals the client score');

console.log('5) simStateHash golden value');
const hashContext = vm.createContext({
  frame: 1234, matchElapsedFrames: 1200, timeLeft: 16800, random: { state: () => 0x9e3779b9 }, jobRandom: { state: () => 42 },
  cash: 250.4, wantedHeat: 1.25, fires: [{}], coins: [{}, {}],
  taxi: { phase: 'ride', pay: 35, timer: 400.5 }, pizza: { phase: 'idle', pay: 0, timer: 0 }, rescue: { phase: 'pickup' },
  patrol: { phase: 'chase', pay: 60, timer: 90 }, firejob: { phase: 'mystery', pay: 1, timer: 2 },
  trucker: { phase: 'haul', timer: 300.25 },
});
vm.runInContext(fs.readFileSync(new URL('../js/sim/sim-hash.js', import.meta.url), 'utf8'), hashContext);
vm.runInContext(`var cars = [{ x: 100.2, y: 200.7, angle: -1.5708, speed: 3.25, health: 80 }, { x: 5, y: 6, angle: 0, speed: 0, health: 100 }];
  var peds = [{ x: 10.5, y: 11.49 }]; var player = { x: 101, y: 202, health: 97.5, score: 120, car: cars[0] };`, hashContext);
const goldenHash = vm.runInContext('simStateHash()', hashContext);
ok(goldenHash === 2675644242, `the fixed state hashes to the golden value (got ${goldenHash})`);
vm.runInContext('player.x += 0.01', hashContext);
ok(vm.runInContext('simStateHash()', hashContext) === goldenHash, 'a drift below the 1/8 px quantum keeps the hash');
vm.runInContext('player.car.speed += 0.01', hashContext);
ok(vm.runInContext('simStateHash()', hashContext) !== goldenHash, 'a speed change of 0.01 changes the hash');

console.log('6) boot validation and limits');
const header = boot => ({ v: 1, build: 'test', frames: 600, boot });
const shapeDetail = boot => { const result = replayRun(header(boot), []); return result.reason === 'replay_shape' ? result.detail : 'accepted'; };
const REJECTED_BOOTS = [
  [null, 'boot'], [bootWith({ extra: 1 }), 'unknown_key'], [(({ touch, ...rest }) => rest)(TAXI_BOOT), 'missing_key'],
  [bootWith({ roomCode: 'ab' }), 'roomCode'], [bootWith({ roomCode: 'TOOLONGROOMCODE' }), 'roomCode'], [bootWith({ mode: 'race' }), 'mode'],
  [bootWith({ job: 'chef' }), 'job'], [bootWith({ minutes: 60 }), 'minutes'], [bootWith({ peace: 0 }), 'peace'], [bootWith({ police: 'yes' }), 'police'],
  [bootWith({ rules: 3 }), 'rules'], [bootWith({ view: [1280] }), 'view'], [bootWith({ view: [1280.5, 720] }), 'view'], [bootWith({ view: [32, 720] }), 'view'],
  [bootWith({ view: [99999, 720] }), 'view'], [bootWith({ touch: 2 }), 'touch'], [bootWith({ mutators: ['moonGravity'] }), 'mutators'],
  [bootWith({ mutators: ['night', 'night'] }), 'mutators'], [bootWith({ mutators: 'night' }), 'mutators'], [bootWith({ challengeId: 'daily:2026-12-05' }), 'challengeId'],
  [bootWith({ mode: 'daily', challengeId: null }), 'challengeId'], [bootWith({ mode: 'daily', challengeId: 'weekly:2026-W49' }), 'challengeId'],
  [bootWith({ mode: 'daily', challengeId: 'daily:2026-13-45' }), 'challengeId'],
];
for (const [boot, detail] of REJECTED_BOOTS) ok(shapeDetail(boot) === detail, `boot rejected as replay_shape:${detail}`);
let thrown = null;
try { createReplaySim(header(bootWith({ job: 'chef' }))); } catch (error) { thrown = error; }
ok(thrown && thrown.reason === 'replay_shape' && thrown.detail === 'job', 'createReplaySim throws replay_shape for a bad boot');
ok(same(replayRun({ ...header(TAXI_BOOT), frames: 5 * 3600 + 601 }, []), { ok: false, reason: 'replay_budget', detail: 'frames_over_cap' }), 'frames past minutes*3600+600 are refused before booting');
const badFrames = [undefined, 0].map(frames => replayRun({ ...header(TAXI_BOOT), frames }, []));
ok(badFrames.every(result => same(result, { ok: false, reason: 'replay_shape', detail: 'frames' })), 'undefined and 0 header frames are refused as replay_shape:frames');
const taxiRun = replayRun(taxi.header, taxi.records);
ok(taxiRun.ok && taxiRun.ticks === taxi.header.frames && same(taxiRun.hashes, taxi.hashes) && taxiRun.score === taxi.expect.score, 'replayRun stops at header.frames with the client hashes and score');
const CUT_FRAMES = 1500;
const cutRun = replayRun({ ...taxi.header, frames: CUT_FRAMES }, taxi.records.filter(record => record.t < CUT_FRAMES));
const cutPrefix = replayPrefix(taxi.header.boot, taxi.records, CUT_FRAMES);
ok(cutRun.ok && cutRun.ticks === CUT_FRAMES && cutRun.hashes.length === Math.ceil(CUT_FRAMES / 600), 'a shorter recording replays only its ticks and yields ceil(frames/600) hashes');
ok(same(cutRun.hashes, cutPrefix.recording.hashes) && same(cutRun.hashes.slice(0, 2), taxi.hashes.slice(0, 2)), 'the cut replay hashes match the recorded prefix');
ok(same(replayRun(header(TAXI_BOOT), [], { budgetMs: 1e-6 }), { ok: false, reason: 'replay_budget', detail: 'wall_budget' }), 'a run over the wall budget stops with replay_budget');
const badRecord = replayRun({ ...header(TAXI_BOOT), frames: 5 }, [{ t: 0, kind: 99, value: 0 }], { tickCap: 5 });
ok(badRecord.ok === false && badRecord.reason === 'replay_error', 'an exception inside the sim maps to replay_error');

console.log('7) bundle wiring');
const indexOrder = [...fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').matchAll(/<script src="js\/([^"]+)"/g)].map(match => match[1]);
const extras = REPLAY_FILES.filter(file => !SIM_FILES.includes(file) && file !== 'sim/replay-glue.js');
const extraPositions = extras.map(file => indexOrder.indexOf(file));
ok(extraPositions.every((position, index) => position >= 0 && (index === 0 || position > extraPositions[index - 1])), 'the replay extras are index.html scripts in index.html order');
ok(SIM_FILES.indexOf('sim/sim-hash.js') === SIM_FILES.indexOf('gameplay/gameplay-loop.js') + 1, 'sim-hash.js follows gameplay-loop.js in SIM_FILES');
const shiftRead = createReplayContext(TAXI_BOOT, { testReader: true }).__replayRead;
ok(same(shiftRead("SHIFT_JOBS.filter(job => job !== 'trucker')"), shiftRead('CHALLENGE_JOB_IDS')), 'the challenge job list is SHIFT_JOBS without the trucker');

console.log('8) the wrapped bundle hides its names unless a test asks for the reader');
const WRAP_HEAD = '(function(){const Math=globalThis.Math;\n', WRAP_TAIL = '\n})();';
const defaultBundle = replayBundleSource(), readerBundle = replayBundleSource({ testReader: true });
ok(defaultBundle.startsWith(WRAP_HEAD) && defaultBundle.endsWith(WRAP_TAIL) && !defaultBundle.includes('__replayRead'), 'the default bundle is one function with a local Math and no reader');
ok(readerBundle.startsWith(WRAP_HEAD) && readerBundle.endsWith(WRAP_TAIL) && readerBundle.includes('__replayRead'), 'the reader bundle adds the reader inside the same function');
const exposedNames = context => vm.runInContext('[typeof runState, typeof SHIFT_JOBS, typeof __replayRead]', context).join();
const plainBefore = createReplayContext(TAXI_BOOT);
const readerContext = createReplayContext(TAXI_BOOT, { testReader: true });
const plainAfter = createReplayContext(TAXI_BOOT);
ok([plainBefore, plainAfter].every(context => exposedNames(context) === 'undefined,undefined,undefined'), 'a default context exposes neither runState nor __replayRead, also after a reader context exists');
ok(readerContext.__replayRead('SHIFT_JOBS.length') > 0 && readerContext.__replayRead('simFrameFeed = null') === null, 'with testReader the reader reads and assigns inner names');
const readerAssignments = [];
const readerSpy = Object.defineProperty({}, '__replayRead', { set: value => readerAssignments.push(typeof value) });
createReplaySim(header(TAXI_BOOT), { contextOverrides: { testReader: true, ['__proto__']: readerSpy } });
ok(readerAssignments.length === 0, 'createReplaySim ignores a testReader override and never installs the reader');
createReplayContext(TAXI_BOOT, { testReader: true, ['__proto__']: readerSpy });
ok(same(readerAssignments, ['function']), 'the spy sees the reader when createReplayContext is asked for it');

console.log('9) no replay file reads a name through the global object');
const GLOBAL_TOKEN = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|(?<![\w$.])(window|globalThis|self)(?![\w$])/g;
const ALLOWED_TAIL = /^\s*(?:\.\s*([A-Za-z_$][\w$]*)(?![\w$])|\[\s*(['"`])([^'"`]*)\2\s*\])/;
const ALLOWED_GLOBAL_ACCESS = new Set(['window.visualViewport', 'globalThis.ISLAND_SEED_NONCE', 'globalThis.ARENA_JSON', 'globalThis.__replay']);
function isAllowedUse(source, match) {
  const tail = source.slice(match.index + match[0].length), head = source.slice(0, match.index);
  if (/typeof\s+$/.test(head) || (/[{,]\s*$/.test(head) && /^\s*:/.test(tail))) return true;
  const access = ALLOWED_TAIL.exec(tail);
  return !!access && ALLOWED_GLOBAL_ACCESS.has(match[1] + '.' + (access[1] || access[3]));
}
const forbiddenAccesses = source => [...source.matchAll(GLOBAL_TOKEN)].filter(match => match[1] && !isAllowedUse(source, match)).map(match => source.slice(match.index, match.index + 24));
const FORBIDDEN_FORMS = ['window.innerWidth', 'self["fooBar"]', 'globalThis[name]', 'window . scrollY', 'window?.visualViewport', 'globalThis?.["ARENA_JSON"]', 'const { a } = globalThis;', 'const g = globalThis;', 'f(self)', 'window["visualViewport" + x]', 'globalThis.ARENA_JSON2', 'globalThis\n  .other'];
const ALLOWED_FORMS = ['globalThis.__replay = 1', 'window["visualViewport"]', 'globalThis . ARENA_JSON', 'typeof window !== "undefined"', 'const myself = 1; selfie.y', 'thing.self.x; obj.window', "'window'; \"globalThis\"; `self`", '// self\n/* window */', '({ self: 1, window: 2 })'];
ok(FORBIDDEN_FORMS.every(form => forbiddenAccesses(form).length === 1), 'the matcher reports dot, bracket, dynamic, optional chaining, destructuring, alias, argument and computed-key uses');
ok(ALLOWED_FORMS.every(form => forbiddenAccesses(form).length === 0), 'the matcher lets the four allowed names, typeof checks, property names, strings and comments pass');
const violations = REPLAY_FILES.flatMap(file => forbiddenAccesses(fs.readFileSync(path.join(REPLAY_JS_DIR, file), 'utf8')).map(access => file + ': ' + access));
ok(violations.length === 0, 'no file of REPLAY_FILES uses window, globalThis or self except the four allowed reads' + (violations.length ? ' ' + violations.join(', ') : ''));
const plantedViolation = fs.readFileSync(path.join(REPLAY_JS_DIR, REPLAY_FILES[0]), 'utf8') + '\nconst planted = window["runState"];';
ok(forbiddenAccesses(plantedViolation).length === 1, 'a planted bracket read in a replay file is reported');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
