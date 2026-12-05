function goalProgressRows(goals, state, record) {
  return goals.map((goal, index) => ({
    id: goal.id,
    progress: Math.min(goal.target, goalProgress(goal, record, state)),
    target: goal.target,
    done: !!state.done[index],
  }));
}

function movedGoalRow(before, after) {
  if (!Array.isArray(before)) return null;
  const progressBefore = new Map(before.map(row => [row.id, row.progress]));
  return after.find(row => !row.done && row.progress < row.target && progressBefore.has(row.id) && row.progress > progressBefore.get(row.id)) || null;
}

function whatNextLine({ before, after, streak, todayId, dailyPlayed, countdown }) {
  const moved = movedGoalRow(before, after);
  if (moved) return { key: 'next.goal', params: { n: moved.target - moved.progress, goalId: moved.id }, playDaily: false };
  if (streak.lastDay === todayId && streak.current > 0) return { key: 'next.streak', params: { n: streak.current }, playDaily: false };
  if (!dailyPlayed) return { key: 'next.daily', params: {}, playDaily: true };
  return { key: 'next.countdown', params: { hours: countdown.hours, minutes: countdown.minutes }, playDaily: false };
}
