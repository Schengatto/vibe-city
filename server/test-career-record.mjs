import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext({ Object, Array, Math, Number, JSON, Date });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'missions/career-record.js'), 'utf8'), context, { filename: 'missions/career-record.js' });
const run = source => vm.runInContext(source, context);
const apply = (record, type, payload, day = '2026-12-05') => { context.__r = record; context.__p = payload; return run(`applyRecordEvent(__r, ${JSON.stringify(type)}, __p, ${JSON.stringify(day)})`); };
const sanitize = value => { context.__v = value; return run('sanitizeCareerRecord(__v)'); };
const fresh = () => run('emptyCareerRecord()');
const plain = value => JSON.parse(JSON.stringify(value));

ok(run('CAREER_RECORD_CAP') === 1e9, 'cap is 1e9');
ok(run('CAREER_JOB_KINDS.join()') === 'taxi,pizza,ambulance,patrol,fire', 'job kinds listed');
ok(run('CAREER_RUN_MODES.join()') === 'shift,daily,weekly,survival,race', 'run modes listed');
ok(run('careerDayId(Date.UTC(2026, 11, 5, 23, 59, 59))') === '2026-12-05', 'day id is the UTC date');
ok(run('careerDayId(Date.UTC(2026, 11, 6, 0, 0, 0))') === '2026-12-06', 'day id rolls at UTC midnight');
ok(sanitize(plain(fresh())) !== null, 'empty record is valid');
ok(fresh().goalsDone === 0 && fresh().firstDay === null, 'empty record has goalsDone and no days');

let record = apply(fresh(), 'job:complete', { job: 'pizza', tip: 3 });
ok(record.jobsDone === 1 && record.jobsByKind.pizza === 1 && record.tips === 1, 'record_job_complete counts a tipped job');
record = apply(record, 'job:complete', { job: 'taxi', tip: 0 });
ok(record.jobsDone === 2 && record.jobsByKind.taxi === 1 && record.tips === 1, 'record_job_complete tip 0 is not tipped');
const unknownJob = apply(fresh(), 'job:complete', { job: 'tank', tip: 5 });
ok(unknownJob.jobsDone === 0 && unknownJob.tips === 0, 'unknown job kind ignored');

record = apply(fresh(), 'job:fail', { job: 'fire' });
ok(record.jobsFailed === 1 && record.jobsDone === 0, 'record_job_fail counts a failure');

record = apply(fresh(), 'run:end', { mode: 'race', complete: true, medal: 'gold', newBest: true });
ok(record.runs.race === 1 && record.runsCompleted === 1 && record.medals.gold === 1 && record.newBests === 1, 'record_run_end counts a completed gold best');
record = apply(record, 'run:end', { mode: 'shift', complete: false, medal: null, newBest: false });
ok(record.runs.shift === 1 && record.runsCompleted === 1 && record.medals.gold === 1 && record.newBests === 1, 'record_run_end incomplete run counts only the mode');
const unknownMode = apply(fresh(), 'run:end', { mode: 'free', complete: true });
ok(unknownMode.runsCompleted === 0 && unknownMode.daysPlayed === 0, 'record_run_end unknown mode ignored');

record = apply(fresh(), 'combo:change', { multiplier: 3, streak: 5 });
record = apply(record, 'combo:change', { multiplier: 2, streak: 6 });
ok(record.bestCombo === 3, 'record_combo_max keeps the highest multiplier');

record = apply(fresh(), 'match:end', { reason: 'time', place: 1, players: 3, kills: 4 });
ok(record.mpMatches === 1 && record.mpWins === 1 && record.mpKills === 4, 'record_match_end counts a win');
ok(apply(record, 'match:end', { reason: 'quit', place: 1, players: 3, kills: 9 }) === record, 'record_match_end quit leaves the record unchanged');
record = apply(record, 'match:end', { reason: 'time', place: 2, players: 3, kills: 1 });
ok(record.mpMatches === 2 && record.mpWins === 1 && record.mpKills === 5, 'record_match_end second place is no win');
record = apply(fresh(), 'match:end', { reason: 'time', place: 1, players: 1, kills: 0 });
ok(record.mpMatches === 1 && record.mpWins === 0, 'record_match_end alone is no win');

record = apply(fresh(), 'goal:done', {});
ok(record.goalsDone === 1, 'goal:done increments goalsDone');

record = apply(fresh(), 'job:fail', {}, '2026-12-05');
record = apply(record, 'job:fail', {}, '2026-12-05');
ok(record.daysPlayed === 1 && record.firstDay === '2026-12-05' && record.lastDay === '2026-12-05', 'record_days same day counts once');
record = apply(record, 'job:fail', {}, '2026-12-06');
ok(record.daysPlayed === 2 && record.firstDay === '2026-12-05' && record.lastDay === '2026-12-06', 'record_days next day counts again and keeps firstDay');

const atCap = plain(fresh());
atCap.jobsDone = 1e9; atCap.jobsByKind.taxi = 1e9; atCap.tips = 1e9;
record = apply(atCap, 'job:complete', { job: 'taxi', tip: 1 });
ok(record.jobsDone === 1e9 && record.jobsByKind.taxi === 1e9 && record.tips === 1e9, 'record_caps counters stay at the cap');

ok(sanitize(null) === null && sanitize([]) === null && sanitize('x') === null, 'record_rejects_corrupt non-objects');
ok(sanitize({ v: 2 }) === null, 'record_rejects_corrupt wrong version');
ok(sanitize({ v: 1, jobsDone: -1 }) === null, 'record_rejects_corrupt negative counter');
ok(sanitize({ v: 1, jobsDone: 'x' }) === null, 'record_rejects_corrupt string counter');
ok(sanitize({ v: 1, jobsDone: 1.5 }) === null, 'record_rejects_corrupt fractional counter');
ok(sanitize({ v: 1, jobsDone: 1e9 + 1 }) === null, 'record_rejects_corrupt counter over the cap');
ok(sanitize({ v: 1, runs: { shift: -2 } }) === null, 'record_rejects_corrupt nested counter');
ok(sanitize({ v: 1, runs: [] }) === null, 'record_rejects_corrupt nested array');
ok(sanitize({ v: 1, lastDay: 'yesterday' }) === null, 'record_rejects_corrupt bad day');
const lenient = sanitize({ v: 1, jobsDone: 4, extra: 'x' });
ok(lenient !== null && lenient.jobsDone === 4 && lenient.tips === 0 && lenient.extra === undefined, 'sanitize fills missing fields and drops unknown ones');
const roundTrip = sanitize(plain(apply(fresh(), 'run:end', { mode: 'daily', complete: true, medal: 'silver' })));
ok(roundTrip !== null && roundTrip.runs.daily === 1 && roundTrip.medals.silver === 1, 'sanitize keeps a real record');

record = apply(fresh(), 'play:seconds', { seconds: 90.7 });
ok(record.playSeconds === 90, 'record_play_seconds adds whole seconds');
record = apply(record, 'play:seconds', { seconds: 99999 });
ok(record.playSeconds === 90 + 14400, 'record_play_seconds caps one session at 4 hours');
const unchanged = record;
ok(apply(unchanged, 'play:seconds', { seconds: -5 }) === unchanged, 'record_play_seconds ignores negative');
ok(apply(unchanged, 'play:seconds', { seconds: NaN }) === unchanged, 'record_play_seconds ignores NaN');
ok(apply(unchanged, 'play:seconds', {}) === unchanged, 'record_play_seconds ignores missing seconds');
ok(apply(unchanged, 'nope', {}) === unchanged, 'unknown event type ignored');
ok(apply(unchanged, 'toString', {}) === unchanged, 'inherited property names are not event types');
const source = fresh();
const before = JSON.stringify(source);
apply(source, 'job:complete', { job: 'taxi', tip: 1 });
ok(JSON.stringify(source) === before, 'reducer does not mutate its input');

const glueContext = vm.createContext({ Object, Array, Math, Number, JSON, Date, console });
vm.runInContext(`
  var storeData = {};
  var store = {
    get(key, fallback) { return Object.prototype.hasOwnProperty.call(storeData, key) ? JSON.parse(storeData[key]) : fallback; },
    set(key, value) { storeData[key] = JSON.stringify(value); },
  };
  var gameEvents = {
    handlers: {},
    on(type, handler) { (this.handlers[type] || (this.handlers[type] = [])).push(handler); },
    emit(type, payload) { for (const handler of this.handlers[type] || []) handler(payload); },
  };
  var pageHideHandlers = [];
  var window = { addEventListener(type, handler) { if (type === 'pagehide') pageHideHandlers.push(handler); } };
  var lastSeen = null;
`, glueContext);
for (const file of ['missions/career-record.js', 'missions/career-record-run.js']) {
  vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), glueContext, { filename: file });
}
const glue = source => vm.runInContext(source, glueContext);
glue('careerRecordListeners.push(record => { lastSeen = record; })');
ok(glue('loadCareerRecord().jobsDone') === 0, 'glue loads an empty record when nothing is stored');
glue("gameEvents.emit('job:complete', { job: 'taxi', tip: 2, pay: 10 })");
ok(glue('JSON.parse(storeData.careerStats).jobsByKind.taxi') === 1, 'glue saves the record after a bus job event');
ok(glue('lastSeen.jobsDone') === 1, 'glue notifies listeners with the new record');
glue("gameEvents.emit('combo:change', { multiplier: 4, streak: 9 })");
glue("gameEvents.emit('run:end', { mode: 'survival', complete: false, medal: null, newBest: true })");
ok(glue('loadCareerRecord().bestCombo') === 4 && glue('loadCareerRecord().runs.survival') === 1, 'glue records combo and run end from the bus');
glue("recordMatchEnd({ reason: 'time', place: 1, players: 2, kills: 3 })");
ok(glue('loadCareerRecord().mpWins') === 1, 'recordMatchEnd saves a multiplayer win');
glue('storeData.careerStats = JSON.stringify({ v: 1, jobsDone: -4 })');
ok(glue('loadCareerRecord().jobsDone') === 0, 'glue falls back to an empty record on corrupt storage');
glue("careerRecordListeners.push(() => { throw new Error('boom'); })");
glueContext.console = { error() {} };
ok(glue("recordCareerEvent('goal:done', {}).goalsDone") === 1, 'a throwing listener does not break the save');
glue('careerPlayFlush()');
ok(glue('loadCareerRecord().playSeconds') === 0, 'flush without a start adds nothing');
glue('careerPlayBegin(); careerPlayStartedAt -= 12000; pageHideHandlers[0]()');
ok(glue('loadCareerRecord().playSeconds') >= 12 && glue('careerPlayStartedAt !== null'), 'pagehide flushes playtime and keeps tracking');
glue('careerPlayStartedAt -= 5000; careerPlayFlush()');
ok(glue('loadCareerRecord().playSeconds') >= 17 && glue('careerPlayStartedAt === null'), 'flush adds elapsed seconds and stops tracking');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
