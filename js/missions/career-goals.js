const CAREER_GOALS_COUNT = CAREER_GOAL_TIERS.length;
const CAREER_GOALS_STREAK_BONUS_STEP = 0.1;
const CAREER_GOALS_STREAK_BONUS_STEPS_MAX = 5;

function freshGoalsState(dayId, record) {
  const baseline = Object.fromEntries(CAREER_GOAL_RECORD_METRICS.map(metric => [metric, goalRecordValue(record, metric)]));
  return { v: 1, day: dayId, baseline, comboToday: 0, done: CAREER_GOAL_TIERS.map(() => false), bonusPaid: false };
}

function goalSanitizeBaseline(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const baseline = {};
  for (const metric of CAREER_GOAL_RECORD_METRICS) {
    if (!careerIsCounter(value[metric])) return null;
    baseline[metric] = value[metric];
  }
  return baseline;
}

function sanitizeCareerGoals(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) || value.v !== 1) return null;
  if (typeof value.day !== 'string' || !CAREER_DAY_PATTERN.test(value.day)) return null;
  if (!careerIsCounter(value.comboToday) || typeof value.bonusPaid !== 'boolean') return null;
  const validDone = Array.isArray(value.done) && value.done.length === CAREER_GOALS_COUNT && value.done.every(flag => typeof flag === 'boolean');
  const baseline = goalSanitizeBaseline(value.baseline);
  if (!validDone || baseline === null) return null;
  return { v: 1, day: value.day, baseline, comboToday: value.comboToday, done: value.done.slice(), bonusPaid: value.bonusPaid };
}

function goalProgress(goal, record, state) {
  if (goal.metric === CAREER_GOAL_COMBO_METRIC) return state.comboToday;
  return Math.max(0, goalRecordValue(record, goal.metric) - state.baseline[goal.metric]);
}

function goalWithCombo(state, multiplier) {
  const reached = careerIsCounter(multiplier) ? multiplier : 0;
  return reached > state.comboToday ? { ...state, comboToday: reached } : state;
}

function settleGoals(state, record, clockDayId, recordBefore = record) {
  const dayId = state !== null && clockDayId < state.day ? state.day : clockDayId;
  const today = state === null || state.day !== dayId ? freshGoalsState(dayId, recordBefore) : state;
  const goals = drawDailyGoals(dayId);
  const completed = goals.map((goal, index) => index).filter(index => !today.done[index] && goalProgress(goals[index], record, today) >= goals[index].target);
  const done = today.done.map((flag, index) => flag || completed.includes(index));
  const bonus = !today.bonusPaid && done.every(Boolean);
  if (!completed.length && !bonus) return { state: today, completed, bonus };
  return { state: { ...today, done, bonusPaid: today.bonusPaid || bonus }, completed, bonus };
}

function goalStreakMultiplier(streakCurrent) {
  const steps = Math.min(Math.max(streakCurrent - 1, 0), CAREER_GOALS_STREAK_BONUS_STEPS_MAX);
  return 1 + CAREER_GOALS_STREAK_BONUS_STEP * steps;
}

function goalXp(tier, streakCurrent) {
  return Math.round(GOAL_XP[tier] * goalStreakMultiplier(streakCurrent));
}

function goalBonusXp(streakCurrent) {
  return Math.round(GOALS_BONUS_XP * goalStreakMultiplier(streakCurrent));
}
