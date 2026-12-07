const publicBoardRequestIds = new Map();

function publicBoardTable(answer, spec) {
  const { table, body } = createBoardTable(spec.headers());
  const isMe = entry => !!answer.me && entry.rank === answer.me.rank;
  for (const entry of answer.entries) appendBoardRow(body, spec.cells(entry, isMe(entry)), isMe(entry) ? 'me' : '');
  if (answer.me && !answer.entries.some(isMe)) {
    appendBoardRow(body, spec.cells({ rank: answer.me.rank, name: playerName, value: answer.me.value }, true), 'me');
  }
  return table;
}

function publicBoardContent(answer, spec, retry) {
  if (!answer) return createBoardState({ icon: 'wifi-slash', titleKey: 'board.offlineTitle', hintKey: 'board.offlineHint', onRetry: retry });
  if (!answer.entries.length) return createBoardState({ icon: 'trophy', titleKey: 'board.emptyTitle', hintKey: spec.emptyHintKey });
  return publicBoardTable(answer, spec);
}

async function loadPublicBoard(area, spec) {
  const requestId = (publicBoardRequestIds.get(spec) || 0) + 1;
  publicBoardRequestIds.set(spec, requestId);
  area.textContent = '';
  area.appendChild(createBoardSkeleton());
  const boardId = spec.boardId();
  const url = boardId === null ? null : runClient.boardsUrl(boardId, spec.limit, playerName || '');
  const answer = url ? await fetchPublicShiftBoard(url) : null;
  if (requestId !== publicBoardRequestIds.get(spec) || !area.isConnected) return;
  area.textContent = '';
  area.appendChild(publicBoardContent(answer, spec, () => loadPublicBoard(area, spec)));
}

function renderPublicBoard(view, spec) {
  const area = createBoardNode('div', 'boardArea');
  view.appendChild(area);
  loadPublicBoard(area, spec);
}
