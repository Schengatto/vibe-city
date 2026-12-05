function todayStripGoalRows(record, streak, todayId) {
  const { goals, state } = currentGoals();
  return careerPanelGoals(goals, state, record, streak, todayId).rows
    .map(row => ({ id: row.id, progress: row.progress, target: row.target, done: row.done }));
}

function todayStripModel(nowMs) {
  const todayId = careerDayId(nowMs);
  const record = loadCareerRecord();
  const streak = loadCareerStreak();
  const dailyId = localChallenges(nowMs).daily.id;
  return {
    goals: todayStripGoalRows(record, streak, todayId),
    streak: { current: careerPanelStreak(streak, todayId).current, playedToday: record.lastDay === todayId },
    daily: { played: challengeLocalBest(dailyId) !== null, countdown: careerResetCountdown(nowMs) },
  };
}

function welcomeBackText(lastPlayDay, todayId, streakCurrent, shownDay) {
  if (!lastPlayDay || lastPlayDay >= todayId || shownDay === todayId) return null;
  if (streakCurrent > 0) return { key: 'today.welcomeStreak', params: { n: streakCurrent } };
  return { key: 'today.welcomeNew', params: {} };
}
