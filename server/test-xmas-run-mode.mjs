import { readSource } from './render-test-kit.mjs';
import { createCounter, createXmasRunHarness, DOOR_A } from './xmas-run-kit.mjs';

const counter = createCounter();
const { ok } = counter;
const source = name => readSource(name);
const { sandbox, run, events, handlers, stored, house, placePlayerAt, names } = createXmasRunHarness();

sandbox.bldgs.push(house(20));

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
const runYear = run('xmasEventYear(Date.now())') ?? new Date().getUTCFullYear();
const versionedBestKey = year => `xmasBest:${year}:v${run('BOARD_CITY_VERSION')}`;
const bestKey = versionedBestKey(runYear), legacyBestKey = `xmasBest:${runYear}`;
stored[legacyBestKey] = 99999;
sandbox.runState = { score: 1700, jobsDone: 9, jobsFailed: 2 };
run('gifts.delivered = 9; gifts.missed = 2');
let result = run("runModes.xmas.result(runState, 'time')");
ok(result.medal === 'silver' && result.complete && result.newBest && stored[bestKey] === 1700, 'complete run earns the medal and stores the best');
ok(bestKey.endsWith(':v2') && stored[legacyBestKey] === 99999, 'the best key follows the board version and ignores the old-layout best');
ok(result.stats.map(stat => stat.key).join() === 'xmas.stat.gifts,xmas.stat.missed' && result.stats[0].value === 9 && result.stats[1].value === 2, 'stats list gifts and missed');
ok(run('runModes.xmas.resultIcon()') === 'gift', 'result icon is gift');
sandbox.runState = { score: 900, jobsDone: 4, jobsFailed: 0 };
result = run("runModes.xmas.result(runState, 'time')");
ok(!result.newBest && result.bestBefore === 1700 && stored[bestKey] === 1700, 'a lower score does not replace the best');
sandbox.runState = { score: 5000, jobsDone: 4, jobsFailed: 0 };
result = run("runModes.xmas.result(runState, 'wrecked')");
ok(!result.complete && result.medal === null && !result.newBest && stored[bestKey] === 1700, 'an unfinished run records nothing');
ok(run('runModes.xmas.retryConfig().roomCode') === 'PXMAS', 'retry keeps the fixed room');

console.log('9) the best key keeps the year of the run start');
const nextYearKey = versionedBestKey(runYear + 1);
run('xmasRunYear = 2999');
sandbox.runState = { score: 2500, jobsDone: 9, jobsFailed: 0 };
result = run("runModes.xmas.result(runState, 'time')");
ok(result.newBest && stored[versionedBestKey(2999)] === 2500 && stored[nextYearKey] === undefined && stored[bestKey] === 1700, 'the best lands in the key of the captured year');
run('xmasRunYear = null');
run('runModes.xmas.start(xmasRunConfig())');
ok(run('xmasRunYear') === runYear, 'mode start captures the current year');

console.log('10) leaving the run clears the frosted world');
run('TUNING.snow = true; TUNING.forceNight = true');
sandbox.worldChunks.set('1,1', 1);
run('gifts.door = { x: 1, y: 2 }');
for (const handler of handlers['run:end']) handler({ mode: 'shift' });
ok(run('TUNING.snow') === true && sandbox.worldChunks.size > 0 && run('gifts.door') !== null, 'another mode ending leaves the world alone');
for (const handler of handlers['run:end']) handler({ mode: 'xmas' });
ok(run('TUNING.snow') === false && run('TUNING.forceNight') === false && sandbox.worldChunks.size === 0, 'xmas run end restores snow, night and drops the frosted chunks');
ok(run('gifts.door') === null && run('xmasRunYear') === null, 'xmas run end clears the gift door and the captured year');
ok(!/worldChunks/.test(source('runs/mutators.js')), 'mutators.js does not know about world chunks');

counter.finish();
