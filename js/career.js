const CAREER_XP_MAX = 10000000;
let lastRunXp = 0;

function careerXp() {
  const record = store.get('careerXp', null);
  const valid = record !== null && typeof record === 'object' && !Array.isArray(record)
    && record.v === 1 && Number.isInteger(record.xp) && record.xp >= 0 && record.xp <= CAREER_XP_MAX;
  return valid ? record.xp : 0;
}

function currentRankLevel() {
  return levelForXp(careerXp());
}

function rankLabel(level) {
  return t('rank.tier.' + RANK_TIERS[Math.floor(level / 3)]) + ' ' + ROMAN[level % 3];
}

function awardXp(amount) {
  const previousXp = careerXp();
  const previousLevel = levelForXp(previousXp);
  if (!Number.isInteger(amount) || amount <= 0) return { gained: 0, level: previousLevel, leveledUp: false };
  const totalXp = Math.min(previousXp + amount, CAREER_XP_MAX);
  const gained = totalXp - previousXp;
  store.set('careerXp', { v: 1, xp: totalXp });
  lastRunXp += gained;
  const level = levelForXp(totalXp);
  const leveledUp = level > previousLevel;
  if (leveledUp) {
    toast(t('rank.up', { rank: rankLabel(level) }));
    sfx.coin();
  }
  if (typeof renderMenuRank === 'function') renderMenuRank();
  return { gained, level, leveledUp };
}

function awardMatchXp(match) {
  return awardXp(xpForMatch(match));
}

function initCareer() {
  gameEvents.on('run:start', () => { lastRunXp = 0; });
  gameEvents.on('job:complete', payload => awardXp(xpForEvent('job:complete', payload)));
  gameEvents.on('ach:unlock', payload => awardXp(xpForEvent('ach:unlock', payload)));
  gameEvents.on('run:end', payload => {
    awardXp(xpForEvent('run:end', payload));
    if (typeof renderRunXp === 'function') renderRunXp(lastRunXp);
  });
}

initCareer();
