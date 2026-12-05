import { makeChecker, call, emptyRecord, applyEvent, dayAfter, days, poolOf, dayWithMetric, dayWithGoal, hardMetricDay, metricEvents, reach } from './career-goals-kit.mjs';

const { ok, finish } = makeChecker();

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

const dayGoals = call('drawDailyGoals', hardMetricDay);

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

function playNewDay(goalId, steps) {
  const day = dayWithGoal(goalId);
  const goals = call('drawDailyGoals', day);
  const goalIndex = goals.findIndex(drawn => drawn.id === goalId);
  const goal = goals[goalIndex];
  const yesterday = dayAfter(day, -1);
  let record = ['tips', 'jobsDone', 'runsCompleted'].reduce((noise, metric) => applyEvent(noise, ...metricEvents[metric](), yesterday), emptyRecord());
  let state = call('freshGoalsState', yesterday, emptyRecord());
  const progress = [];
  let completions = 0;
  for (let step = 0; step < steps; step++) {
    const next = applyEvent(record, ...metricEvents[goal.metric](), day);
    const settled = call('settleGoals', state, next, day, record);
    progress.push(call('goalProgress', goal, next, settled.state));
    completions += settled.completed.filter(index => index === goalIndex).length;
    state = settled.state;
    record = next;
  }
  return { progress: progress.join(), completions };
}

const jobsNewDay = playNewDay('jobs3', 3);
ok(jobsNewDay.progress === '1,2,3' && jobsNewDay.completions === 1, 'goals_first_event_counts day rollover then 3 jobs: jobs3 reads 1/3, 2/3, 3/3 and completes once');
const tipsNewDay = playNewDay('tips2', 2);
ok(tipsNewDay.progress === '1,2' && tipsNewDay.completions === 1, 'goals_first_event_counts day rollover then 2 tipped jobs: tips2 completes on the second');
const runNewDay = playNewDay('runs1', 1);
ok(runNewDay.progress === '1' && runNewDay.completions === 1, 'goals_first_event_counts a target-1 goal met by the first event of the day completes in the same settle');
const firstOfDay = applyEvent(recordWithEasy, 'job:complete', { job: 'taxi', tip: 0 }, nextDay);
const rolledFromBefore = call('settleGoals', firstSettle.state, firstOfDay, nextDay, recordWithEasy);
ok(JSON.stringify(rolledFromBefore.state.baseline) === JSON.stringify(call('freshGoalsState', nextDay, recordWithEasy).baseline) && rolledFromBefore.state.day === nextDay, 'goals_first_event_counts the new day baseline is the record before the first event');

finish();
