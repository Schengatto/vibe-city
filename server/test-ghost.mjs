import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readSource } from './render-test-kit.mjs';

const require = createRequire(import.meta.url);
const { GHOST_SAMPLE_FRAMES, GHOST_MAX_CHARS, ghostEncode, ghostDecode, ghostSampleAt } = require('../js/ghost.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const TURN = Math.PI * 2;
const angleStep = angle => ((Math.round(angle * 256 / TURN) % 256) + 256) % 256;
const quantized = samples => samples.map(({ x, y, a }) => ({ x: Math.round(x), y: Math.round(y), a: angleStep(a) * TURN / 256 }));
const sameSamples = (left, right) => left.length === right.length && left.every((sample, index) => sample.x === right[index].x && sample.y === right[index].y && sample.a === right[index].a);
const near = (left, right) => Math.abs(left - right) < 1e-9;

console.log('1) constants');
ok(GHOST_SAMPLE_FRAMES === 6 && GHOST_MAX_CHARS === 16384, 'sample every 6 frames, 16384 chars cap');

console.log('2) round trip');
const drive = [{ x: 1000.4, y: 2000.6, a: 0.3 }, { x: 1030.2, y: 1990.1, a: 0.5 }, { x: 1060.7, y: 1985.5, a: -0.2 }, { x: 1061, y: 1985, a: 7 }];
const driveText = ghostEncode(drive);
ok(typeof driveText === 'string' && /^[A-Za-z0-9_-]+$/.test(driveText), 'encode returns base64url text');
ok(driveText.length === Math.ceil((5 + 3 * 3) * 4 / 3), 'first sample 5 bytes, each next sample 3 bytes, no padding');
const driveDecoded = ghostDecode(driveText);
ok(driveDecoded && sameSamples(driveDecoded, quantized(drive)), 'decode returns the quantized samples exactly');
ok(driveDecoded.every(({ x, y }) => Number.isInteger(x) && Number.isInteger(y)), 'decoded coordinates are integers');
ok(ghostEncode(driveDecoded) === driveText, 'encoding a decoded ghost gives the same text');
ok(ghostEncode([{ x: 5, y: 6, a: 0 }]) !== null && sameSamples(ghostDecode(ghostEncode([{ x: 5, y: 6, a: 0 }])), [{ x: 5, y: 6, a: 0 }]), 'a single sample round trips');

console.log('3) angle wrap');
const stepAngle = step => step * TURN / 256;
const wrap = [
  { x: 100, y: 100, a: stepAngle(255) + 0.001 }, { x: 101, y: 100, a: stepAngle(1) }, { x: 102, y: 100, a: -stepAngle(2) },
  { x: 103, y: 100, a: -Math.PI * 3 }, { x: 104, y: 100, a: TURN * 2 + stepAngle(5) }, { x: 105, y: 100, a: TURN - 0.001 },
];
const wrapDecoded = ghostDecode(ghostEncode(wrap));
ok(wrapDecoded && sameSamples(wrapDecoded, quantized(wrap)), 'angles near 2π, past 0, negative and over several turns round trip as wrapped steps');
ok(wrapDecoded.map(({ a }) => Math.round(a * 256 / TURN)).join() === '255,1,254,128,5,0', 'steps 255 to 1, 1 to 254 and back to 0 wrap through 0');
ok(wrapDecoded.every(({ a }) => a >= 0 && a < TURN), 'decoded angles stay in [0, 2π)');
const halfTurn = ghostDecode(ghostEncode([{ x: 0, y: 0, a: 0 }, { x: 0, y: 0, a: Math.PI }, { x: 0, y: 0, a: 0 }]));
ok(near(halfTurn[1].a, Math.PI) && halfTurn[2].a === 0, 'a half-turn step and back decode exactly');

console.log('4) step limit');
ok(ghostEncode([{ x: 500, y: 500, a: 0 }, { x: 628, y: 500, a: 0 }]) === null, 'a step of 128 px on x is refused');
ok(ghostEncode([{ x: 500, y: 500, a: 0 }, { x: 500, y: 372, a: 0 }]) === null, 'a step of -128 px on y is refused');
const longestStep = ghostDecode(ghostEncode([{ x: 500, y: 500, a: 0 }, { x: 627, y: 373, a: 0 }]));
ok(longestStep && longestStep[1].x === 627 && longestStep[1].y === 373, 'a step of 127 px is accepted');
ok(ghostEncode([{ x: 500, y: 500, a: 0 }, { x: 627.4, y: 500, a: 0 }, { x: 754.4, y: 500, a: 0 }]) !== null
  && ghostEncode([{ x: 500, y: 500, a: 0 }, { x: 627.4, y: 500, a: 0 }, { x: 754.6, y: 500, a: 0 }]) === null, 'steps are measured from the quantized previous sample');
ok(ghostEncode([]) === null && ghostEncode(null) === null, 'empty samples are refused');
ok(ghostEncode([{ x: 1, y: 1, a: NaN }]) === null && ghostEncode([{ x: -1, y: 1, a: 0 }]) === null && ghostEncode([{ x: 70000, y: 1, a: 0 }]) === null, 'a non-finite or out-of-range sample is refused');

console.log('5) decode refuses bad input');
ok(ghostDecode(driveText.slice(0, -1)) === null, 'truncated text refused');
ok(ghostDecode(driveText.slice(0, -3)) === null, 'text cut inside a sample refused');
ok(ghostDecode(ghostEncode([{ x: 1, y: 1, a: 0 }]).slice(0, 6)) === null, 'text shorter than the first sample refused');
ok(ghostDecode(driveText.slice(0, -2) + '!' + driveText.slice(-1)) === null && ghostDecode(driveText.replace(/./, '+')) === null && ghostDecode(driveText.replace(/./, '/')) === null, 'chars outside base64url refused');
ok(ghostDecode(driveText + '=') === null && ghostDecode(driveText + '==') === null, 'padding = refused');
ok(ghostDecode('') === null && ghostDecode(null) === null && ghostDecode(42) === null && ghostDecode({}) === null, 'empty and non-string refused');
ok(ghostDecode('A'.repeat(GHOST_MAX_CHARS + 4)) === null, 'text longer than the cap refused');
ok(ghostDecode('AAAAA') === null, 'impossible base64 length refused');

console.log('6) six-minute drive');
const centerX = 10000, centerY = 10000, step = 6.2 * GHOST_SAMPLE_FRAMES, radius = 3000;
const longDrive = Array.from({ length: 3600 }, (_, index) => {
  const theta = index * step / radius;
  return { x: centerX + radius * Math.cos(theta), y: centerY + radius * Math.sin(theta), a: theta + Math.PI / 2 };
});
const longText = ghostEncode(longDrive);
ok(typeof longText === 'string' && longText.length < GHOST_MAX_CHARS, '3600 samples at 6.2 px/frame along a curve encode under 16384 chars (' + (longText && longText.length) + ')');
ok(sameSamples(ghostDecode(longText), quantized(longDrive)), 'the long drive round trips without drift');
ok(ghostEncode(Array.from({ length: 5500 }, () => ({ x: 1, y: 1, a: 0 }))) === null, 'a ghost over the cap is refused');

console.log('7) interpolation');
const line = [{ x: 0, y: 0, a: 0 }, { x: 60, y: 30, a: 1 }, { x: 120, y: 30, a: 1 }];
const middle = ghostSampleAt(line, 3);
ok(middle.x === 30 && middle.y === 15 && near(middle.a, 0.5), 'midpoint between two samples is linear');
ok(ghostSampleAt(line, 6).x === 60 && ghostSampleAt(line, 9).x === 90, 'samples are 6 frames apart');
const wrapPair = [{ x: 0, y: 0, a: TURN - 0.1 }, { x: 0, y: 0, a: 0.1 }];
const shortWay = ghostSampleAt(wrapPair, 3).a;
ok(near(Math.cos(shortWay), 1) && near(Math.sin(shortWay), 0), 'angle interpolates the short way around 0');
const backPair = [{ x: 0, y: 0, a: 0.1 }, { x: 0, y: 0, a: TURN - 0.1 }];
ok(near(ghostSampleAt(backPair, 3).a, 0), 'angle interpolates the short way backwards through 0');
ok(near(ghostSampleAt([{ x: 0, y: 0, a: 3 }, { x: 0, y: 0, a: -3 }], 3).a, Math.PI) , 'angle interpolates the short way across ±π');
const before = ghostSampleAt(line, -40), after = ghostSampleAt(line, 999);
ok(before.x === 0 && before.y === 0 && before.a === 0, 'a frame before 0 gives the first sample');
ok(after.x === 120 && after.y === 30 && after.a === 1, 'a frame past the end gives the last sample');
ok(ghostSampleAt(line, 12).x === 120, 'the last sample frame gives the last sample');

console.log('8) race ghosts');
const context = vm.createContext({ console });
vm.runInContext(`
  var matchElapsedFrames = 0;
  var store = { data: {}, get(key, fallback) { return key in this.data ? this.data[key] : fallback; }, set(key, value) { this.data[key] = value; } };
  var t = key => key;
  var dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  var player = { car: null };
  var cars = [];
  var dcos = Math.cos, dsin = Math.sin, T = 32, LANE = 18, ROAD = 0, tileAt = () => ROAD;
`, context);
for (const file of ['game-events.js', 'job-score.js', 'run.js', 'race-track.js', 'ghost.js', 'race-rival-traffic.js', 'race-rival.js', 'race.js']) vm.runInContext(readSource(file), context, { filename: file });
const evaluate = source => JSON.parse(vm.runInContext(`JSON.stringify(${source})`, context));
const STUB_TRACK = `{ code: 'PRACE1', index: 0, start: { x: 100, y: 100, angle: 0 }, checkpoints: [{ x: 1000, y: 100 }], parMs: { gold: 60000, silver: 70000, bronze: 80000 } }`;

const lru = evaluate(`(() => {
  const ghosts = { broken: null };
  for (let index = 0; index < 14; index++) ghosts['race:G:' + index] = { ghost: 'x', at: 1000 + index };
  return Object.keys(trimRaceGhosts(ghosts, RACE_GHOSTS_LIMIT)).sort();
})()`);
ok(lru.length === 12 && !lru.includes('race:G:0') && !lru.includes('race:G:1') && !lru.includes('broken') && lru.includes('race:G:13'), 'LRU keeps the 12 most recent ghosts by date');

const recording = evaluate(`(() => {
  const state = { car: { x: 0, y: 0, angle: 0 }, recording: [] };
  for (let frames = 0; frames <= 20; frames++) { state.car.x = frames; recordRaceGhost(state, frames); }
  const periodic = state.recording.map(sample => sample.x);
  recordRaceGhostFinish(state, 20);
  const finished = state.recording.map(sample => sample.x);
  const aligned = { car: { x: 0, y: 0, angle: 0 }, recording: [] };
  for (let frames = 0; frames <= 18; frames++) { aligned.car.x = frames; recordRaceGhost(aligned, frames); }
  recordRaceGhostFinish(aligned, 18);
  return { periodic, finished, aligned: aligned.recording.map(sample => sample.x) };
})()`);
ok(recording.periodic.join() === '0,6,12,18', 'the recorder samples on GO and every 6 frames');
ok(recording.finished.join() === '0,6,12,18,20' && recording.aligned.join() === '0,6,12,18', 'the finish appends the final sample once');

const saving = evaluate(`(() => {
  gameEvents.enabled = true;
  const id = 'race:PRACE1:0';
  const recordingOf = x => [{ x, y: 100, a: 0 }, { x: x + 30, y: 100, a: 0 }];
  const finish = (ms, samples, mutators) => {
    runConfig = { mode: 'race', roomCode: 'PRACE1', race: 0, ghost: 'pb', mutators };
    raceState = { track: ${STUB_TRACK}, phase: 'racing', goFrame: 0, next: 1, splits: [10], car: {}, rivals: [], best: null, recording: samples, dnf: null };
    gameEvents.emit('run:end', { mode: 'race', score: ms, medal: 'gold', complete: true });
    return store.data.raceGhosts && store.data.raceGhosts[id] ? JSON.stringify(store.data.raceGhosts[id]) : null;
  };
  const first = finish(60000, recordingOf(100), []);
  const slower = finish(61000, recordingOf(200), []);
  const withMutators = finish(50000, recordingOf(300), ['fog']);
  runConfig.mutators = [];
  raceState.phase = 'racing';
  gameEvents.emit('run:end', { mode: 'race', score: 40000, medal: 'gold', complete: false });
  const dnf = store.data.raceGhosts[id] ? JSON.stringify(store.data.raceGhosts[id]) : null;
  const tooFar = finish(55000, [{ x: 100, y: 100, a: 0 }, { x: 400, y: 100, a: 0 }], []);
  const tooFarKeyKept = Object.prototype.hasOwnProperty.call(store.data.raceGhosts, id);
  const faster = finish(54000, recordingOf(500), []);
  return { first, slower, withMutators, dnf, tooFar, tooFarKeyKept, faster, bestMs: store.data.raceBests[id].ms, decodedFaster: ghostDecode(store.data.raceGhosts[id].ghost) };
})()`);
const firstEntry = JSON.parse(saving.first);
ok(firstEntry && typeof firstEntry.ghost === 'string' && Number.isFinite(firstEntry.at), 'a first PB writes raceGhosts[id] = { ghost, at }');
ok(saving.slower === saving.first && saving.withMutators === saving.first && saving.dnf === saving.first, 'a slower run, a run with mutators and a DNF never write the ghost');
ok(saving.tooFar === null && saving.tooFarKeyKept === false, 'a faster PB whose recording has a step over 127 px drops the stale ghost');
ok(saving.bestMs === 54000 && saving.decodedFaster[0].x === 500, 'a faster PB replaces the ghost');

const loading = evaluate(`(() => {
  updateStars = () => {};
  makeParked = (x, y, angle) => ({ x, y, angle, w: 44, h: 22 });
  seatPlayerIn = car => { player.car = car; };
  raceGraphFromCity = () => ({});
  raceTrack = (graph, code, index) => ({ ...${STUB_TRACK}, code, index });
  const startWith = (ghost, stored) => {
    store.data.raceGhosts = stored;
    cars = [];
    runConfig = { mode: 'race', roomCode: 'PRACE1', race: 0, ghost, mutators: [] };
    runModes.race.start(runConfig);
    return { ghost: raceState.ghost, ghostCar: raceState.ghostCar, recording: raceState.recording, cars: cars.length };
  };
  const valid = { 'race:PRACE1:0': { ghost: ghostEncode([{ x: 100, y: 100, a: 0 }, { x: 120, y: 100, a: 0 }]), at: 1 } };
  return {
    pb: startWith('pb', valid), none: startWith('none', valid), world: startWith('world', valid),
    broken: startWith('pb', { 'race:PRACE1:0': { ghost: 'A!', at: 1 } }), notObject: startWith('pb', 'oops'), missing: startWith('pb', {}),
  };
})()`);
ok(loading.pb.ghost && loading.pb.ghost.length === 2 && loading.pb.ghost[1].x === 120, "ghost 'pb' decodes the stored best ghost");
ok(loading.pb.ghostCar && loading.pb.ghostCar.livery === 'race' && loading.pb.ghostCar.w === 44 && loading.pb.cars === 3, 'the ghost car copies the race car shape and stays out of cars');
ok(loading.pb.recording.length === 0, 'each race starts a fresh recording');
ok(loading.none.ghost === null && loading.world.ghost === null, "'none' and 'world' show no ghost");
ok(loading.broken.ghost === null && loading.notObject.ghost === null && loading.missing.ghost === null, 'a broken, non-object or missing store shows no ghost');

console.log('9) source guards');
const ghostSource = readSource('ghost.js');
ok(!/\bdocument\b|\bwindow\b/.test(ghostSource), 'ghost.js uses no document or window');
ok(!/\/\/|\/\*/.test(ghostSource.replace(/'[^']*'/g, '')), 'ghost.js has no comments');
const html = readSource('../index.html');
ok(html.includes('<script src="js/ghost.js"></script>') && html.indexOf('js/ghost.js') < html.indexOf('js/race.js'), 'index.html loads ghost.js before race.js');
const raceSource = readSource('race.js');
ok(raceSource.includes('drawCar(raceState.ghostCar)') && !raceSource.includes('cars.push(raceState.ghostCar'), 'the ghost is drawn, never pushed into cars');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
