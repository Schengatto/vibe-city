import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const source = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

const clock = { now: Date.UTC(2026, 11, 5, 10) };
class ClockDate extends Date {
  static now() { return clock.now; }
}

function buildContext(files, setup = '') {
  const context = vm.createContext({ Object, Array, Math, Number, JSON, Date: ClockDate, Set, console, setTimeout: (fn, ms) => context.timers.push({ fn, ms }), timers: [] });
  vm.runInContext(setup, context);
  for (const file of files) vm.runInContext(source(file), context, { filename: file });
  return context;
}

const PURE_FILES = ['challenges/challenge-def.js', 'ui/rank.js', 'missions/career-record.js', 'missions/career-goals-pool.js', 'missions/career-goals.js'];
const pure = buildContext(PURE_FILES);
const call = (name, ...args) => { pure.__args = args; return plain(vm.runInContext(`${name}(...__args)`, pure)); };
const emptyRecord = () => call('emptyCareerRecord');
const applyEvent = (record, type, payload, day = '2026-12-05') => call('applyRecordEvent', record, type, payload, day);
const dayAfter = (dayId, offset) => new Date(Date.parse(dayId) + offset * 86400000).toISOString().slice(0, 10);
const days = (count, start = '2026-12-01') => Array.from({ length: count }, (_, i) => dayAfter(start, i));
const poolOf = () => plain(vm.runInContext('CAREER_GOAL_POOL', pure));
const dayWithMetric = metric => days(400).find(day => call('drawDailyGoals', day).some(goal => goal.metric === metric));

const first = call('drawDailyGoals', '2026-12-05');
ok(JSON.stringify(first.map(goal => goal.id)) === JSON.stringify(call('drawDailyGoals', '2026-12-05').map(goal => goal.id)), 'goals_deterministic same dayId gives same ids');
const monthDraws = days(30).map(day => call('drawDailyGoals', day));
ok(monthDraws.every(draw => draw.length === 3 && draw.map(goal => goal.tier).join() === 'easy,medium,hard'), 'goals_deterministic 30 days: always 3 goals easy/medium/hard');
ok(monthDraws.every(draw => new Set(draw.map(goal => goal.metric)).size === 3), 'goals_deterministic 30 days: distinct metrics');
ok(new Set(monthDraws.map(draw => draw.map(goal => goal.id).join())).size > 5, 'goals_deterministic goals vary across days');

const pool = poolOf();
ok(['easy', 'medium', 'hard'].every(tier => pool.filter(goal => goal.tier === tier).length >= 4), 'pool has at least 4 goals per tier');
ok(new Set(pool.map(goal => goal.id)).size === pool.length, 'pool ids are unique');
ok(pool.every(goal => Number.isInteger(goal.target) && goal.target > 0), 'pool targets are positive integers');
const yearDraws = days(365).map(day => call('drawDailyGoals', day));
ok(yearDraws.every(draw => draw.filter(goal => goal.mpOnly).length <= 1), 'goals_mp_rule at most one mpOnly goal per day over 365 days');
ok(yearDraws.every(draw => !draw[2].mpOnly) && pool.filter(goal => goal.tier === 'hard').every(goal => !goal.mpOnly), 'goals_mp_rule never in the hard tier');
ok(yearDraws.some(draw => draw.some(goal => goal.mpOnly)) && yearDraws.some(draw => !draw.some(goal => goal.mpOnly)), 'goals_mp_rule mp goals appear on some days only');
ok(pool.filter(goal => goal.mpOnly).every(goal => goal.metric === 'mpMatches') && pool.filter(goal => !goal.mpOnly).every(goal => goal.metric !== 'mpMatches'), 'mpOnly flag matches the mpMatches metric');

const noiseRecord = applyEvent(applyEvent(emptyRecord(), 'job:complete', { job: 'pizza', tip: 5 }), 'run:end', { mode: 'daily', complete: true, medal: 'gold' });
const baselineState = call('freshGoalsState', '2026-12-05', noiseRecord);
const jobsGoal = { id: 'x', metric: 'jobsDone', target: 1, tier: 'easy' };
const pizzaGoal = { id: 'y', metric: 'jobsByKind.pizza', target: 1, tier: 'easy' };
const anyMedalGoal = { id: 'z', metric: 'medals.any', target: 1, tier: 'easy' };
ok(call('goalProgress', jobsGoal, noiseRecord, baselineState) === 0, 'goals_progress_baseline record before the draw is not counted');
const afterJob = applyEvent(noiseRecord, 'job:complete', { job: 'pizza', tip: 0 });
ok(call('goalProgress', jobsGoal, afterJob, baselineState) === 1 && call('goalProgress', pizzaGoal, afterJob, baselineState) === 1, 'goals_progress_baseline counts only the delta');
ok(call('goalProgress', anyMedalGoal, noiseRecord, baselineState) === 0, 'goals_progress_baseline medals.any starts at zero');
ok(call('goalProgress', anyMedalGoal, applyEvent(noiseRecord, 'run:end', { mode: 'shift', medal: 'bronze' }), baselineState) === 1, 'medals.any sums every medal kind');
const comboState = call('goalWithCombo', baselineState, 4);
ok(call('goalProgress', { id: 'c', metric: 'comboToday', target: 3, tier: 'easy' }, noiseRecord, comboState) === 4 && call('goalWithCombo', comboState, 2).comboToday === 4, 'comboToday comes from state and keeps the daily maximum');

const hardMetricDay = '2026-12-05';
const dayGoals = call('drawDailyGoals', hardMetricDay);
const metricEvents = {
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
const reach = (record, goal, day = hardMetricDay) => {
  let next = record;
  for (let i = 0; i < goal.target; i++) next = applyEvent(next, ...metricEvents[goal.metric](), day);
  return next;
};

let state = call('freshGoalsState', hardMetricDay, emptyRecord());
const recordWithEasy = reach(emptyRecord(), dayGoals[0]);
const firstSettle = call('settleGoals', state, recordWithEasy, hardMetricDay);
ok(firstSettle.completed.length === 1 && firstSettle.completed[0] === 0 && firstSettle.bonus === false, 'goals_complete_once first settle completes the easy goal');
const secondSettle = call('settleGoals', firstSettle.state, recordWithEasy, hardMetricDay);
ok(secondSettle.completed.length === 0 && secondSettle.bonus === false, 'goals_complete_once settle twice: second completed is empty');

const nextDay = '2026-12-06';
const rolled = call('settleGoals', firstSettle.state, recordWithEasy, nextDay);
ok(rolled.completed.length === 0 && rolled.state.day === nextDay && rolled.state.done.every(flag => !flag), 'goals_new_day_resets new day gives a fresh state without pay');
ok(JSON.stringify(rolled.state.baseline) === JSON.stringify(call('freshGoalsState', nextDay, recordWithEasy).baseline), 'goals_new_day_resets baseline is re-snapshotted without carry-over');

const fromNull = call('settleGoals', null, recordWithEasy, hardMetricDay);
ok(fromNull.completed.length === 0 && fromNull.state.day === hardMetricDay, 'settle with no saved state starts fresh');

let allDoneRecord = emptyRecord();
for (const goal of dayGoals.filter(goal => goal.metric !== 'comboToday')) allDoneRecord = reach(allDoneRecord, goal);
let comboAware = call('freshGoalsState', hardMetricDay, emptyRecord());
const comboGoal = dayGoals.find(goal => goal.metric === 'comboToday');
if (comboGoal) comboAware = call('goalWithCombo', comboAware, comboGoal.target);
const allSettle = call('settleGoals', comboAware, allDoneRecord, hardMetricDay);
ok(allSettle.completed.length === 3 && allSettle.bonus === true && allSettle.state.bonusPaid === true, 'goals_bonus_once all three done gives the bonus');
const againSettle = call('settleGoals', allSettle.state, allDoneRecord, hardMetricDay);
ok(againSettle.bonus === false && againSettle.completed.length === 0, 'goals_bonus_once the bonus is not paid twice');
const stepwise = call('settleGoals', call('settleGoals', comboAware, reach(emptyRecord(), dayGoals[0]), hardMetricDay).state, allDoneRecord, hardMetricDay);
ok(stepwise.bonus === true && stepwise.completed.length === 2, 'goals_bonus_once bonus arrives with the last goal when settled stepwise');

const mpDay = dayWithMetric('mpMatches');
const mpGoals = call('drawDailyGoals', mpDay);
const mpIndex = mpGoals.findIndex(goal => goal.metric === 'mpMatches');
const mpState = call('freshGoalsState', mpDay, emptyRecord());
const mpRecord = reach(emptyRecord(), mpGoals[mpIndex], mpDay);
ok(call('settleGoals', mpState, mpRecord, mpDay).completed.includes(mpIndex), 'goals_mp_metric_progresses match:end completes the mpMatches goal');
ok(call('settleGoals', mpState, applyEvent(emptyRecord(), 'match:end', { reason: 'left', place: 1, players: 2, kills: 0 }, mpDay), mpDay).completed.length === 0, 'unfinished match does not progress mp goals');

ok(call('goalXp', 'hard', 1) === 90 && call('goalXp', 'easy', 1) === 40 && call('goalXp', 'medium', 1) === 60, 'goalXp_values base amounts');
ok(call('goalXp', 'hard', 6) === 135 && call('goalXp', 'easy', 20) === 60 && call('goalXp', 'hard', 0) === 90, 'goalXp_values streak multiplier caps at +50% and floors at base');
ok(call('goalXp', 'medium', 3) === 72 && call('goalBonusXp', 1) === 60 && call('goalBonusXp', 6) === 90, 'goalXp_values medium streak 3 and bonus scaling');

const validState = call('freshGoalsState', '2026-12-05', emptyRecord());
const sanitized = call('sanitizeCareerGoals', { ...validState, extra: 'x' });
ok(sanitized !== null && sanitized.extra === undefined && JSON.stringify(sanitized) === JSON.stringify(validState), 'goals_rejects_corrupt valid state kept and unknown fields dropped');
const corruptCases = [
  null, [], 'x', 3, { v: 2 }, {},
  { ...validState, day: 'yesterday' }, { ...validState, day: 5 },
  { ...validState, done: [true, true] }, { ...validState, done: [true, true, 'no'] }, { ...validState, done: 'abc' },
  { ...validState, bonusPaid: 'yes' }, { ...validState, comboToday: -1 }, { ...validState, comboToday: 1.5 },
  { ...validState, baseline: null }, { ...validState, baseline: [] }, { ...validState, baseline: { ...validState.baseline, jobsDone: -3 } },
  { ...validState, baseline: { jobsDone: 1 } }, { ...validState, baseline: { ...validState.baseline, tips: 'x' } },
];
ok(corruptCases.every(value => call('sanitizeCareerGoals', value) === null), 'goals_rejects_corrupt every malformed state returns null without throwing');

const GLUE_FILES = ['challenges/challenge-def.js', 'ui/rank.js', 'missions/career-record.js', 'missions/career-record-run.js', 'missions/career-goals-pool.js', 'missions/career-goals.js', 'missions/career-streak.js', 'missions/career-goals-run.js'];
const GLUE_SETUP = `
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
const glue = buildContext(GLUE_FILES, GLUE_SETUP);
const glueRun = expression => plain(vm.runInContext(expression, glue));
const emitEvent = (type, payload) => { glue.__payload = payload; vm.runInContext(`gameEvents.emit(${JSON.stringify(type)}, __payload)`, glue); };
vm.runInContext('var listenerCalls = []; careerGoalListeners.push(indexes => listenerCalls.push(indexes.slice()));', glue);
const gameplayEvent = goal => goal.metric === 'comboToday' ? ['combo:change', { multiplier: goal.target, streak: 1 }] : null;
const playGoal = goal => {
  const combo = gameplayEvent(goal);
  if (combo) return emitEvent(...combo);
  if (goal.metric === 'mpMatches') { for (let i = 0; i < goal.target; i++) glue.recordMatchEnd({ reason: 'time', place: 1, players: 2, kills: 0 }); return; }
  for (let i = 0; i < goal.target; i++) emitEvent(...metricEvents[goal.metric]());
};

const todaysGoals = glueRun('currentGoals().goals');
ok(todaysGoals.length === 3 && glueRun('currentGoals().state.day') === '2026-12-05', 'currentGoals returns the day goals and persists the state');
playGoal(todaysGoals[0]);
ok(glueRun('awards').join() === '40', 'glue pays the easy goal once through awardXp');
ok(glueRun('toasts').length === 1 && glueRun('toasts')[0].startsWith('goal.done'), 'glue queues one goal.done toast per goal');
ok(glueRun('loadCareerRecord().goalsDone') === 1, 'glue records goal:done in the career record');
ok(JSON.stringify(glueRun('listenerCalls')) === '[[0]]', 'careerGoalListeners receive the completed indexes');
playGoal(todaysGoals[0]);
emitEvent('job:complete', { job: 'taxi', tip: 0 });
ok(glueRun('awards').length === 1 && glueRun('loadCareerRecord().goalsDone') === 1, 'goals_no_double_pay_same_day more play on a done goal pays nothing');
playGoal(todaysGoals[1]);
playGoal(todaysGoals[2]);
ok(glueRun('awards').slice(0, 3).join() === todaysGoals.map(goal => ({ easy: 40, medium: 60, hard: 90 })[goal.tier]).join() && glueRun('awards')[3] === 60, 'goal and bonus amounts follow the tiers at streak 1');
ok(glueRun('toasts').length === 4 && glueRun('toasts')[3].startsWith('goal.allDone'), 'glue queues the allDone toast after the three goal toasts');
ok(glueRun('loadCareerRecord().goalsDone') === 3 && glueRun('currentGoals().state.bonusPaid') === true, 'goals_no_double_pay_same_day re-entrant goal:done events settle idempotently');
emitEvent('job:complete', { job: 'taxi', tip: 0 });
ok(glueRun('awards').length === 4, 'goals_no_double_pay_same_day nothing more is paid after the bonus');

clock.now += 86400000;
emitEvent('job:complete', { job: 'taxi', tip: 0 });
ok(glueRun('currentGoals().state.day') === '2026-12-06' && glueRun('currentGoals().state.done.some(Boolean)') === false && glueRun('awards').length === 4, 'goals_new_day_resets glue starts a fresh day without pay');

const savedBeforeClockBack = glue.storeData.careerGoals;
const awardsBeforeClockBack = glueRun('awards').length;
const goalsBeforeClockBack = glueRun('currentGoals().goals').map(goal => goal.id).join();
clock.now -= 86400000;
emitEvent('job:complete', { job: 'taxi', tip: 0 });
ok(glue.storeData.careerGoals === savedBeforeClockBack && glueRun('currentGoals().state.day') === '2026-12-06', 'goals_clock_back keeps the saved state instead of a fresh one');
ok(glueRun('currentGoals().goals').map(goal => goal.id).join() === goalsBeforeClockBack, 'goals_clock_back goals still follow the saved day');
clock.now += 86400000;
emitEvent('job:complete', { job: 'taxi', tip: 0 });
ok(glueRun('awards').length === awardsBeforeClockBack, 'goals_clock_back flipping the clock pays nothing twice');
const backState = call('freshGoalsState', '2026-12-06', emptyRecord());
const backSettle = call('settleGoals', { ...backState, done: [true, true, true], bonusPaid: true }, emptyRecord(), '2026-12-05');
ok(backSettle.state.day === '2026-12-06' && backSettle.completed.length === 0 && backSettle.bonus === false && backSettle.state.done.every(Boolean), 'goals_clock_back settleGoals keeps the saved future day and pays nothing');

glue.storeData.careerGoals = '{"v":1,"day":"bad"}';
ok(glueRun('currentGoals().state.day') === '2026-12-06', 'goals_rejects_corrupt glue falls back to a fresh state');

clock.now = Date.UTC(2026, 11, 5, 10);
const streakGlue = buildContext(GLUE_FILES, GLUE_SETUP);
const streakGlueRun = expression => plain(vm.runInContext(expression, streakGlue));
const richRecord = call('emptyCareerRecord');
for (const field of Object.keys(richRecord)) {
  if (field === 'v') continue;
  if (typeof richRecord[field] === 'number') richRecord[field] = 50;
  else if (richRecord[field] !== null && typeof richRecord[field] === 'object') for (const key of Object.keys(richRecord[field])) richRecord[field][key] = 50;
}
const streakGoalsState = { ...call('freshGoalsState', '2026-12-05', emptyRecord()), comboToday: 100 };
streakGlue.storeData.careerStats = JSON.stringify(richRecord);
streakGlue.storeData.careerGoals = JSON.stringify(streakGoalsState);
streakGlue.storeData.careerStreak = JSON.stringify({ v: 1, current: 6, best: 6, shields: 0, lastDay: '2026-12-04' });
streakGlue.__payload = { job: 'taxi', tip: 0 };
vm.runInContext("gameEvents.emit('job:complete', __payload)", streakGlue);
ok(streakGlueRun('awards').join() === '60,90,135,90', 'goals_streak_multiplier XP follows the advanced streak: +50% at day 7 on goals and bonus');
ok(JSON.parse(streakGlue.storeData.careerStreak).current === 7 && JSON.parse(streakGlue.storeData.careerStreak).shields === 1, 'goals_streak_multiplier streak saved once with the earned shield');
ok(streakGlueRun('toasts').length === 5 && streakGlueRun('toasts')[0] === 'streak.shield{"n":7}', 'goals_streak_multiplier one streak toast before the goal toasts');
vm.runInContext("gameEvents.emit('job:complete', __payload)", streakGlue);
ok(streakGlueRun('awards').length === 4 && JSON.parse(streakGlue.storeData.careerStreak).current === 7, 'goals_streak_multiplier later play the same day does not advance the streak again');

const toastContext = buildContext(['ui/career-toast.js'], `
  var shown = [];
  var element = { textContent: '', classList: { add() { shown.push(element.textContent); }, remove() { shown.push('hidden'); } } };
  var document = { getElementById: id => id === 'careerToast' ? element : null };
`);
ok(!('$' in toastContext), 'toast queue runs without the ui-hud $ helper, which loads after career-look.js');
const toastRun = expression => plain(vm.runInContext(expression, toastContext));
vm.runInContext("careerToastQueue.push('one'); careerToastQueue.push('two'); careerToastQueue.push('');", toastContext);
ok(JSON.stringify(toastRun('shown')) === '["one"]' && toastContext.timers.length === 1 && toastContext.timers[0].ms === 2500, 'toast queue shows one toast at a time for about 2.5 s');
toastContext.timers.shift().fn();
ok(JSON.stringify(toastRun('shown')) === '["one","hidden"]', 'toast queue hides the current toast before the next');
toastContext.timers.shift().fn();
ok(JSON.stringify(toastRun('shown')) === '["one","hidden","two"]', 'toast queue shows the next toast after the gap');
toastContext.timers.shift().fn();
toastContext.timers.shift().fn();
ok(toastRun('careerToastQueue.busy') === false && toastRun('careerToastQueue.pending.length') === 0, 'toast queue goes idle when empty');
vm.runInContext("careerToastQueue.push('three')", toastContext);
ok(toastRun('shown').pop() === 'three', 'toast queue restarts after going idle');

const noElement = buildContext(['ui/career-toast.js'], 'var document = { getElementById: () => null };');
let missingThrew = false;
try { vm.runInContext("careerToastQueue.push('x')", noElement); } catch { missingThrew = true; }
ok(!missingThrew && noElement.timers.length === 0, 'toast queue tolerates a missing element');

const indexHtml = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
ok(/career-record-run\.js[^\n]*\n\s*<script src="js\/missions\/career-goals-pool\.js"><\/script>\s*<script src="js\/missions\/career-goals\.js"><\/script>\s*<script src="js\/ui\/career-toast\.js"><\/script>\s*<script src="js\/missions\/career-streak\.js"><\/script>\s*<script src="js\/missions\/career-goals-run\.js"><\/script>/.test(indexHtml), 'index.html loads the goal scripts in dependency order');
ok(indexHtml.includes('id="careerToast"') && indexHtml.includes('#careerToast.show'), 'index.html has the career toast element and CSS');
const { REPLAY_FILES } = (await import('node:module')).createRequire(import.meta.url)('./replay-runtime.js');
ok(REPLAY_FILES.length > 0 && !REPLAY_FILES.some(file => /career/i.test(file)), 'headless replay bundle does not include career files');
for (const file of ['career-goals-pool.js', 'career-goals.js', 'career-goals-run.js']) {
  ok(source('missions/' + file).split('\n').length <= 181 && !/\/\/|\/\*/.test(source('missions/' + file)), `${file} stays within 180 lines without comments`);
}
ok(source('ui/career-toast.js').split('\n').length <= 181 && !/\/\/|\/\*/.test(source('ui/career-toast.js')), 'career-toast.js stays within 180 lines without comments');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
