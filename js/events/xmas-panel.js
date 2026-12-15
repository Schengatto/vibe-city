const XMAS_BOARD_INTENT_KEY = 'xmasBoardIntent';

function syncXmasCard() {
  const card = $('#xmasBtn'); if (!card) return;
  card.classList.toggle('hidden', !spExtraModesOn() || !isXmasOpen(Date.now()));
}

function xmasBestLine() {
  const best = readXmasBest();
  return best === null ? t('xmas.noBest') : t('xmas.best', { score: formatRunScore(best) });
}

function renderXmasPanel() {
  const line = $('#xmasBest'); if (!line) return;
  line.textContent = xmasBestLine();
}

function launchXmasRun() {
  if (!isXmasOpen(Date.now())) return;
  launchRun(xmasRunConfig());
}

function openXmasBoard() {
  showPanel('boardPanel');
  renderBoardPanel('xmas');
}

function leaveRunToXmasBoard() {
  store.set(XMAS_BOARD_INTENT_KEY, true);
  arenaRoomBackToMenu();
}

function resumeXmasBoardIntent() {
  if (!store.get(XMAS_BOARD_INTENT_KEY, false)) return;
  store.set(XMAS_BOARD_INTENT_KEY, false);
  if (xmasBoardYear(Date.now()) === null || ROOM_FROM_URL) return;
  openXmasBoard();
}
