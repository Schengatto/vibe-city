const boardTabs = [];
let activeBoardTabId = null;
const BOARD_TOP_ROWS = 10;
const BOARD_MEDAL_BY_RANK = { 1: 'gold', 2: 'silver', 3: 'bronze' };

function registerBoardTab(tab) {
  const index = boardTabs.findIndex(registered => registered.id === tab.id);
  if (index >= 0) boardTabs[index] = tab; else boardTabs.push(tab);
}

function renderBoardPanel(tabId) {
  const tabBar = $('#boardTabs'), content = $('#boardContent');
  if (!tabBar || !content || !boardTabs.length) return;
  const activeTab = boardTabs.find(tab => tab.id === (tabId || activeBoardTabId)) || boardTabs[0];
  activeBoardTabId = activeTab.id;
  tabBar.textContent = '';
  for (const tab of boardTabs) {
    const button = document.createElement('button');
    button.className = tab === activeTab ? 'boardTab active' : 'boardTab';
    button.setAttribute('aria-pressed', String(tab === activeTab));
    button.setAttribute('data-short', t(tab.shortLabelKey || tab.labelKey));
    button.textContent = t(tab.labelKey);
    button.onclick = () => renderBoardPanel(tab.id);
    tabBar.appendChild(button);
  }
  content.textContent = '';
  const view = document.createElement('div');
  view.className = 'boardView';
  content.appendChild(view);
  activeTab.render(view);
}

function createBoardNode(tagName, className, text) {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function createBoardTable(headerLabels) {
  const table = document.createElement('table');
  table.className = 'boardTable';
  const head = document.createElement('thead'), headRow = document.createElement('tr');
  for (const label of headerLabels) headRow.appendChild(createBoardNode('th', '', label));
  head.appendChild(headRow);
  const body = document.createElement('tbody');
  table.append(head, body);
  return { table, body };
}

function appendBoardRow(body, cells, className) {
  const row = document.createElement('tr');
  if (className) row.className = className;
  for (const [cellClass, content] of cells) {
    const cell = createBoardNode('td', cellClass);
    if (content !== null && typeof content === 'object') cell.append(...[].concat(content));
    else cell.textContent = content;
    row.appendChild(cell);
  }
  body.appendChild(row);
  return row;
}

function boardRankLabel(rank) {
  const medal = BOARD_MEDAL_BY_RANK[rank];
  if (!medal) return String(rank);
  const label = createBoardNode('span', 'rank-medal');
  label.setAttribute('role', 'img');
  label.setAttribute('aria-label', t('shift.medal.' + medal));
  label.appendChild(makeIcon('medal-fill', 'medal ' + medal));
  return label;
}

function positionSummary(rows, me) {
  if (!me) return null;
  const aheadRow = me.rank > 1 ? rows.find(row => row.rank === me.rank - 1) : null;
  const ahead = aheadRow ? { name: aheadRow.name, rank: aheadRow.rank, gap: aheadRow.value - me.value } : null;
  return { rank: me.rank, value: me.value, ahead };
}

function boardGapText(summary, formatGap) {
  if (summary.rank === 1) return t('board.leading');
  if (!summary.ahead) return '';
  return t('board.gapAhead', { gap: formatGap(summary.ahead.gap), name: summary.ahead.name, rank: summary.ahead.rank });
}

function createYouCard({ rank, label, value, unit, gap }) {
  const card = createBoardNode('div', 'you-card');
  const position = createBoardNode('span', 'pos');
  position.append(createBoardNode('small', '', '#'), createBoardNode('span', '', String(rank)));
  const text = createBoardNode('div', 'you-text');
  const amount = createBoardNode('span', 'val', value);
  if (unit) amount.appendChild(createBoardNode('small', '', unit));
  text.append(createBoardNode('span', 'lbl', label), amount);
  if (gap) {
    const gapLine = createBoardNode('span', 'gap');
    gapLine.append(makeIcon(rank === 1 ? 'trophy' : 'arrow-up'), createBoardNode('span', '', gap));
    text.appendChild(gapLine);
  }
  card.append(position, text);
  return card;
}

function createBoardState({ icon, titleKey, hintKey, hintParams, onRetry, className }) {
  const state = createBoardNode('div', className ? 'board-state ' + className : 'board-state');
  state.append(makeIcon(icon, 'state-ico'), createBoardNode('b', '', t(titleKey)));
  if (hintKey) state.appendChild(createBoardNode('p', '', t(hintKey, hintParams)));
  if (onRetry) {
    const retry = createBoardNode('button', 'btn-quiet');
    retry.setAttribute('type', 'button');
    retry.append(makeIcon('arrow-counter-clockwise'), createBoardNode('span', '', t('board.retry')));
    retry.onclick = onRetry;
    state.appendChild(retry);
  }
  return state;
}

function createBoardSkeleton() {
  const skeleton = createBoardNode('div', 'board-skeleton');
  skeleton.setAttribute('role', 'status');
  skeleton.setAttribute('aria-label', t('board.loading'));
  skeleton.appendChild(createBoardNode('div', 'skel skel-card'));
  for (let line = 0; line < 5; line++) skeleton.appendChild(createBoardNode('div', 'skel skel-row'));
  return skeleton;
}

function createBoardNameCell(name, meta, isMe) {
  const nodes = [createBoardNode('span', 'nm-text', name)];
  if (meta) nodes.push(createBoardNode('small', 'meta', meta));
  if (isMe) nodes.push(createBoardNode('span', 'tag-you', t('board.you')));
  return nodes;
}

function createBoardRows(rows, me, { caption, unit, formatValue, limit = BOARD_TOP_ROWS }) {
  const { table, body } = createBoardTable(['#', caption, unit]);
  const shown = rows.filter(row => row.rank <= limit);
  const isMe = row => !!me && row.rank === me.rank;
  for (const row of shown) {
    appendBoardRow(body, [['r', boardRankLabel(row.rank)], ['n', createBoardNameCell(row.name, row.meta, isMe(row))], ['v', formatValue(row.value)]], isMe(row) ? 'me' : '');
  }
  if (me && !shown.some(isMe)) {
    const gapRow = appendBoardRow(body, [['', '…']], 'sep');
    gapRow.children[0].setAttribute('colspan', '3');
    appendBoardRow(body, [['r', String(me.rank)], ['n', createBoardNameCell(me.name, me.meta, true)], ['v', formatValue(me.value)]], 'me');
  }
  return table;
}

registerBoardTab({ id: 'global', labelKey: 'board.global', shortLabelKey: 'board.globalShort', render: view => renderLeaderboard(view) });
registerBoardTab({ id: 'singleplayer', labelKey: 'board.singleplayer', shortLabelKey: 'board.singleplayerShort', render: view => renderScores(view) });
registerBoardTab({ id: 'missions', labelKey: 'board.missions', shortLabelKey: 'board.missionsShort', render: view => renderShiftBestsBoard(view) });

if (typeof module !== 'undefined') module.exports = { boardTabs, registerBoardTab, renderBoardPanel, createBoardNode, createBoardTable, appendBoardRow, boardRankLabel, positionSummary, boardGapText, createYouCard, createBoardState, createBoardSkeleton, createBoardRows };
