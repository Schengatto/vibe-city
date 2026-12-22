import vm from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const serverDir = path.dirname(fileURLToPath(import.meta.url));
const jsDir = path.resolve(serverDir, '..', 'js');
const read = file => fs.readFileSync(path.join(jsDir, file), 'utf8');

process.env.BOARDS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-run-log-')), 'boards.json');
const { validateRun } = require('./run-validate.js');
require('./validators');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);

function makeContext() {
  const context = vm.createContext({ console });
  vm.runInContext(`
    var matchElapsedFrames = 0;
    var playerName = 'Ada';
    var store = { data: {}, set(key, value) { this.data[key] = value; } };
    var $ = () => null;
    var t = key => key;
  `, context);
  for (const file of ['core/game-events.js', 'missions/job-score.js', 'runs/combo.js', 'runs/run.js', 'runs/run-log.js', 'runs/combo-run.js']) vm.runInContext(read(file), context, { filename: file });
  return context;
}
const evaluate = (context, source) => JSON.parse(vm.runInContext(`JSON.stringify(${source})`, context));

console.log('1) tuple shapes on a scripted runState.log');
let context = makeContext();
const scriptedState = {
  mode: 'shift', job: 'taxi', score: 4820, startFrame: 100, logTruncated: false,
  log: [
    { type: 'run:start', frame: 100, mode: 'shift', job: 'taxi', rules: 4, mutators: [] },
    { type: 'vehicle:enter', frame: 100, vehicleKind: 'taxi' },
    { type: 'job:pickup', frame: 220, job: 'taxi', x: 1840.4, y: 2210.6 },
    { type: 'job:start', frame: 220, job: 'taxi', x: 1840.4, y: 2210.6, pay: 40, timerTotal: 712 },
    { type: 'job:start', frame: 230, job: 'pizza', x: 10, y: 10, pay: 20, timerTotal: 300 },
    { type: 'job:complete', frame: 1030, job: 'taxi', x: 3120.2, y: 2209.7, pay: 40, tip: 20, timerLeft: 105, timerTotal: 712, distance: 1280.49 },
    { type: 'vehicle:damage', frame: 1055, amount: 12.4, vehicleKind: 'taxi' },
    { type: 'wanted:change', frame: 1060, from: 0, to: 1 },
    { type: 'kill', frame: 1070, victimKind: 'cop' },
    { type: 'job:fail', frame: 4500, job: 'taxi', reason: 'late' },
    { type: 'job:fail', frame: 4510, job: 'pizza', reason: 'late' },
    { type: 'player:down', frame: 9100, reason: 'busted' },
    { type: 'combo:change', frame: 9200, multiplier: 1.5, streak: 3.2 },
    { type: 'combo:break', frame: 9300, reason: 'job.fail', multiplier: 1.5 },
    { type: 'run:end', frame: 18100, mode: 'shift', job: 'taxi', score: 4820, complete: true },
  ],
};
context.scriptedState = scriptedState;
const encoded = evaluate(context, 'encodeShiftLog(scriptedState, 18000)');
ok(same(encoded.events, [
  ['jp', 120, 1840, 2211],
  ['js', 120, 1840, 2211, 40, 712],
  ['jc', 930, 3120, 2210, 40, 20, 105, 712, 1280],
  ['vd', 955, 12],
  ['jf', 4400, 'late'],
  ['pd', 9000, 'busted'],
  ['cc', 9100, 1.5, 3],
  ['cb', 9200, 'job.fail', 1.5],
]), 'one tuple per encoded type, frames relative to startFrame, integers rounded, multiplier kept');
ok(!encoded.events.some(tuple => tuple[0] === 'k'), 'no k tuple');
ok(!encoded.events.some(tuple => tuple[2] === 10), 'job events of another job are dropped');
ok(same({ ...encoded, events: undefined }, { v: 1, rules: 4, job: 'taxi', minutes: 5, frames: 18000, score: 4820, mutators: [] }),
  'header v, rules, job, minutes, frames, score, mutators');
ok(encoded.events.every(tuple => tuple[1] >= 0 && tuple[1] <= encoded.frames), 'every f within [0, frames]');

console.log('2) truncated log');
context.truncatedState = { ...scriptedState, logTruncated: true };
ok(evaluate(context, 'encodeShiftLog(truncatedState, 18000)') === null, 'null when logTruncated');

console.log('2b) trucker tuples');
context.truckerState = {
  mode: 'shift', job: 'trucker', score: 900, startFrame: 100, logTruncated: false,
  log: [
    { type: 'job:pickup', frame: 200, job: 'trucker', x: 500.4, y: 600.6, cargo: 'fragile' },
    { type: 'job:start', frame: 200, job: 'trucker', x: 500.4, y: 600.6, pay: 182, timerTotal: 1640.2, cargo: 'fragile', urgent: true, bayX: 120.4, bayY: 80.6 },
    { type: 'job:start', frame: 210, job: 'taxi', x: 10, y: 10, pay: 20, timerTotal: 300 },
    { type: 'job:complete', frame: 1500, job: 'trucker', x: 500.4, y: 600.6, pay: 160, gross: 182, tip: 45.5, timerLeft: 320.4, timerTotal: 1640.2,
      distance: 3010.7, cargo: 'fragile', integrity: 80, urgent: true },
    { type: 'job:fail', frame: 1600, job: 'trucker', reason: 'lost', cargo: 'normal' },
  ],
};
ok(same(evaluate(context, 'encodeShiftLog(truckerState, 18000)').events, [
  ['jp', 100, 500, 601],
  ['ts', 100, 500, 601, 182, 1640, 'fragile', 1, 120, 81],
  ['tc', 1400, 500, 601, 182, 46, 320, 1640, 3011, 'fragile', 1, 80],
  ['jf', 1500, 'lost'],
]), 'a trucker run encodes ts and tc with gross, cargo, urgent and integrity');
context.urgentFreeState = { ...context.truckerState, log: [{ type: 'job:start', frame: 100, job: 'trucker', x: 1, y: 2, pay: 50, timerTotal: 900, cargo: 'normal', urgent: false, bayX: 7, bayY: 9 }] };
ok(same(evaluate(context, 'encodeShiftLog(urgentFreeState, 18000)').events, [['ts', 0, 1, 2, 50, 900, 'normal', 0, 7, 9]]), 'a non-urgent trucker start encodes urgent 0');
ok(encoded.events.some(tuple => tuple[0] === 'js') && encoded.events.some(tuple => tuple[0] === 'jc') && !encoded.events.some(tuple => tuple[0] === 'ts' || tuple[0] === 'tc'), 'a taxi run still encodes js and jc');

function playTaxiBusRun(config) {
  const busContext = makeContext();
  busContext.configForTest = config;
  vm.runInContext(`
  gameEvents.enabled = true;
  matchElapsedFrames = 60;
  runConfig = JSON.parse(JSON.stringify(configForTest));
  startRun();
  gameEvents.on('job:complete', payload => { if (payload.job === runState.job) runState.score += Math.round(jobScore(payload) * runScoreMultiplier(payload)); });
  const at = (frame, type, payload) => { matchElapsedFrames = 60 + frame; gameEvents.emit(type, payload); };
  at(120, 'job:pickup', { job: 'taxi', x: 1840.4, y: 2210.6 });
  at(120, 'job:start', { job: 'taxi', x: 1840.4, y: 2210.6, pay: 35, timerTotal: 543 });
  at(150, 'job:start', { job: 'pizza', x: 900, y: 900, pay: 30, timerTotal: 500 });
  at(300, 'vehicle:damage', { amount: 2, vehicleKind: 'taxi' });
  at(320, 'vehicle:damage', { amount: 7.6, vehicleKind: 'taxi' });
  at(330, 'kill', { victimKind: 'civ' });
  at(400, 'job:complete', { job: 'taxi', x: 2840.7, y: 2210.6, pay: 35, tip: 20, timerLeft: 263, timerTotal: 543, distance: 1000.4 });
  at(500, 'job:pickup', { job: 'taxi', x: 2700, y: 2300 });
  at(500, 'job:start', { job: 'taxi', x: 2700, y: 2300, pay: 35, timerTotal: 543 });
  at(1043, 'job:fail', { job: 'taxi', reason: 'late' });
  at(1300, 'player:down', { reason: 'busted' });
  at(1310, 'job:pickup', { job: 'taxi', x: 1000, y: 1000 });
  at(1310, 'job:start', { job: 'taxi', x: 1000, y: 1000, pay: 35, timerTotal: 458 });
  at(1700, 'job:complete', { job: 'taxi', x: 1000, y: 1800.2, pay: 35, tip: 20, timerLeft: 68, timerTotal: 458, distance: 800.2 });
  matchElapsedFrames = 60 + configForTest.minutes * 3600;
`, busContext);
  return busContext;
}

console.log('3) bus-recorded shift accepted by the real shift validator');
context = playTaxiBusRun({ mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: [] });
const busLog = evaluate(context, 'encodeShiftLog(runState, matchElapsedFrames - runState.startFrame, runConfig)');
ok(busLog.frames === 18000 && busLog.events.length === 12, 'frames counted from the run start, twelve tuples encoded');
ok(same(busLog.events.find(tuple => tuple[0] === 'cb'), ['cb', 1043, 'fail', 1]), 'the late fare breaks the x1 streak, the pd after it does not');
ok(same(busLog.events.find(tuple => tuple[0] === 'vd'), ['vd', 320, 8]), 'damage under the run.js minimum is not recorded, the rest is rounded');
const startedAt = Date.UTC(2026, 10, 25, 12);
const run = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT', mutators: [], startedAt, nonce: 'nonce' };
const verdict = validateRun({ run, log: busLog, name: 'ADA', now: startedAt + 300000 + 5000 });
ok(verdict.ok === true && verdict.value === busLog.score && busLog.score > 0, 'shift validator accepts the encoded log (' + JSON.stringify(verdict) + ')');
ok(same(verdict.boards, ['shift:taxi:all', 'shift:taxi:2026-W48']), 'validator answers the taxi boards');

console.log('4) daily challenge log takes minutes and mutators from the challenge and passes validateChallenge');
const { validateChallenge } = require('./validators/challenge.js');
const { loadPureScript } = require('./pure-scripts.js');
const { challengeById, currentChallengeIds, CHALLENGE_DAY_MS } = loadPureScript('challenges/challenge-def.js', ['challengeById', 'currentChallengeIds', 'CHALLENGE_DAY_MS']);
const firstChallengeNoon = Date.UTC(2026, 11, 1, 12);
const taxiDailyNoon = Array.from({ length: 60 }, (_, dayIndex) => firstChallengeNoon + dayIndex * CHALLENGE_DAY_MS).find(noonMs => {
  const def = challengeById(currentChallengeIds(noonMs).daily);
  return def && def.job === 'taxi' && !def.mutators.includes('tightClock');
});
const dailyDef = JSON.parse(JSON.stringify(challengeById(currentChallengeIds(taxiDailyNoon).daily)));
const dailyConfig = { mode: 'daily', challengeId: dailyDef.id, job: 'taxi', minutes: dailyDef.minutes, roomCode: dailyDef.roomCode, mutators: dailyDef.mutators };
const dailyContext = playTaxiBusRun(dailyConfig);
const dailyLog = evaluate(dailyContext, 'encodeShiftLog(runState, matchElapsedFrames - runState.startFrame, runConfig)');
ok(dailyLog.minutes === dailyDef.minutes && same(dailyLog.mutators, dailyDef.mutators), 'log header carries the daily minutes and mutators (' + dailyDef.id + ')');
const dailyRun = { mode: 'daily', challengeId: dailyDef.id, job: 'taxi', roomCode: dailyDef.roomCode, mutators: dailyDef.mutators, startedAt: taxiDailyNoon, nonce: 'nonce' };
const dailyVerdict = validateChallenge({ run: dailyRun, log: dailyLog, now: taxiDailyNoon + dailyDef.minutes * 60000 + 5000 });
ok(dailyVerdict.ok === true && dailyVerdict.value === dailyLog.score, 'validateChallenge accepts the daily log (' + JSON.stringify(dailyVerdict) + ')');
ok(same(dailyVerdict.boards, [dailyDef.id]), 'daily verdict answers the challenge board');
const shiftHeaderLog = evaluate(dailyContext, 'encodeShiftLog(runState, 10, null)');
ok(shiftHeaderLog.minutes === 5 && same(shiftHeaderLog.mutators, []), 'without a config the log keeps the plain shift header');

const weeklyContext = makeContext();
const weeklyLog = evaluate(weeklyContext, `(() => {
  runConfig = { mode: 'weekly', challengeId: 'weekly:2026-W49', job: 'pizza', minutes: 10, roomCode: 'WEEKLY', mutators: ['night', 'crowds'] };
  startRun();
  return encodeShiftLog(runState, 600, runConfig);
})()`);
ok(weeklyLog.minutes === 10 && same(weeklyLog.mutators, ['night', 'crowds']), 'weekly log header carries ten minutes and both mutators');

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
