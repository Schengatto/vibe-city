function careerPanelSeenDefault() {
  return { v: 1, day: null, done: 0, rewards: [] };
}

function careerPanelSeenValid(saved) {
  if (saved === null || typeof saved !== 'object' || Array.isArray(saved) || saved.v !== 1) return false;
  const dayValid = saved.day === null || (typeof saved.day === 'string' && CAREER_DAY_PATTERN.test(saved.day));
  const rewardsValid = Array.isArray(saved.rewards) && saved.rewards.every(id => typeof id === 'string');
  return dayValid && rewardsValid && careerIsCounter(saved.done);
}

function careerPanelSeenLoad() {
  const saved = store.get('careerPanelSeen', null);
  return careerPanelSeenValid(saved) ? saved : careerPanelSeenDefault();
}

function careerPanelProgress() {
  const day = careerDayId(Date.now());
  const goalsState = loadCareerGoalsState();
  const done = goalsState !== null && goalsState.day === day ? goalsState.done.filter(Boolean).length : 0;
  const rewards = [...lookUnlockedSet()].filter(id => id !== 'shirt:0');
  return { day, done, rewards };
}

function careerDotVisible(seen, progress) {
  const seenDone = seen.day === progress.day ? seen.done : 0;
  const hasNewReward = progress.rewards.some(id => !seen.rewards.includes(id));
  return progress.done > seenDone || hasNewReward;
}

function careerPanelMarkSeen() {
  store.set('careerPanelSeen', { v: 1, ...careerPanelProgress() });
}

function renderCareerDot() {
  const visible = careerDotVisible(careerPanelSeenLoad(), careerPanelProgress());
  for (const id of ['menuRank', 'profileBtn']) {
    const card = $('#' + id);
    if (card) careerDotApply(card, visible);
  }
}

function careerDotApply(card, visible) {
  card.classList.toggle('has-dot', visible);
  if (visible) card.setAttribute('aria-description', t('career.dotNew'));
  else card.removeAttribute('aria-description');
}

careerRecordListeners.push(renderCareerDot);
careerGoalListeners.push(renderCareerDot);
if (typeof gameEvents !== 'undefined') gameEvents.on('ach:unlock', renderCareerDot);
