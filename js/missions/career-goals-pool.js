const CAREER_GOAL_TIERS = ['easy', 'medium', 'hard'];
const CAREER_GOAL_COMBO_METRIC = 'comboToday';

const CAREER_GOAL_POOL = [
  { id: 'jobs3', metric: 'jobsDone', target: 3, tier: 'easy' },
  { id: 'tips2', metric: 'tips', target: 2, tier: 'easy' },
  { id: 'runs1', metric: 'runsCompleted', target: 1, tier: 'easy' },
  { id: 'combo2', metric: 'comboToday', target: 2, tier: 'easy' },
  { id: 'daily1', metric: 'runs.daily', target: 1, tier: 'easy' },
  { id: 'mp1', metric: 'mpMatches', target: 1, tier: 'easy', mpOnly: true },
  { id: 'jobs8', metric: 'jobsDone', target: 8, tier: 'medium' },
  { id: 'pizza4', metric: 'jobsByKind.pizza', target: 4, tier: 'medium' },
  { id: 'tips5', metric: 'tips', target: 5, tier: 'medium' },
  { id: 'medal1', metric: 'medals.any', target: 1, tier: 'medium' },
  { id: 'survival1', metric: 'runs.survival', target: 1, tier: 'medium' },
  { id: 'race1', metric: 'runs.race', target: 1, tier: 'medium' },
  { id: 'combo3', metric: 'comboToday', target: 3, tier: 'medium' },
  { id: 'mp2', metric: 'mpMatches', target: 2, tier: 'medium', mpOnly: true },
  { id: 'jobs15', metric: 'jobsDone', target: 15, tier: 'hard' },
  { id: 'tips10', metric: 'tips', target: 10, tier: 'hard' },
  { id: 'gold1', metric: 'medals.gold', target: 1, tier: 'hard' },
  { id: 'runs3', metric: 'runsCompleted', target: 3, tier: 'hard' },
  { id: 'combo5', metric: 'comboToday', target: 5, tier: 'hard' },
  { id: 'race2', metric: 'runs.race', target: 2, tier: 'hard' },
  { id: 'survival2', metric: 'runs.survival', target: 2, tier: 'hard' },
  { id: 'pizza8', metric: 'jobsByKind.pizza', target: 8, tier: 'hard' },
];

const CAREER_GOAL_RECORD_METRICS = [...new Set(CAREER_GOAL_POOL.map(goal => goal.metric))]
  .filter(metric => metric !== CAREER_GOAL_COMBO_METRIC);

function goalRecordValue(record, metric) {
  if (metric === 'medals.any') return Object.values(record.medals).reduce((sum, count) => sum + count, 0);
  const [group, key] = metric.split('.');
  return key === undefined ? record[group] : record[group][key];
}

function drawDailyGoals(dayId) {
  const random = challengeRandom(challengeHash('goals:' + dayId));
  const picked = [];
  for (const tier of CAREER_GOAL_TIERS) {
    const candidates = CAREER_GOAL_POOL.filter(goal => goal.tier === tier && !picked.some(other => other.metric === goal.metric));
    picked.push(candidates[Math.floor(random() * candidates.length)]);
  }
  return picked.map(goal => ({ ...goal }));
}
