const PANELS = ['namePanel','menuPanel', 'profileHubPanel', 'spHubPanel', 'shiftPanel', 'racePanel', 'survPanel', 'xmasPanel', 'settingsPanel', 'boardPanel', 'achPanel', 'careerPanel',
                'howtoPanel', 'mpPanel', 'publicPanel', 'hostPanel', 'queuePanel', 'invitePanel', 'joinPanel', 'challengePanel', 'challengeLinkPanel', 'arenaEditorPanel'];
const PUBLIC_GAMES_POLL_MS = 5000;
const PUBLIC_GAMES_TICK_MS = 1000;
const PUBLIC_ROOM_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;
let publicGamesFetchTimer = null;
let publicGamesTickTimer = null;
let publicGamesEpoch = 0;
let publicGamesFetching = false;
let publicGamesJoining = false;
let publicGamesList = [];
let publicGamesFetchedAtMs = 0;
let publicGamesFailed = false;
let publicGamesRenderedKey = null;
let publicGamesFetchDurations = [];
function showPanel(id) {
  for (const p of PANELS) { const el = $('#' + p); if (el) el.classList.toggle('hidden', p !== id); }
  if (id === 'publicPanel' || id === 'mpPanel') startPublicGamesPolling(); else stopPublicGamesPolling();
  if (id !== 'challengePanel') closeChallengePanel();
}
function showMenu() {
  const lastPlayDay = loadCareerRecord().lastDay;
  careerPlayFlush();
  const nm = $('#menuName'); if (nm) nm.textContent = playerName;
  updateHiScore();
  resetMutators();
  renderMenuRank();
  renderProfileEntry();
  renderCareerDot();
  showPanel('menuPanel');
  showWelcomeBack(lastPlayDay);
}
function openProfileHub() {
  renderMenuRank();
  renderCareerDot();
  renderTodayStrip();
  showPanel('profileHubPanel');
}
function renderSpShiftTally() {
  const tally = $('#spShiftTally'); if (!tally) return;
  const counts = shiftMedalTally();
  for (const medalSpan of tally.children) medalSpan.querySelector('.count').textContent = String(counts[medalSpan.dataset.medal]);
  tally.setAttribute('aria-label', t('spHub.tally', counts));
}
const SP_EXTRA_MODE_CARD_IDS = ['challengeBtn', 'shiftBtn', 'survBtn'];
function openSpHub() {
  const extraModesOff = !spExtraModesOn();
  for (const cardId of SP_EXTRA_MODE_CARD_IDS) $('#' + cardId)?.classList.toggle('hidden', extraModesOff);
  const raceButton = $('#raceBtn'); if (raceButton) raceButton.classList.toggle('hidden', netActive() || extraModesOff);
  syncFreePlayCards();
  renderSpShiftTally();
  renderChallengeButton();
  syncXmasCard();
  showPanel('spHubPanel');
}
function updateHiScore() {
  const el = $('#hiScore'); if (!el) return;
  const best = store.get('scores', [])[0];
  if (best) el.textContent = t('hi.score', { score: best.score, name: String(best.name).toUpperCase() });
}

function saveScore() {
  const scores = store.get('scores', []);
  const entry = { name: playerName, score: cash, min: gameMinutes, date: Date.now() };
  scores.push(entry);
  scores.sort((a, b) => b.score - a.score);
  const rank = scores.indexOf(entry) + 1;
  store.set('scores', scores.slice(0, 10));
  return rank <= 10 ? rank : 0;
}
const formatBoardDate = ms => new Date(ms).toLocaleDateString(dateLocale(), { day: '2-digit', month: '2-digit' });
function localScoreRows(scores) {
  return scores.map((score, index) => ({
    rank: index + 1, name: score.name, value: score.score, date: score.date,
    meta: (score.min > 0 ? t('common.min_short', { n: score.min }) : t('common.free')) + ', ' + formatBoardDate(score.date),
  }));
}
function renderScores(container) {
  const rows = localScoreRows(store.get('scores', []));
  if (!rows.length) { container.appendChild(createBoardState({ icon: 'trophy', titleKey: 'board.spEmptyTitle', hintKey: 'board.spEmptyHint' })); return; }
  const last = rows.reduce((latest, row) => (row.date > latest.date ? row : latest));
  const formatCash = value => '$' + formatRunScore(value);
  container.append(
    createYouCard({ rank: last.rank, label: t('board.youLast', { date: formatBoardDate(last.date) }), value: formatCash(last.value), gap: boardGapText(positionSummary(rows, last), formatCash) }),
    createBoardRows(rows, last, { caption: t('board.capSingle'), unit: t('scores.score'), formatValue: formatCash }),
  );
}

const LEADERBOARD_FETCH_LIMIT = 100;
function leaderboardUrl() {
  const ws = netServerUrl();
  if (!ws) return null;
  return serverHttpBase(ws) + '/leaderboard?limit=' + LEADERBOARD_FETCH_LIMIT;
}
async function renderLeaderboard(container) {
  container.textContent = '';
  const url = leaderboardUrl();
  if (!url) { container.appendChild(createBoardState({ icon: 'wifi-slash', titleKey: 'board.offlineTitle', hintKey: 'lb.noServer' })); return; }
  container.appendChild(createBoardSkeleton());
  let data;
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    data = await response.json();
  } catch (error) {
    container.textContent = '';
    container.appendChild(createBoardState({ icon: 'wifi-slash', titleKey: 'board.offlineTitle', hintKey: 'board.offlineHint', onRetry: () => renderLeaderboard(container) }));
    return;
  }
  container.textContent = '';
  const rows = (data.top || []).map(row => ({ rank: row.rank, name: row.name, value: row.ppm }));
  if (!rows.length) { container.appendChild(createBoardState({ icon: 'trophy', titleKey: 'board.emptyTitle', hintKey: 'board.emptyHint' })); return; }
  const playerKey = String(playerName || '').trim().toLowerCase();
  const mine = rows.find(row => String(row.name).trim().toLowerCase() === playerKey) || null;
  const qualifyMinutes = Math.round((data.qualifyMs || 0) / 60000);
  const formatPpm = value => value + ' ' + t('board.unitPpm');
  container.append(
    mine
      ? createYouCard({ rank: mine.rank, label: t('board.youGlobal'), value: String(mine.value), unit: t('board.unitPpm'), gap: boardGapText(positionSummary(rows, mine), formatPpm) })
      : createBoardState({ icon: 'user-circle-dashed', titleKey: 'board.notRankedTitle', hintKey: 'board.notRankedHint', hintParams: { n: qualifyMinutes }, className: 'not-ranked' }),
    createBoardRows(rows, mine, { caption: t('board.capGlobal'), unit: t('lb.ppm'), formatValue: String }),
    createBoardNode('p', 'boardNote', t('lb.note') + ' ' + t('lb.qualify', { n: qualifyMinutes })),
  );
}
