import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const source = name => readSource(name);
const T = 32;
const DOOR_A = { x: 20.5 * T + 0, y: 21.5 * T };

const events = [];
const handlers = {};
const randomSequence = [0.5];
const stored = {};
const sandbox = {
  Math, Date, Number,
  T, WORLD_W: 6400, WORLD_H: 4800, SHIFT_SPAWN_MAX_DISTANCE: 340, SHIFT_RULES_VERSION: 4, SHIFT_MINUTES: 5,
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
for (const file of ['events/xmas-event.js', 'runs/mutators.js', 'runs/run-log.js', 'events/xmas-gifts.js', 'events/xmas-run.js']) {
  vm.runInContext(source(file), context, { filename: file });
}

const house = (tile, face = 0, style = 'house') => ({ x0: tile, y0: tile, x1: tile, y1: tile, face, style });
const placePlayerAt = (x, y, speed = 0) => { sandbox.player.x = x; sandbox.player.y = y; sandbox.player.car = { speed }; };
const names = () => events.map(event => event.type + ':' + (event.reason || event.job || ''));

console.log('1) houseDoor');
const block = { x0: 10, y0: 10, x1: 12, y1: 11 };
const door = face => run(`houseDoor(${JSON.stringify({ ...block, face })})`);
ok(door(0).x === 11.5 * 32 && door(0).y === 12.5 * 32, 'face 0 door is south of the house');
ok(door(1).x === 13.5 * 32 && door(1).y === 11 * 32, 'face 1 door is east of the house');
ok(door(2).x === 9.5 * 32, 'face 2 door is west of the house');
ok(door(3).y === 9.5 * 32 && door(3).x === 11.5 * 32, 'face 3 door is north of the house');
ok(door(-1) === null, 'face -1 has no door');

console.log('2) candidates');
sandbox.bldgs.push(house(20), house(30, 0, 'apartment'), house(40, -1), house(50));
placePlayerAt(DOOR_A.x - 950, DOOR_A.y);
let candidates = run('giftHouseCandidates(player.x, player.y)');
ok(candidates.length === 1 && candidates[0].distance === 950, 'only a house with a door inside the range is a candidate');
placePlayerAt(DOOR_A.x - 599, DOOR_A.y);
ok(run('giftHouseCandidates(player.x, player.y)').length === 0, 'a door at 599 px is too close');
placePlayerAt(DOOR_A.x - 600, DOOR_A.y);
ok(run('giftHouseCandidates(player.x, player.y)').length === 1, 'a door at 600 px is accepted');
placePlayerAt(DOOR_A.x - 1801, DOOR_A.y);
ok(run('giftHouseCandidates(player.x, player.y)').length === 0, 'a door beyond 1800 px is excluded');
placePlayerAt(DOOR_A.x - 1800, DOOR_A.y);
ok(run('giftHouseCandidates(player.x, player.y)').length === 1, 'a door at 1800 px is accepted');

console.log('3) pick');
sandbox.bldgs.length = 0;
sandbox.bldgs.push(house(20), house(50, 0));
placePlayerAt(DOOR_A.x - 950, DOOR_A.y);
run('resetGifts()');
randomSequence[0] = 0;
events.length = 0;
run('pickGiftHouse()');
const started = events[0];
const total = run('giftTimer(950)');
ok(events.length === 1 && started.type === 'job:start' && started.job === 'gifts' && started.pay === 100 && started.timerTotal === total, 'pick emits one job:start with pay and timer');
ok(started.x === DOOR_A.x && started.y === DOOR_A.y, 'job:start carries the door position');
ok(run('gifts.distance') === 950 && run('gifts.timer') === total && run('gifts.timerTotal') === total, 'pick stores distance and timer');
sandbox.bldgs.length = 0;
run('resetGifts()');
events.length = 0;
run('pickGiftHouse()');
ok(events.length === 0 && run('gifts.waitCd') === 60, 'no candidate sets a 60 frame retry and no event');
sandbox.bldgs.push(house(20), house(50, 0));

console.log('4) deliver');
function startHouseRun() {
  sandbox.runState = { score: 0, jobsDone: 0, jobsFailed: 0 };
  sandbox.pops.length = 0;
  run('resetGifts()');
  placePlayerAt(DOOR_A.x - 950, DOOR_A.y);
  events.length = 0;
  run('pickGiftHouse()');
  events.length = 0;
}
startHouseRun();
placePlayerAt(DOOR_A.x - 62, DOOR_A.y, 0);
run('updateGiftRun()');
ok(names().length === 0, 'no delivery at distance 62');
placePlayerAt(DOOR_A.x - 61, DOOR_A.y, 0.8);
run('updateGiftRun()');
ok(names().length === 0, 'no delivery at speed 0.8');
placePlayerAt(DOOR_A.x - 61, DOOR_A.y, 0.79);
const timerBefore = run('gifts.timer');
run('updateGiftRun()');
const complete = events[0];
ok(names().join() === 'job:complete:gifts', 'one job:complete is emitted');
ok(complete.pay === 100 && complete.tip === 0 && complete.timerLeft === timerBefore - 1 && complete.timerTotal === total && complete.distance === 950, 'job:complete carries pay, timer and distance');
const points = run(`giftPoints(${timerBefore - 1}, ${total})`);
ok(sandbox.runState.score === points && sandbox.runState.jobsDone === 1 && sandbox.pops[0] === points, 'score, jobsDone and pop follow giftPoints');
ok(run('gifts.delivered') === 1 && run('gifts.waitCd') === 45, 'delivery counts and arms the 45 frame wait');
sandbox.bldgs.length = 0;
sandbox.bldgs.push(house(20), house(50, 0));
placePlayerAt(DOOR_A.x + 400, DOOR_A.y + 100);
events.length = 0;
for (let i = 0; i < 44; i++) run('updateGiftRun()');
ok(events.length === 0, 'no job:start during the first 44 frames');
run('updateGiftRun()');
ok(names().join() === 'job:start:gifts', 'next job:start opens on frame 45');

console.log('5) timeout');
sandbox.bldgs.length = 0;
sandbox.bldgs.push(house(20));
startHouseRun();
run('gifts.timer = 1');
events.length = 0;
run('updateGiftRun()');
ok(names().join() === 'job:fail:late,job:start:gifts', 'timer 0 emits one late fail and the next start in the same frame');
ok(sandbox.runState.jobsFailed === 1 && sandbox.runState.score === 0 && run('gifts.missed') === 1 && run('gifts.delivered') === 0, 'timeout counts a miss and keeps the score');

console.log('6) log encoding');
const config = run('xmasRunConfig()');
ok(config.mode === 'xmas' && config.job === 'gifts' && config.minutes === 5 && config.roomCode === 'PXMAS' && config.mutators.length === 0, 'run config matches the pinned values');
sandbox.runState = { score: 0, jobsDone: 0, jobsFailed: 0 };
run('resetGifts()');
placePlayerAt(DOOR_A.x - 950, DOOR_A.y);
events.length = 0;
run('pickGiftHouse()');
run('gifts.timer = 1');
run('updateGiftRun()');
placePlayerAt(DOOR_A.x - 61, DOOR_A.y, 0.1);
run('updateGiftRun()');
sandbox.encodeInput = { job: 'gifts', startFrame: 0, score: 250, log: events.slice() };
const encoded = run('encodeShiftLog(encodeInput, 18000, xmasRunConfig())');
const codes = encoded.events.map(entry => entry[0]);
ok(encoded.job === 'gifts' && encoded.minutes === 5 && encoded.mutators.length === 0, 'encoded log is a gifts log of 5 minutes');
ok(codes.includes('js') && codes.includes('jc') && codes.includes('jf'), 'encoded log keeps js, jc and jf');
ok(encoded.events.some(entry => entry[0] === 'jf' && entry[2] === 'late'), 'late fail encodes as jf late');

console.log('7) mode start');
sandbox.runState = { score: 0, jobsDone: 0, jobsFailed: 0 };
sandbox.bldgs.length = 0;
sandbox.bldgs.push(house(20));
placePlayerAt(DOOR_A.x - 950, DOOR_A.y);
sandbox.seated.length = 0;
sandbox.cars.length = 0;
events.length = 0;
run('runModes.xmas.start(xmasRunConfig())');
ok(run('TUNING.snow') === true && run('TUNING.forceNight') === true, 'start turns snow and forced night on');
ok(sandbox.policeOn === false && sandbox.missionsOn === false && sandbox.wanted === 0 && sandbox.wantedHeat === 0, 'start disables police, missions and wanted');
ok(sandbox.gameMinutes === 5 && sandbox.worldChunks.size === 0, 'start sets 5 minutes and clears the baked chunks');
ok(sandbox.seated.length === 1 && sandbox.seated[0].isSleigh && sandbox.cars.includes(sandbox.seated[0]), 'start seats the player in a sleigh added to cars');
ok(sandbox.parkingCalls.at(-1).join() === [3200, 2400, 40, 340].join(), 'sleigh spawns near the city centre');
ok(names().join() === 'job:start:gifts', 'start opens the first house');

console.log('8) result and best');
const bestKey = 'xmasBest:' + (run('xmasEventYear(Date.now())') ?? new Date().getUTCFullYear());
sandbox.runState = { score: 1700, jobsDone: 9, jobsFailed: 2 };
run('gifts.delivered = 9; gifts.missed = 2');
let result = run("runModes.xmas.result(runState, 'time')");
ok(result.medal === 'silver' && result.complete && result.newBest && stored[bestKey] === 1700, 'complete run earns the medal and stores the best');
ok(result.stats.map(stat => stat.key).join() === 'xmas.stat.gifts,xmas.stat.missed' && result.stats[0].value === 9 && result.stats[1].value === 2, 'stats list gifts and missed');
ok(run('runModes.xmas.resultIcon()') === 'gift', 'result icon is gift');
sandbox.runState = { score: 900, jobsDone: 4, jobsFailed: 0 };
result = run("runModes.xmas.result(runState, 'time')");
ok(!result.newBest && result.bestBefore === 1700 && stored[bestKey] === 1700, 'a lower score does not replace the best');
sandbox.runState = { score: 5000, jobsDone: 4, jobsFailed: 0 };
result = run("runModes.xmas.result(runState, 'wrecked')");
ok(!result.complete && result.medal === null && !result.newBest && stored[bestKey] === 1700, 'an unfinished run records nothing');
ok(run('runModes.xmas.retryConfig().roomCode') === 'PXMAS', 'retry keeps the fixed room');

console.log('9) leaving the run clears the frosted world');
run('TUNING.snow = true; TUNING.forceNight = true');
sandbox.worldChunks.set('1,1', 1);
for (const handler of handlers['run:end']) handler({ mode: 'shift' });
ok(run('TUNING.snow') === true && sandbox.worldChunks.size > 0, 'another mode ending leaves the world alone');
for (const handler of handlers['run:end']) handler({ mode: 'xmas' });
ok(run('TUNING.snow') === false && run('TUNING.forceNight') === false && sandbox.worldChunks.size === 0, 'xmas run end restores snow, night and drops the frosted chunks');
ok(!/worldChunks/.test(source('runs/mutators.js')), 'mutators.js does not know about world chunks');

console.log('10) hooks');
const loopSource = source('gameplay/gameplay-loop.js');
const raceLine = loopSource.indexOf("runConfig.mode === 'race') updateRace();");
const xmasLine = loopSource.indexOf("runConfig.mode === 'xmas') updateGiftRun();");
ok(raceLine > 0 && xmasLine > raceLine, 'gameplay loop updates the gift run after the race line');
ok(/typeof runConfig !== 'undefined' && runConfig && runConfig\.mode === 'xmas'\) updateGiftRun/.test(loopSource), 'gift hook is guarded for the server sim');

const downEnds = [];
let downRespawns = 0;
const downContext = vm.createContext({
  downT: 1, downKind: 'dead', survivalRun: null, $: () => null,
  endGame: reason => downEnds.push(reason), respawnPlayer: () => { downRespawns++; },
  isXmasRun: () => true,
});
vm.runInContext(source('gameplay/gameplay-down.js'), downContext);
downContext.respawnPlayer = () => { downRespawns++; };
vm.runInContext('respawnPlayer = globalThis.respawnPlayer', downContext);
vm.runInContext('updateDown()', downContext);
ok(downEnds.join() === 'dead' && downRespawns === 0 && vm.runInContext('downT', downContext) === 1, 'a downed Santa ends the run instead of respawning');
const plainContext = vm.createContext({ downT: 1, downKind: 'dead', survivalRun: null, $: () => null, endGame: reason => downEnds.push(reason), respawnPlayer: () => { downRespawns++; } });
vm.runInContext(source('gameplay/gameplay-down.js'), plainContext);
plainContext.respawnPlayer = () => { downRespawns++; };
vm.runInContext('respawnPlayer = globalThis.respawnPlayer', plainContext);
vm.runInContext('updateDown()', plainContext);
ok(downRespawns === 1 && downEnds.length === 1, 'free play still respawns');

const rulesSource = source('achievements/achievements-rules.js');
const roundMatch = rulesSource.match(/allRounder: \{ 'job:complete': (payload => [^}]+?) \},/);
const roundExtractor = roundMatch ? vm.runInNewContext(`(${roundMatch[1]})`) : null;
ok(!!roundExtractor && !roundExtractor({ job: 'gifts' }) && roundExtractor({ job: 'taxi' }) === 'taxi', 'allRounder ignores gift deliveries');

const runSource = source('runs/run.js');
ok(/SHIFT_SCORED_MODES = \['shift', 'daily', 'weekly'\]/.test(runSource), 'xmas is not a shift scored mode');
const frameSource = source('render/render-frame.js');
ok(frameSource.indexOf('drawFireGuide();') < frameSource.indexOf("if (typeof drawGiftGuide === 'function') drawGiftGuide();"), 'render draws the gift guide after the fire guide');
ok(/gifts\.door\) dot\(gifts\.door\.x, gifts\.door\.y, '#ffd23a'/.test(source('render/render-minimap.js')), 'minimap marks the gift door in gold');
const indexHtml = source('../index.html');
const tagAt = file => indexHtml.indexOf(`js/${file}`);
ok(tagAt('runs/survival-run.js') < tagAt('events/xmas-gifts.js') && tagAt('events/xmas-gifts.js') < tagAt('events/xmas-run.js'), 'index loads the xmas scripts after survival-run');
ok(indexHtml.includes('id="xmasHud"') && indexHtml.includes('id="xmasHudText"') && indexHtml.includes('<symbol id="ph-gift"'), 'index has the gift HUD and icon');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
