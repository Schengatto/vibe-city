let achSelectedMedalId = null;
const achRenderedMedals = new Map();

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

function achMedalStatusText(medal) {
  if (!medal.done) return medal.countText || t('ach.locked');
  const dateText = achPanelDateText(medal.date);
  return dateText ? t('ach.unlocked', { date: dateText }) : t('ach.done');
}

function achDetailRender(medal) {
  const detail = $('#achDetail');
  if (!detail) return;
  if (!medal) {
    detail.replaceChildren(achPanelNode('span', 'ach-detail-hint', t('ach.pick')));
    return;
  }
  detail.replaceChildren(
    achPanelNode('b', 'ach-detail-name', t('ach.' + medal.id + '.name')),
    achPanelNode('span', 'ach-detail-desc', t('ach.' + medal.id + '.desc')),
    achPanelNode('span', medal.done ? 'ach-detail-status done' : 'ach-detail-status', achMedalStatusText(medal)),
  );
}

function achSelectMedal(medalId) {
  achSelectedMedalId = medalId;
  for (const [id, entry] of achRenderedMedals) entry.node.setAttribute('aria-pressed', String(id === medalId));
  const selected = achRenderedMedals.get(medalId);
  achDetailRender(selected ? selected.medal : null);
}

function achMedalNode(medal) {
  const node = achPanelNode('button', 'ach-medal metal-' + medal.metal + (medal.done ? ' done' : ' locked'));
  node.type = 'button';
  node.setAttribute('aria-pressed', String(medal.id === achSelectedMedalId));
  const ring = achPanelNode('span', 'ach-ring');
  ring.style.setProperty('--p', String(medal.progress));
  const disc = achPanelNode('span', 'ach-disc');
  disc.append(makeIcon(medal.icon));
  ring.append(disc);
  node.append(ring, achPanelNode('span', 'ach-name', t('ach.' + medal.id + '.name')));
  if (medal.countText) node.append(achPanelNode('span', 'ach-count', medal.countText));
  node.addEventListener('click', () => achSelectMedal(medal.id));
  achRenderedMedals.set(medal.id, { node, medal });
  return node;
}

function achPanelSectionNode(section) {
  const node = achPanelNode('section', 'ach-section');
  const grid = achPanelNode('div', 'ach-grid');
  grid.append(...section.rows.map(row => achMedalNode(achMedalModel(row))));
  node.append(achPanelNode('h3', 'ach-cat', t('ach.cat.' + section.cat)), grid);
  return node;
}

function achRenderPanel() {
  const model = achPanelModel(achProgress);
  const counter = $('#achCounter');
  const content = $('#achContent');
  if (!counter || !content) return;
  counter.textContent = t('ach.progress', { n: model.unlockedCount, total: model.total });
  achRenderedMedals.clear();
  content.replaceChildren(...model.sections.map(achPanelSectionNode));
  const selected = achRenderedMedals.get(achSelectedMedalId);
  achDetailRender(selected ? selected.medal : null);
}

onClick('achBtn', () => { achSelectedMedalId = null; showPanel('achPanel'); achRenderPanel(); });
onClick('achBack', openProfileHub);
