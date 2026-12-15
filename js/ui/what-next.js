let whatNextGoalsBefore = null;
const WHAT_NEXT_DAILY_KEYS = ['next.daily', 'next.countdown'];

function snapshotWhatNextGoals() {
  const { goals, state } = currentGoals();
  whatNextGoalsBefore = goalProgressRows(goals, state, loadCareerRecord());
}

function isDailyPlayed(dailyDef) {
  if (!dailyDef) return true;
  if (runConfig && runConfig.challengeId === dailyDef.id) return true;
  return challengeLocalBest(dailyDef.id) !== null;
}

function launchTodaysDaily(dailyDef) {
  launchRun(challengeRunConfig(dailyDef, false));
}

function renderWhatNext() {
  const line = $('#runResultNext'); if (!line) return;
  const nowMs = Date.now();
  const { goals, state } = currentGoals();
  const dailyDef = localChallenges(nowMs).daily;
  const next = whatNextLine({
    before: whatNextGoalsBefore,
    after: goalProgressRows(goals, state, loadCareerRecord()),
    streak: loadCareerStreak(),
    todayId: careerDayId(nowMs),
    dailyPlayed: isDailyPlayed(dailyDef),
    countdown: careerResetCountdown(nowMs),
  });
  if (!spExtraModesOn() && WHAT_NEXT_DAILY_KEYS.includes(next.key)) { line.classList.add('hidden'); return; }
  const params = next.params.goalId ? { ...next.params, goal: t('goal.' + next.params.goalId) } : next.params;
  $('#runResultNextText').textContent = t(next.key, params);
  const play = $('#runResultNextPlay');
  play.classList.toggle('hidden', !next.playDaily);
  play.onclick = next.playDaily ? () => launchTodaysDaily(dailyDef) : null;
  line.classList.remove('hidden');
}
