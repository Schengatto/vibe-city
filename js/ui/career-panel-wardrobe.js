let careerPanelSwatches = [];

function careerPanelSwatchLabel(entry) {
  const item = lookRewardName(entry.reward);
  if (entry.unlocked) return item;
  return t('career.shirtLocked', { item, condition: lookUnlockText(entry.reward) });
}

function careerPanelSwatchState(node, entry, selectedShirt) {
  const selected = entry.index === selectedShirt;
  node.className = 'cp-swatch' + (entry.unlocked ? '' : ' locked') + (selected ? ' selected' : '');
  node.setAttribute('aria-pressed', String(selected));
}

function careerPanelSyncSwatches(look) {
  for (const { node, entry } of careerPanelSwatches) careerPanelSwatchState(node, entry, look.shirt);
}

function careerPanelPickShirt(entry) {
  if (!entry.unlocked) return;
  const look = setLook({ shirt: entry.index, title: currentLook().title });
  careerPanelSyncSwatches(look);
}

function careerPanelSwatchNode(entry, selectedShirt) {
  const node = careerPanelNode('button');
  const label = careerPanelSwatchLabel(entry);
  node.type = 'button';
  node.style.background = NET_SHIRTS[entry.index];
  node.title = label;
  node.setAttribute('aria-label', label);
  if (!entry.unlocked) node.setAttribute('aria-disabled', 'true');
  careerPanelSwatchState(node, entry, selectedShirt);
  node.onclick = () => careerPanelPickShirt(entry);
  careerPanelSwatches.push({ node, entry });
  return node;
}

function careerPanelTitleOption(value, text, selected) {
  const option = careerPanelNode('option', '', text);
  option.value = value;
  option.selected = selected;
  return option;
}

function careerPanelPickTitle(select) {
  const look = setLook({ shirt: currentLook().shirt, title: select.value || null });
  select.value = look.title || '';
}

function careerPanelTitleRow(wardrobe, look) {
  const select = careerPanelNode('select', 'cp-title-select');
  select.id = 'careerTitleSelect';
  select.setAttribute('aria-label', t('career.titleLabel'));
  select.append(careerPanelTitleOption('', t('career.noTitle'), look.title === null));
  for (const entry of wardrobe.titles) select.append(careerPanelTitleOption(entry.name, lookRewardName(entry.reward), entry.selected));
  select.value = look.title || '';
  select.onchange = () => careerPanelPickTitle(select);
  const row = careerPanelNode('div', 'cp-row');
  row.append(careerPanelNode('span', 'cp-row-label', t('career.titleLabel')), select);
  return row;
}

function careerPanelShirtRow(wardrobe, look) {
  careerPanelSwatches = [];
  const grid = careerPanelNode('div', 'cp-swatches');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', t('career.shirts'));
  grid.append(...wardrobe.shirts.map(entry => careerPanelSwatchNode(entry, look.shirt)));
  const row = careerPanelNode('div', 'cp-row cp-row-shirts');
  row.append(careerPanelNode('span', 'cp-row-label', t('career.shirts')), grid);
  return row;
}

function careerPanelWardrobeNodes(wardrobe, look) {
  return [careerPanelShirtRow(wardrobe, look), careerPanelTitleRow(wardrobe, look)];
}
