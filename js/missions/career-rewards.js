const CAREER_SHIRT_RANK_LEVELS = [null, 3, 6, 9, 12, 15, 18, 21];
const CAREER_EXTRA_SHIRT_UNLOCKS = [
  { type: 'streakBest', value: 7 },
  { type: 'streakBest', value: 30 },
  { type: 'goalsDone', value: 50 },
  { type: 'mpWins', value: 10 },
];

function careerShirtUnlock(index) {
  if (index === 0) return { type: 'always', value: 0 };
  if (index < CAREER_SHIRT_RANK_LEVELS.length) return { type: 'rank', value: CAREER_SHIRT_RANK_LEVELS[index] };
  return CAREER_EXTRA_SHIRT_UNLOCKS[index - CAREER_SHIRT_RANK_LEVELS.length];
}

const CAREER_SHIRT_UNLOCKS = Array.from({ length: CAREER_SHIRT_RANK_LEVELS.length + CAREER_EXTRA_SHIRT_UNLOCKS.length }, (_, index) => (
  { id: 'shirt:' + index, kind: 'shirt', index, unlock: careerShirtUnlock(index) }
));

const CAREER_TITLES = [
  { id: 'title:jobs', kind: 'title', name: 'jobs', unlock: { type: 'achCategory', value: 'jobs' } },
  { id: 'title:skill', kind: 'title', name: 'skill', unlock: { type: 'achCategory', value: 'skill' } },
  { id: 'title:medals', kind: 'title', name: 'medals', unlock: { type: 'achCategory', value: 'medals' } },
  { id: 'title:chaos', kind: 'title', name: 'chaos', unlock: { type: 'achCategory', value: 'chaos' } },
  { id: 'title:streak14', kind: 'title', name: 'streak14', unlock: { type: 'streakBest', value: 14 } },
  { id: 'title:goals100', kind: 'title', name: 'goals100', unlock: { type: 'goalsDone', value: 100 } },
  { id: 'title:mpWins25', kind: 'title', name: 'mpWins25', unlock: { type: 'mpWins', value: 25 } },
  { id: 'title:legend', kind: 'title', name: 'legend', unlock: { type: 'rank', value: 21 } },
];

const CAREER_REWARDS = [...CAREER_SHIRT_UNLOCKS, ...CAREER_TITLES];
const CAREER_DEFAULT_LOOK = { shirt: 0, title: null };

const careerCounterOf = (source, field) => (source && Number.isFinite(source[field]) ? source[field] : 0);

function careerCategoryDone(context, category) {
  const ids = context.achByCategory && context.achByCategory[category];
  if (!Array.isArray(ids) || !ids.length) return false;
  return ids.every(id => context.achUnlocked.has(id));
}

const CAREER_UNLOCK_CHECKS = {
  always: () => true,
  rank: (context, value) => careerCounterOf(context, 'level') >= value,
  achievement: (context, value) => context.achUnlocked.has(value),
  achCategory: careerCategoryDone,
  streakBest: (context, value) => careerCounterOf(context.streak, 'best') >= value,
  goalsDone: (context, value) => careerCounterOf(context.record, 'goalsDone') >= value,
  mpWins: (context, value) => careerCounterOf(context.record, 'mpWins') >= value,
};

function evaluateUnlocks(context) {
  const normalized = { ...context, achUnlocked: context.achUnlocked instanceof Set ? context.achUnlocked : new Set() };
  const unlocked = new Set();
  for (const reward of CAREER_REWARDS) {
    if (CAREER_UNLOCK_CHECKS[reward.unlock.type](normalized, reward.unlock.value)) unlocked.add(reward.id);
  }
  return unlocked;
}

function sanitizeLook(value, unlocked) {
  const look = { ...CAREER_DEFAULT_LOOK };
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return look;
  if (Number.isInteger(value.shirt) && unlocked.has('shirt:' + value.shirt)) look.shirt = value.shirt;
  if (typeof value.title === 'string' && unlocked.has('title:' + value.title)) look.title = value.title;
  return look;
}

function careerIsStoredLook(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) || value.v !== 1) return false;
  const shirtKnown = Number.isInteger(value.shirt) && value.shirt >= 0 && value.shirt < CAREER_SHIRT_UNLOCKS.length;
  const titleKnown = value.title === null || CAREER_TITLES.some(title => title.name === value.title);
  return shirtKnown && titleKnown;
}

function newlyUnlocked(unlocked, seen) {
  return [...unlocked].filter(id => !seen.has(id));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CAREER_SHIRT_UNLOCKS, CAREER_TITLES, CAREER_REWARDS, CAREER_DEFAULT_LOOK, evaluateUnlocks, sanitizeLook, careerIsStoredLook, newlyUnlocked };
}
