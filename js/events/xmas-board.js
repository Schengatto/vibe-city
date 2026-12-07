let xmasBoardRequestId = 0;

function xmasBoardGifts(meta) {
  return meta && Number.isInteger(meta.gifts) ? String(meta.gifts) : '';
}

function xmasBoardCells(entry, isMe) {
  return [
    ['r', boardRankLabel(entry.rank)],
    ['n', createBoardNameCell(entry.name, null, isMe)],
    ['v', formatRunScore(entry.value)],
    ['', xmasBoardGifts(entry.meta)],
    ['', Number.isFinite(entry.at) ? formatBoardDate(entry.at) : ''],
  ];
}

function xmasBoardTable(answer) {
  const headers = ['#', t('surv.col.name'), t('surv.stat.points'), t('board.xmasGifts'), t('surv.col.date')];
  const { table, body } = createBoardTable(headers);
  const isMe = entry => !!answer.me && entry.rank === answer.me.rank;
  for (const entry of answer.entries) appendBoardRow(body, xmasBoardCells(entry, isMe(entry)), isMe(entry) ? 'me' : '');
  if (answer.me && !answer.entries.some(isMe)) {
    appendBoardRow(body, xmasBoardCells({ rank: answer.me.rank, name: playerName, value: answer.me.value }, true), 'me');
  }
  return table;
}

function xmasBoardContent(answer, retry) {
  if (!answer) return createBoardState({ icon: 'wifi-slash', titleKey: 'board.offlineTitle', hintKey: 'board.offlineHint', onRetry: retry });
  if (!answer.entries.length) return createBoardState({ icon: 'trophy', titleKey: 'board.emptyTitle', hintKey: 'xmas.boardEmptyHint' });
  return xmasBoardTable(answer);
}

async function loadXmasPublicBoard(area) {
  const requestId = ++xmasBoardRequestId;
  area.textContent = '';
  area.appendChild(createBoardSkeleton());
  const boardYear = xmasBoardYear(Date.now());
  const url = boardYear === null ? null : runClient.boardsUrl(xmasBoardId(boardYear), XMAS_RULES.boardLimit, playerName || '');
  const answer = url ? await fetchPublicShiftBoard(url) : null;
  if (requestId !== xmasBoardRequestId || !area.isConnected) return;
  area.textContent = '';
  area.appendChild(xmasBoardContent(answer, () => loadXmasPublicBoard(area)));
}

function renderXmasPublicBoard(view) {
  const area = createBoardNode('div', 'boardArea');
  view.appendChild(area);
  loadXmasPublicBoard(area);
}

if (xmasBoardYear(Date.now()) !== null) {
  registerBoardTab({ id: 'xmas', labelKey: 'board.xmas', shortLabelKey: 'board.xmasShort', render: view => renderXmasPublicBoard(view) });
}
