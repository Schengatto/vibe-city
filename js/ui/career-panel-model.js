const CAREER_PANEL_STATS = [
  { labelKey: 'career.stat.runs', read: record => record.runsCompleted },
  { labelKey: 'career.stat.jobs', read: record => record.jobsDone },
  { labelKey: 'career.stat.gold', read: record => record.medals.gold },
  { labelKey: 'career.stat.wins', read: record => record.mpWins },
  { labelKey: 'career.stat.tips', read: record => record.tips },
  { labelKey: 'career.stat.combo', read: record => record.bestCombo },
  { labelKey: 'career.stat.days', read: record => record.daysPlayed },
  { labelKey: 'career.stat.time', read: record => careerPlayTimeText(record.playSeconds) },
];

function careerPlayTimeText(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours + 'h ' + String(minutes).padStart(2, '0') + 'm';
}

function careerResetCountdown(nowMs) {
  const minutesLeft = Math.ceil((CAREER_STREAK_DAY_MS - (nowMs % CAREER_STREAK_DAY_MS)) / 60000);
  return { hours: Math.floor(minutesLeft / 60), minutes: minutesLeft % 60 };
}

function careerPanelRank(xp) {
  const info = rankInfo(xp);
  const nextXp = info.xpNext === null ? null : xpForLevel(info.level + 1);
  return { level: info.level, xp, nextXp, progress: info.progress };
}

function careerPanelStreak(streak, todayId) {
  const reach = streak.shields > 0 ? 2 : 1;
  const alive = streak.lastDay !== null && dayGap(streak.lastDay, todayId) <= reach;
  return { current: alive ? streak.current : 0, best: streak.best, shields: streak.shields };
}

function careerPanelGoals(goals, state, record, streak, todayId) {
  const payingStreak = advanceStreak(streak, todayId).streak.current;
  const rows = goals.map((goal, index) => ({
    id: goal.id,
    target: goal.target,
    progress: Math.min(goal.target, goalProgress(goal, record, state)),
    done: state.done[index],
    xp: goalXp(goal.tier, payingStreak),
  }));
  return { rows, bonusXp: goalBonusXp(payingStreak), allDone: state.done.every(Boolean) };
}

function careerPanelWardrobe(look, unlockedIds) {
  const shirts = CAREER_SHIRT_UNLOCKS.map(reward => (
    { reward, index: reward.index, unlocked: unlockedIds.has(reward.id), selected: reward.index === look.shirt }
  ));
  const titles = CAREER_TITLES.map(reward => {
    const unlocked = unlockedIds.has(reward.id);
    return { reward, name: reward.name, unlocked, selected: unlocked && reward.name === look.title };
  });
  return { shirts, titles };
}

function careerPanelModel(input) {
  const todayId = careerDayId(input.nowMs);
  return {
    todayId,
    nowMs: input.nowMs,
    rank: careerPanelRank(input.xp),
    streak: careerPanelStreak(input.streak, todayId),
    goals: careerPanelGoals(input.goals, input.goalsState, input.record, input.streak, todayId),
    stats: CAREER_PANEL_STATS.map(stat => ({ labelKey: stat.labelKey, value: stat.read(input.record) })),
    badges: { unlocked: input.badges.unlockedCount, total: input.badges.total },
    look: input.look,
    wardrobe: careerPanelWardrobe(input.look, input.unlockedIds),
  };
}
