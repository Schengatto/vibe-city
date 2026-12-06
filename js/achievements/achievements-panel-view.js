function achPanelNode(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function achPanelDateText(timestamp) {
  if (!Number.isFinite(timestamp)) return '';
  return new Date(timestamp).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
}

function achPanelBarNode(row) {
  const bar = achPanelNode('div', 'ach-bar');
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(row.goal));
  bar.setAttribute('aria-valuenow', String(Math.min(row.value, row.goal)));
  const fill = achPanelNode('span', 'ach-bar-fill');
  fill.style.width = Math.round(row.bar * 100) + '%';
  bar.append(fill);
  return bar;
}

function achPanelStatusNode(row) {
  const status = achPanelNode('div', 'ach-status');
  if (row.bar !== null) status.append(achPanelBarNode(row), achPanelNode('span', 'ach-count', row.value + '/' + row.goal));
  if (!row.done) return status;
  const dateText = achPanelDateText(row.date);
  if (!dateText) return status;
  const date = achPanelNode('span', 'ach-date', dateText);
  date.title = t('ach.unlocked', { date: dateText });
  status.append(date);
  return status;
}

function achPanelRowNode(row) {
  const node = achPanelNode('div', row.done ? 'ach-row done' : 'ach-row locked');
  const text = achPanelNode('div', 'ach-text');
  text.append(achPanelNode('b', 'ach-name', t('ach.' + row.id + '.name')), achPanelNode('span', 'ach-desc', t('ach.' + row.id + '.desc')));
  node.append(achPanelNode('span', 'ach-star', row.done ? '★' : '☆'), text, achPanelStatusNode(row));
  return node;
}

function achPanelSectionNode(section) {
  const node = achPanelNode('section', 'ach-section');
  node.append(achPanelNode('h3', 'ach-cat', t('ach.cat.' + section.cat)));
  for (const row of section.rows) node.append(achPanelRowNode(row));
  return node;
}

function achRenderPanel() {
  const model = achPanelModel(achProgress);
  const counter = $('#achCounter');
  const content = $('#achContent');
  if (!counter || !content) return;
  counter.textContent = t('ach.progress', { n: model.unlockedCount, total: model.total });
  content.replaceChildren(...model.sections.map(achPanelSectionNode));
}

onClick('achBtn', () => { showPanel('achPanel'); achRenderPanel(); });
onClick('achBack', openProfileHub);
