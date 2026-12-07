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

function xmasBoardIdForNow() {
  const boardYear = xmasBoardYear(Date.now());
  return boardYear === null ? null : xmasBoardId(boardYear);
}

const XMAS_PUBLIC_BOARD = {
  boardId: xmasBoardIdForNow,
  limit: XMAS_RULES.boardLimit,
  headers: () => ['#', t('surv.col.name'), t('surv.stat.points'), t('board.xmasGifts'), t('surv.col.date')],
  cells: xmasBoardCells,
  emptyHintKey: 'xmas.boardEmptyHint',
};

if (xmasBoardYear(Date.now()) !== null) {
  registerBoardTab({ id: 'xmas', labelKey: 'board.xmas', shortLabelKey: 'board.xmasShort', render: view => renderPublicBoard(view, XMAS_PUBLIC_BOARD) });
}
