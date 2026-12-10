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

function formatXp(xp) {
  const value = Number(xp);
  if (!Number.isSafeInteger(value)) return value.toLocaleString('en-US');
  return String(value).replace(/\B(?=(\d{3})+$)/g, ',');
}

function rankBadgeEl(level, { compact = false } = {}) {
  const tierIndex = Math.floor(level / 3);
  const badge = document.createElement('span');
  badge.className = 'rankBadge rank-t' + tierIndex;
  badge.textContent = compact ? t('rank.abbr.' + RANK_TIERS[tierIndex]) + ' ' + ROMAN[level % 3] : rankLabel(level);
  const xp = formatXp(careerXp());
  badge.title = level >= RANK_LEVEL_MAX ? t('rank.tipMax', { xp }) : t('rank.tip', { xp, next: formatXp(xpForLevel(level + 1)) });
  return badge;
}

function renderMenuRank() {
  const badgeSlot = $('#menuRankBadge');
  if (!badgeSlot) return;
  const xp = careerXp();
  const info = rankInfo(xp);
  badgeSlot.replaceChildren(rankBadgeEl(info.level));
  $('#menuRankFill').style.width = info.progress * 100 + '%';
  $('#menuRankXp').textContent = info.xpNext === null ? t('rank.tipMax', { xp: formatXp(xp) }) : formatXp(info.xpInto) + ' / ' + formatXp(info.xpNext);
}

function renderRunXp(amount, level = currentRankLevel(), targetId = 'runResultXp') {
  const target = $('#' + targetId);
  if (!target) return;
  target.classList.toggle('hidden', amount === 0);
  target.replaceChildren(t('rank.gained', { xp: formatXp(amount) }) + ' ', rankBadgeEl(level, { compact: true }));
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
  renderMenuRank();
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
    renderRunXp(lastRunXp);
  });
}

initCareer();
