import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const jsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
const read = file => fs.readFileSync(path.join(jsDir, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);

function makeContext() {
  const context = vm.createContext({ console });
  vm.runInContext(`
    var matchElapsedFrames = 0;
    var playerName = 'Ada';
    var store = { data: {}, get(key, fallback) { return fallback; }, set(key, value) { this.data[key] = value; } };
    var $ = () => null;
    var t = key => key;
    var LANG = 'en';
  `, context);
  for (const file of ['core/game-events.js', 'missions/job-score.js', 'runs/combo.js', 'runs/run.js', 'runs/combo-run.js']) vm.runInContext(read(file), context, { filename: file });
  vm.runInContext(`
    var shownResults = [];
    showRunResult = result => shownResults.push(result);
    var emitted = [];
    gameEvents.on('combo:change', payload => emitted.push(['combo:change', payload]));
    gameEvents.on('combo:break', payload => emitted.push(['combo:break', payload]));
    gameEvents.enabled = true;
    var at = (frame, type, payload) => { matchElapsedFrames = frame; gameEvents.emit(type, payload); };
    var onTime = job => ({ job, pay: 40, tip: 10, timerLeft: 300, timerTotal: 600 });
    var completeJob = (frame, job = runState.job) => { matchElapsedFrames = frame; return runScoreMultiplier(onTime(job)); };
  `, context);
  return context;
}
const evaluate = (context, source) => JSON.parse(vm.runInContext(`JSON.stringify((() => { const value = (${source}); return value === undefined ? null : value; })())`, context));
const startRunIn = (context, mode, job = 'taxi') => vm.runInContext(`
  runConfig = { mode: '${mode}', job: '${job}', minutes: 5, roomCode: 'PSHIFT', mutators: [] };
  startRun();
  emitted.length = 0;
`, context);

console.log('1) one vm context for run.js and combo-run.js');
{
  const context = makeContext();
  ok(evaluate(context, 'runScoreMultiplier === comboScoreJob'), 'runScoreMultiplier is assigned to comboScoreJob');
  const source = read('runs/combo-run.js');
  ok(!/(function|let|const|var)\s+runScoreMultiplier\b/.test(source), 'combo-run.js never redeclares runScoreMultiplier');
  ok(evaluate(context, "RUN_LOG_TYPES.includes('combo:change') && RUN_LOG_TYPES.includes('combo:break')"), 'combo events are in RUN_LOG_TYPES');
  ok(source.split('\n').length <= 180, 'combo-run.js stays within 180 lines');
}

console.log('2) inactive outside shift, daily and weekly');
{
  const context = makeContext();
  ok(evaluate(context, 'comboRun') === null && evaluate(context, 'comboActive()') === false, 'no combo before any run');
  ok(evaluate(context, 'completeJob(10, "taxi")') === 1, 'free play multiplier is 1');
  startRunIn(context, 'race');
  ok(evaluate(context, 'comboRun') === null, 'a race run creates no combo');
  ok(evaluate(context, '[completeJob(10), completeJob(20), completeJob(30)]').every(value => value === 1), 'race jobs stay at x1');
  vm.runInContext("at(40, 'job:fail', { job: 'taxi', reason: 'late' }); at(41, 'player:down', { reason: 'dead' })", context);
  ok(evaluate(context, 'emitted.length') === 0, 'no combo events outside combo modes');
  for (const mode of ['shift', 'daily', 'weekly']) {
    startRunIn(context, mode);
    ok(same(evaluate(context, 'comboRun'), { streak: 0, multiplier: 1, best: 1, breaks: 0, lastBreakFrame: -1 }), `${mode} run starts a fresh combo`);
  }
}

console.log('3) shift run applies multipliers in order and logs step-ups');
{
  const context = makeContext();
  startRunIn(context, 'shift');
  const applied = evaluate(context, 'Array.from({ length: 12 }, (_, index) => completeJob(100 + index * 50))');
  ok(same(applied, [1, 1, 2, 2, 3, 3, 3, 4, 4, 4, 4, 5]), 'applied multipliers ' + applied.join(','));
  const changes = evaluate(context, "emitted.filter(([type]) => type === 'combo:change').map(([, payload]) => payload)");
  ok(same(changes.map(change => [change.multiplier, change.streak]), [[2, 2], [3, 4], [4, 7], [5, 11]]), 'combo:change on every step-up');
  ok(same(changes.map(change => change.frame), [150, 250, 400, 600]), 'combo:change carries the bus frame');
  const logged = evaluate(context, "runState.log.filter(entry => entry.type === 'combo:change').map(entry => [entry.frame, entry.multiplier, entry.streak])");
  ok(same(logged, [[150, 2, 2], [250, 3, 4], [400, 4, 7], [600, 5, 11]]), 'combo:change recorded in the run log');
  ok(evaluate(context, "runScoreMultiplier({ job: 'taxi', pay: 40, tip: 10, timerLeft: 0, timerTotal: 600 })") === 5, 'a late job still scores at the current multiplier');
}

console.log('4) breaks');
{
  const context = makeContext();
  startRunIn(context, 'shift');
  const breaks = () => evaluate(context, "emitted.filter(([type]) => type === 'combo:break').map(([, payload]) => payload)");
  vm.runInContext('completeJob(100); completeJob(200); completeJob(300)', context);
  vm.runInContext("at(310, 'job:fail', { job: 'pizza', reason: 'late' })", context);
  ok(breaks().length === 0, 'job:fail of another job does not break');
  vm.runInContext("at(320, 'vehicle:damage', { amount: 7.4, vehicleKind: 'taxi' }); at(321, 'wanted:change', { from: 2, to: 1 })", context);
  ok(breaks().length === 0, 'light damage and a wanted drop do not break');
  vm.runInContext("at(330, 'vehicle:damage', { amount: 7.6, vehicleKind: 'taxi' })", context);
  ok(same(breaks()[0], { reason: 'crash', multiplier: 2, frame: 330 }), 'damage rounding to the heavy threshold breaks as crash');
  vm.runInContext("completeJob(400); completeJob(500); at(510, 'wanted:change', { from: 0, to: 1 })", context);
  ok(same(breaks()[1], { reason: 'wanted', multiplier: 2, frame: 510 }), 'a wanted rise breaks');
  vm.runInContext("completeJob(600); at(700, 'player:down', { reason: 'dead' }); at(700, 'job:fail', { job: 'taxi', reason: 'down' })", context);
  ok(breaks().length === 3 && same(breaks()[2], { reason: 'down', multiplier: 1, frame: 700 }), 'down and fail on the same frame count once');
  vm.runInContext('completeJob(800); completeJob(900)', context);
  vm.runInContext("at(950, 'job:fail', { job: 'taxi', reason: 'abandon' })", context);
  ok(same(breaks()[3], { reason: 'fail', multiplier: 2, frame: 950 }), 'job:fail of the run job breaks');
  const logged = evaluate(context, "runState.log.filter(entry => entry.type === 'combo:break').map(entry => [entry.frame, entry.reason, entry.multiplier])");
  ok(same(logged, [[330, 'crash', 2], [510, 'wanted', 2], [700, 'down', 1], [950, 'fail', 2]]), 'combo:break recorded in the run log');
  ok(same(evaluate(context, 'comboResultRows()'), [{ key: 'combo.best', value: 'x2' }, { key: 'combo.breaks', value: 4 }]), 'result rows: best x2, four breaks');
}

console.log('5) run end clears the combo');
{
  const context = makeContext();
  startRunIn(context, 'shift');
  vm.runInContext('completeJob(100); completeJob(200); completeJob(300); finishRun("time")', context);
  ok(evaluate(context, 'comboRun') === null, 'comboRun is null after run:end');
  ok(same(evaluate(context, 'comboResultRows()'), [{ key: 'combo.best', value: 'x1' }, { key: 'combo.breaks', value: 0 }]), 'rows fall back to x1 and 0 without a run');
  ok(evaluate(context, 'completeJob(400)') === 1, 'no multiplier after the run ends');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
