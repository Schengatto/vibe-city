import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';

const { JS_DIR } = runtime;
export const source = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');
export const plain = value => JSON.parse(JSON.stringify(value));

export function makeChecker() {
  let pass = 0, fail = 0;
  const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
  const finish = () => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); };
  return { ok, finish };
}

export const clock = { now: Date.UTC(2026, 11, 5, 10) };
class ClockDate extends Date {
  static now() { return clock.now; }
}

export function buildContext(files, setup = '') {
  const context = vm.createContext({ Object, Array, Math, Number, JSON, Date: ClockDate, Set, console, setTimeout: (fn, ms) => context.timers.push({ fn, ms }), timers: [] });
  vm.runInContext(setup, context);
  for (const file of files) vm.runInContext(source(file), context, { filename: file });
  return context;
}

const PURE_FILES = ['challenges/challenge-def.js', 'ui/rank.js', 'missions/career-record.js', 'missions/career-goals-pool.js', 'missions/career-goals.js'];
const pure = buildContext(PURE_FILES);
export const call = (name, ...args) => { pure.__args = args; return plain(vm.runInContext(`${name}(...__args)`, pure)); };
export const emptyRecord = () => call('emptyCareerRecord');
export const applyEvent = (record, type, payload, day = '2026-12-05') => call('applyRecordEvent', record, type, payload, day);
export const dayAfter = (dayId, offset) => new Date(Date.parse(dayId) + offset * 86400000).toISOString().slice(0, 10);
export const days = (count, start = '2026-12-01') => Array.from({ length: count }, (_, i) => dayAfter(start, i));
export const poolOf = () => plain(vm.runInContext('CAREER_GOAL_POOL', pure));
export const dayWithMetric = metric => days(400).find(day => call('drawDailyGoals', day).some(goal => goal.metric === metric));
export const dayWithGoal = goalId => days(400).find(day => call('drawDailyGoals', day).some(goal => goal.id === goalId));

export const hardMetricDay = '2026-12-05';
export const metricEvents = {
  jobsDone: () => ['job:complete', { job: 'taxi', tip: 0 }],
  tips: () => ['job:complete', { job: 'taxi', tip: 1 }],
  runsCompleted: () => ['run:end', { mode: 'shift', complete: true }],
  'runs.daily': () => ['run:end', { mode: 'daily' }],
  'runs.survival': () => ['run:end', { mode: 'survival' }],
  'runs.race': () => ['run:end', { mode: 'race' }],
  'jobsByKind.pizza': () => ['job:complete', { job: 'pizza', tip: 0 }],
  'medals.any': () => ['run:end', { mode: 'shift', medal: 'silver' }],
  'medals.gold': () => ['run:end', { mode: 'shift', medal: 'gold' }],
  mpMatches: () => ['match:end', { reason: 'time', place: 1, players: 2, kills: 0 }],
};
export const reach = (record, goal, day = hardMetricDay) => {
  let next = record;
  for (let i = 0; i < goal.target; i++) next = applyEvent(next, ...metricEvents[goal.metric](), day);
  return next;
};

export const GLUE_FILES = ['challenges/challenge-def.js', 'ui/rank.js', 'missions/career-record.js', 'missions/career-record-run.js', 'missions/career-goals-pool.js', 'missions/career-goals.js', 'missions/career-streak.js', 'missions/career-goals-run.js'];
export const GLUE_SETUP = `
  var storeData = {};
  var store = {
    get(key, fallback) { return Object.prototype.hasOwnProperty.call(storeData, key) ? JSON.parse(storeData[key]) : fallback; },
    set(key, value) { storeData[key] = JSON.stringify(value); },
  };
  var awards = [];
  var awardXp = amount => { awards.push(amount); return { gained: amount }; };
  var toasts = [];
  var careerToastQueue = { push(text) { toasts.push(text); } };
  var t = (key, params) => params ? key + JSON.stringify(params) : key;
  var gameEvents = {
    handlers: {},
    on(type, handler) { (this.handlers[type] || (this.handlers[type] = [])).push(handler); },
    emit(type, payload) { for (const handler of this.handlers[type] || []) handler(payload); },
  };
`;
