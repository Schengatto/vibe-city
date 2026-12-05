const careerGoalListeners = [];

function goalStreakCurrent() {
  return 1;
}

function loadCareerGoalsState() {
  return sanitizeCareerGoals(store.get('careerGoals', null));
}

function ensureCareerGoalsState(record) {
  const dayId = careerDayId(Date.now());
  const saved = loadCareerGoalsState();
  if (saved !== null && saved.day === dayId) return saved;
  const fresh = freshGoalsState(dayId, record);
  store.set('careerGoals', fresh);
  return fresh;
}

function currentGoals() {
  const state = ensureCareerGoalsState(loadCareerRecord());
  return { goals: drawDailyGoals(state.day), state };
}

function goalToastText(key, goalId, xp) {
  const goal = goalId === null ? '' : t('goal.' + goalId);
  return t(key, { goal, xp });
}

function payCareerGoal(goal) {
  const xp = goalXp(goal.tier, goalStreakCurrent());
  awardXp(xp);
  recordCareerEvent('goal:done');
  careerToastQueue.push(goalToastText('goal.done', goal.id, xp));
}

function payCareerGoalsBonus() {
  const xp = goalBonusXp(goalStreakCurrent());
  awardXp(xp);
  careerToastQueue.push(goalToastText('goal.allDone', null, xp));
}

function settleCareerGoals(record) {
  const saved = loadCareerGoalsState();
  const result = settleGoals(saved, record, careerDayId(Date.now()));
  if (result.state !== saved) store.set('careerGoals', result.state);
  const goals = drawDailyGoals(result.state.day);
  for (const index of result.completed) payCareerGoal(goals[index]);
  if (result.bonus) payCareerGoalsBonus();
  if (!result.completed.length) return;
  for (const listener of careerGoalListeners.slice()) {
    try { listener(result.completed); } catch (error) { console.error('career goal listener failed', error); }
  }
}

function trackGoalCombo(payload) {
  const record = loadCareerRecord();
  const state = ensureCareerGoalsState(record);
  const next = goalWithCombo(state, payload && payload.multiplier);
  if (next === state) return;
  store.set('careerGoals', next);
  settleCareerGoals(record);
}

careerRecordListeners.push(settleCareerGoals);

if (typeof gameEvents !== 'undefined') gameEvents.on('combo:change', trackGoalCombo);
