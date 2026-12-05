let lookActiveShirtIndex = 0;

function lookAchievementContext() {
  const hasAchievements = typeof achProgress !== 'undefined' && typeof ACH_CATALOGUE !== 'undefined';
  const achByCategory = {};
  if (!hasAchievements) return { achUnlocked: new Set(), achByCategory };
  for (const row of ACH_CATALOGUE) (achByCategory[row.cat] || (achByCategory[row.cat] = [])).push(row.id);
  return { achUnlocked: new Set(Object.keys(achProgress.unlocked)), achByCategory };
}

function lookUnlockedSet() {
  return evaluateUnlocks({
    level: currentRankLevel(),
    ...lookAchievementContext(),
    record: loadCareerRecord(),
    streak: loadCareerStreak(),
  });
}

function lookRefresh(look) {
  lookActiveShirtIndex = look.shirt;
  return look;
}

function currentLook() {
  return lookRefresh(sanitizeLook(store.get('careerLook', null), lookUnlockedSet()));
}

function setLook(look) {
  const chosen = sanitizeLook(look, lookUnlockedSet());
  store.set('careerLook', { v: 1, ...chosen });
  return lookRefresh(chosen);
}

function lookShirtColor(person) {
  const ownsLook = typeof player !== 'undefined' && person === player && !(typeof netActive === 'function' && netActive());
  return ownsLook && lookActiveShirtIndex > 0 ? NET_SHIRTS[lookActiveShirtIndex] : person.shirt;
}

function lookLoadSeen() {
  const saved = store.get('careerSeen', null);
  const valid = saved !== null && typeof saved === 'object' && saved.v === 1 && Array.isArray(saved.ids);
  return valid ? new Set(saved.ids.filter(id => typeof id === 'string')) : null;
}

function lookTitleLabel(titleName) {
  return typeof titleName === 'string' && titleName ? t('look.title.' + titleName) : '';
}

function lookRewardName(reward) {
  return reward.kind === 'shirt' ? t('look.shirt', { n: reward.index + 1 }) : lookTitleLabel(reward.name);
}

function lookUnlockText(reward) {
  const { type, value } = reward.unlock;
  if (type === 'rank') return t('look.unlock.rank', { rank: rankLabel(value) });
  if (type === 'achCategory') return t('look.unlock.achCategory', { category: t('ach.cat.' + value) });
  return t('look.unlock.' + type, { n: value });
}

function lookAnnounce(fresh, firstRun) {
  const rewards = CAREER_REWARDS.filter(reward => fresh.includes(reward.id) && reward.id !== 'shirt:0');
  if (!rewards.length) return;
  if (firstRun) {
    careerToastQueue.push(t('look.summary', { n: rewards.length }));
    return;
  }
  for (const reward of rewards) careerToastQueue.push(t('look.unlocked', { item: lookRewardName(reward) }));
}

function checkUnlocks({ firstRun = false } = {}) {
  const unlocked = lookUnlockedSet();
  const seen = lookLoadSeen();
  const fresh = newlyUnlocked(unlocked, seen || new Set());
  if (seen !== null && !fresh.length) return fresh;
  store.set('careerSeen', { v: 1, ids: [...unlocked] });
  lookAnnounce(fresh, firstRun || seen === null);
  return fresh;
}

function lookOnChange() {
  checkUnlocks();
}

careerRecordListeners.push(lookOnChange);
careerGoalListeners.push(lookOnChange);
if (typeof gameEvents !== 'undefined') gameEvents.on('ach:unlock', lookOnChange);

checkUnlocks({ firstRun: lookLoadSeen() === null });
currentLook();
