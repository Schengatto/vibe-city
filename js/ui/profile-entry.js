function profileEntryModel(xp) {
  const safeXp = Number.isFinite(xp) && xp >= 0 ? xp : 0;
  const info = rankInfo(safeXp);
  const atMax = info.xpNext === null;
  return { level: info.level, fill: info.progress, atMax, xpInto: info.xpInto, xpNext: info.xpNext, xpTotal: safeXp };
}

function profileEntryXpText(model) {
  if (model.atMax) return t('rank.tipMax', { xp: formatXp(model.xpTotal) });
  return t('profile.xp', { into: formatXp(model.xpInto), next: formatXp(model.xpNext) });
}

function renderProfileEntry() {
  const badgeSlot = $('#profileEntryBadge');
  if (!badgeSlot) return;
  const model = profileEntryModel(careerXp());
  badgeSlot.replaceChildren(rankBadgeEl(model.level));
  $('#profileEntryFill').style.transform = 'scaleX(' + model.fill + ')';
  $('#profileEntryXp').textContent = profileEntryXpText(model);
}

if (typeof module !== 'undefined') module.exports = { profileEntryModel, profileEntryXpText };
