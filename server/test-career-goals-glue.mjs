import vm from 'node:vm';
import { makeChecker, plain, clock, buildContext, call, emptyRecord, applyEvent, metricEvents, dayAfter, dayWithGoal, GLUE_FILES, GLUE_SETUP } from './career-goals-kit.mjs';

const { ok, finish } = makeChecker();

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

function newDayGlue(goalId) {
  const day = dayWithGoal(goalId);
  const yesterday = dayAfter(day, -1);
  clock.now = Date.parse(day + 'T10:00:00Z');
  const context = buildContext(GLUE_FILES, GLUE_SETUP);
  const yesterdayRecord = ['tips', 'jobsDone', 'runsCompleted', 'mpMatches'].reduce((record, metric) => applyEvent(record, ...metricEvents[metric](), yesterday), emptyRecord());
  context.storeData.careerStats = JSON.stringify(yesterdayRecord);
  context.storeData.careerGoals = JSON.stringify(call('freshGoalsState', yesterday, emptyRecord()));
  const run = expression => plain(vm.runInContext(expression, context));
  const emit = (type, payload) => { context.__payload = payload; vm.runInContext(`gameEvents.emit(${JSON.stringify(type)}, __payload)`, context); };
  const progress = () => run(`(() => { const { goals, state } = currentGoals(); return goalProgress(goals.find(goal => goal.id === ${JSON.stringify(goalId)}), loadCareerRecord(), state); })()`);
  const paidFor = () => run('toasts').filter(text => text.includes(`"goal.${goalId}"`)).length;
  const exec = expression => { vm.runInContext(expression, context); };
  return { run, exec, emit, progress, paidFor };
}

const jobsGlue = newDayGlue('jobs3');
for (let job = 0; job < 3; job++) jobsGlue.emit(...metricEvents.jobsDone());
ok(jobsGlue.progress() === 3 && jobsGlue.paidFor() === 1 && jobsGlue.run('awards').join() === '40', 'goals_first_event_counts glue: day rollover then 3 jobs pays jobs3 at 3/3 once');
jobsGlue.emit(...metricEvents.jobsDone());
ok(jobsGlue.paidFor() === 1 && jobsGlue.run('awards').length === 1, 'goals_first_event_counts glue: a fourth job pays nothing twice');

const tipsGlue = newDayGlue('tips2');
for (let job = 0; job < 2; job++) tipsGlue.emit(...metricEvents.tips());
ok(tipsGlue.progress() === 2 && tipsGlue.paidFor() === 1, 'goals_first_event_counts glue: day rollover then 2 tipped jobs pays tips2 once');

const flushedRunGlue = newDayGlue('runs1');
flushedRunGlue.exec('careerPlayBegin()');
clock.now += 60000;
flushedRunGlue.exec('careerPlayFlush()');
flushedRunGlue.emit(...metricEvents.runsCompleted());
ok(flushedRunGlue.progress() === 1 && flushedRunGlue.paidFor() === 1, 'goals_first_event_counts glue: the endGame play flush then run:end pays runs1 once');
const bareRunGlue = newDayGlue('runs1');
bareRunGlue.emit(...metricEvents.runsCompleted());
ok(bareRunGlue.progress() === 1 && bareRunGlue.paidFor() === 1, 'goals_first_event_counts glue: run:end as the first event of the day pays runs1 at once');
const matchGlue = newDayGlue('mp1');
matchGlue.exec("recordMatchEnd({ reason: 'time', place: 1, players: 2, kills: 0 })");
ok(matchGlue.progress() === 1 && matchGlue.paidFor() === 1, 'goals_first_event_counts glue: a finished match as the first event of the day pays mp1');

finish();
