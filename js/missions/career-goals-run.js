const careerGoalListeners = [];

function loadCareerStreak() {
  return sanitizeStreak(store.get('careerStreak', null)) || emptyStreak();
}

function streakToastText(outcome) {
  const key = outcome.shieldEarned ? 'streak.shield' : 'streak.up';
  return t(key, { n: outcome.streak.current });
}

function settleCareerStreak() {
  const before = loadCareerStreak();
  const outcome = advanceStreak(before, careerDayId(Date.now()));
  if (outcome.streak === before) return before.current;
  store.set('careerStreak', outcome.streak);
  if (outcome.streak.current > 1) careerToastQueue.push(streakToastText(outcome));
  return outcome.streak.current;
}

function loadCareerGoalsState() {
  return sanitizeCareerGoals(store.get('careerGoals', null));
}

function ensureCareerGoalsState(record) {
  const dayId = careerDayId(Date.now());
  const saved = loadCareerGoalsState();
  if (saved !== null && saved.day >= dayId) return saved;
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

function payCareerGoal(goal, streakCurrent) {
  const xp = goalXp(goal.tier, streakCurrent);
  awardXp(xp);
  recordCareerEvent('goal:done');
  careerToastQueue.push(goalToastText('goal.done', goal.id, xp));
}

function payCareerGoalsBonus(streakCurrent) {
  const xp = goalBonusXp(streakCurrent);
  awardXp(xp);
  careerToastQueue.push(goalToastText('goal.allDone', null, xp));
}

function settleCareerGoals(record, recordBefore = record) {
  const saved = loadCareerGoalsState();
  const result = settleGoals(saved, record, careerDayId(Date.now()), recordBefore);
  if (result.state !== saved) store.set('careerGoals', result.state);
  const goals = drawDailyGoals(result.state.day);
  if (!result.completed.length && !result.bonus) return;
  const streakCurrent = settleCareerStreak();
  for (const index of result.completed) payCareerGoal(goals[index], streakCurrent);
  if (result.bonus) payCareerGoalsBonus(streakCurrent);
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
