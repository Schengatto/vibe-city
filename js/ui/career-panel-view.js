function careerPanelNode(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function careerPanelSection(titleKey, children, headExtra) {
  const head = careerPanelNode('div', 'cp-cat');
  head.append(careerPanelNode('h3', 'cp-cat-title', t(titleKey)));
  if (headExtra) head.append(headExtra);
  const section = careerPanelNode('section', 'cp-section');
  section.append(head, ...children);
  return section;
}

function careerPanelBar(progress) {
  const bar = careerPanelNode('div', 'cp-bar');
  const fill = careerPanelNode('span', 'cp-bar-fill');
  fill.style.width = Math.round(progress * 100) + '%';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  bar.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
  bar.append(fill);
  return bar;
}

function careerPanelHeader(rank) {
  const xpText = formatXp(rank.xp) + ' XP' + (rank.nextXp === null ? '' : ' · ' + t('career.next', { xp: formatXp(rank.nextXp) }));
  const line = careerPanelNode('div', 'cp-head-line');
  line.append(rankBadgeEl(rank.level), careerPanelNode('span', 'cp-xp', xpText));
  const head = careerPanelNode('div', 'cp-head');
  head.append(line, careerPanelBar(rank.progress));
  return head;
}

function careerPanelStreakLine(streak) {
  const text = t('career.streak', { n: streak.current, best: streak.best }) + ' · ' + t('career.shield', { n: streak.shields });
  return careerPanelNode('div', 'cp-streak', text);
}

function careerPanelResetText(nowMs) {
  const { hours, minutes } = careerResetCountdown(nowMs);
  return t('career.resets', { h: hours, m: String(minutes).padStart(2, '0') });
}

function careerPanelGoalRow(row) {
  const item = careerPanelNode('li', 'cp-goal' + (row.done ? ' done' : ''));
  const mark = careerPanelNode('span', 'cp-goal-mark', row.done ? '✓' : '');
  mark.setAttribute('aria-hidden', 'true');
  item.append(
    mark,
    careerPanelNode('span', 'cp-goal-name', t('goal.' + row.id)),
    careerPanelNode('span', 'cp-goal-count', row.progress + '/' + row.target),
    careerPanelNode('span', 'cp-goal-xp', t('career.xp', { xp: row.xp })),
  );
  return item;
}

function careerPanelGoalsSection(goals, nowMs) {
  const list = careerPanelNode('ul', 'cp-goals');
  list.append(...goals.rows.map(careerPanelGoalRow));
  const bonus = careerPanelNode('div', 'cp-bonus' + (goals.allDone ? ' done' : ''), t('career.bonus', { xp: goals.bonusXp }));
  const reset = careerPanelNode('span', 'cp-reset', careerPanelResetText(nowMs));
  return { section: careerPanelSection('career.goals', [list, bonus], reset), reset };
}

function careerPanelRecordSection(stats) {
  const grid = careerPanelNode('div', 'cp-stats');
  for (const stat of stats) {
    const cell = careerPanelNode('div', 'cp-stat');
    cell.append(careerPanelNode('span', 'cp-stat-value', String(stat.value)), careerPanelNode('span', 'cp-stat-label', t(stat.labelKey)));
    grid.append(cell);
  }
  return careerPanelSection('career.record', [grid]);
}

function careerPanelBadgesSection(badges, onViewAll) {
  const viewAll = careerPanelNode('button', 'cp-link', t('career.viewAll'));
  viewAll.id = 'careerViewAll';
  viewAll.type = 'button';
  viewAll.onclick = onViewAll;
  const row = careerPanelNode('div', 'cp-row');
  row.append(careerPanelNode('span', 'cp-badges-count', t('career.badgesCount', { n: badges.unlocked, total: badges.total })), viewAll);
  return careerPanelSection('career.badges', [row]);
}

function careerPanelWardrobeSection(wardrobe, look) {
  return careerPanelSection('career.wardrobe', careerPanelWardrobeNodes(wardrobe, look));
}
