import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const read = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');
const GLUE_FILES = ['core/game-events.js', 'achievements/achievements-freight-rules.js', 'achievements/achievements-rules.js', 'achievements/achievements.js', 'achievements/achievements-import.js', 'achievements/achievements-run.js'];

const boot = (storeEntries = {}, { busEnabled = false } = {}) => {
  const context = vm.createContext({ console });
  context.__entries = JSON.stringify(storeEntries);
  vm.runInContext(`
    var storeData = JSON.parse(__entries);
    var storeWrites = [];
    var store = {
      get(key, fallback) { return Object.prototype.hasOwnProperty.call(storeData, key) ? JSON.parse(JSON.stringify(storeData[key])) : fallback; },
      set(key, value) { storeWrites.push(key); storeData[key] = JSON.parse(JSON.stringify(value)); },
    };
    var matchElapsedFrames = 0;
    var wanted = 0;
    var player = { car: null };
    var runConfig = null;
    var unlockEvents = [];
  `, context);
  vm.runInContext(read('core/game-events.js'), context, { filename: 'core/game-events.js' });
  vm.runInContext(`gameEvents.enabled = ${busEnabled}; gameEvents.on('ach:unlock', payload => unlockEvents.push(payload));`, context);
  for (const file of GLUE_FILES.slice(1)) vm.runInContext(read(file), context, { filename: file });
  vm.runInContext('gameEvents.enabled = true;', context);
  return source => vm.runInContext(source, context);
};
const json = value => JSON.stringify(value);

console.log('load');
let run = boot();
ok(json(run('achProgress')) === json(run('achInitial()')), 'no stored value starts from achInitial');
ok(run('storeWrites.length') === 0, 'nothing saved on load when nothing changes');
run = boot({ achievements: { v: 2, unlocked: {}, counters: {}, sets: {} } });
ok(json(run('achProgress')) === json(run('achInitial()')), 'invalid stored value falls back to achInitial');
run = boot({ achievements: 'garbage' });
ok(json(run('achProgress')) === json(run('achInitial()')), 'non-object stored value falls back to achInitial');
const stored = { v: 1, unlocked: { tankDriver: 5 }, counters: { taxi25: 3 }, sets: { garage: ['car'] } };
run = boot({ achievements: stored });
ok(json(run('achProgress')) === json(stored), 'valid stored value is loaded as is');
run = boot({ achievements: { ...stored, unlocked: { ...stored.unlocked, retiredId: 9 }, counters: { ...stored.counters, renamedCounter: 4 } } });
ok(json(run('achProgress')) === json(stored), 'stale ids dropped on load, real progress kept');

console.log('silent backfill');
const shiftBests = { taxi: { score: 900, medal: 'gold', jobs: 6, rules: 1, date: 1 }, pizza: { score: 300, medal: 'bronze', jobs: 2, rules: 1, date: 1 } };
run = boot({ shiftBests }, { busEnabled: true });
ok(['bronzeAny', 'silverAny', 'goldAny'].every(id => run(`Number.isFinite(achProgress.unlocked.${id})`)), 'medal achievements unlocked from shiftBests');
ok(json(run('achProgress.sets.goldAll')) === json(['taxi']), 'goldAll seeded with the gold jobs');
ok(run('storeData.achievements.unlocked.goldAny') === run('achProgress.unlocked.goldAny'), 'backfill saved');
ok(run('unlockEvents.length') === 0 && run('achToastQueue.length') === 0, 'backfill emits no ach:unlock and queues no toast');
run = boot({ shiftBests, achievements: stored });
ok(run('storeData.achievements.unlocked.tankDriver') === 5 && run('storeData.achievements.counters.taxi25') === 3, 'backfill keeps stored progress');

console.log('persistence');
run = boot();
run(`gameEvents.emit('job:complete', { job: 'taxi' })`);
ok(run('achProgress.counters.taxi25') === 1 && run('storeData.achievements.counters.taxi25') === 1, 'progress change persisted');
const writesAfterChange = run('storeWrites.length');
run(`gameEvents.emit('job:start', { job: 'pizza' })`);
run(`gameEvents.emit('vehicle:damage', { amount: 3 })`);
ok(run('storeWrites.length') === writesAfterChange, 'events that change no progress do not save');

console.log('disabled bus');
run = boot();
run(`gameEvents.enabled = false; gameEvents.emit('job:complete', { job: 'taxi' }); gameEvents.emit('vehicle:enter', { vehicleKind: 'tank' })`);
ok(run('storeWrites.length') === 0 && run('unlockEvents.length') === 0, 'disabled bus evaluates nothing');
ok(json(run('achProgress')) === json(run('achInitial()')), 'progress untouched while the bus is disabled');

console.log('ach:unlock');
run = boot();
run(`matchElapsedFrames = 42; gameEvents.emit('vehicle:enter', { vehicleKind: 'tank' })`);
ok(json(run('unlockEvents')) === json([{ id: 'tankDriver', frame: 42 }]), 'ach:unlock emitted with id and frame');
ok(json(run('achToastQueue')) === json(['tankDriver']), 'unlock queued for the toast');
ok(Number.isFinite(run('storeData.achievements.unlocked.tankDriver')), 'unlock persisted');
run(`gameEvents.emit('vehicle:enter', { vehicleKind: 'tank' })`);
ok(run('unlockEvents.length') === 1, 'an unlocked achievement is not emitted twice');

console.log('run:end handler');
run = boot();
run(`
  gameEvents.emit('run:start', { mode: 'shift', job: 'taxi' });
  gameEvents.emit('run:end', { mode: 'shift', job: 'taxi', score: 10, medal: 'bronze', complete: true, newBest: false, jobsDone: 1, jobsFailed: 0 });
  gameEvents.enabled = false;
`);
const runEndIds = run('unlockEvents.map(event => event.id)');
ok(['firstShift', 'bronzeAny', 'pacifist'].every(id => runEndIds.includes(id)), 'ach:unlock delivered from a run:end handler before the bus is disabled');

console.log('context from globals');
run = boot();
run(`runConfig = { mode: 'daily' }; wanted = 2; player.car = { isTank: true }`);
ok(json(run('achContext()')) === json({ vehicleKind: 'tank', wanted: 2, runMode: 'daily' }), 'achContext reads player.car, wanted and runConfig');
run(`runConfig = null; player.car = null`);
ok(json(run('achContext()')) === json({ vehicleKind: null, wanted: 2, runMode: null }), 'achContext on foot in free play');
run(`wanted = 3; gameEvents.emit('job:complete', { job: 'pizza' })`);
ok(run('unlockEvents.some(event => event.id === "onTheRun")'), 'ctx.wanted drives onTheRun');
run(`player.car = { isTank: true }; gameEvents.emit('kill', { victimKind: 'soldier' })`);
ok(run('unlockEvents.some(event => event.id === "heavyMetal")'), 'ctx.vehicleKind drives heavyMetal');

console.log('subscriptions and wiring');
run = boot();
const subscribed = ['job:start', 'job:complete', 'job:fail', 'vehicle:damage', 'vehicle:enter', 'wanted:change', 'kill', 'player:down', 'run:start', 'run:end', 'combo:change', 'combo:break'];
ok(subscribed.every(type => run(`(gameEvents.handlers[${json(type)}] || []).length === 1`)), 'subscribes to every spec event type');
ok(!run(`'ach:unlock' in gameEvents.handlers && gameEvents.handlers['ach:unlock'].length > 1`), 'does not listen to its own ach:unlock');
const runSource = read('runs/run.js');
const runLogTypes = runSource.slice(runSource.indexOf('const RUN_LOG_TYPES'), runSource.indexOf('];', runSource.indexOf('const RUN_LOG_TYPES')));
ok(runLogTypes.length > 0 && !runLogTypes.includes('ach:unlock'), 'ach:unlock stays out of RUN_LOG_TYPES');
const html = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
const scriptAt = file => html.indexOf(`<script src="js/${file}"></script>`);
const glueAt = scriptAt('achievements/achievements-run.js');
ok(glueAt >= 0 && ['core/game-events.js', 'achievements/achievements.js', 'achievements/achievements-import.js', 'world/entities.js', 'runs/run.js', 'missions/shift.js', 'missions/career.js'].every(file => scriptAt(file) >= 0 && scriptAt(file) < glueAt), 'achievements-run.js loads after its dependencies');
ok(glueAt < scriptAt('ui/ui-hud.js'), 'achievements-run.js loads before ui-*.js');

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
