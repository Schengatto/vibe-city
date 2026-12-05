const SURVIVAL_BOARD_ID = 'survival:all';
const SURVIVAL_BOARD_LIMIT = 50;
const SURVIVAL_MIN_RANKED_FRAMES = 600;
const SURVIVAL_LOG_VERSION = 1;
let survivalBoardRequestId = 0;

function buildSurvivalRunLog(run) {
  const frames = survivalElapsedFrames(run);
  const kills = { cop: run.kills.cop, soldier: run.kills.soldier };
  return { v: SURVIVAL_LOG_VERSION, frames, end: run.endKind, kills, score: survivalScore(frames, kills) };
}

function submitSurvivalRun(session) {
  const log = survivalRun ? buildSurvivalRunLog(survivalRun) : null;
  if (!log || log.frames < SURVIVAL_MIN_RANKED_FRAMES) return hideRunBoardStatus();
  return submitRankedRun(session, log, null);
}

const survivalBoardWave = meta => (meta && Number.isInteger(meta.wave) ? String(meta.wave) : '');

function survivalBoardKills(meta) {
  const kills = meta && meta.kills;
  if (!kills || !Number.isInteger(kills.cop) || !Number.isInteger(kills.soldier)) return '';
  return String(kills.cop + kills.soldier);
}

function survivalBoardCells(entry, isMe) {
  return [
    ['r', boardRankLabel(entry.rank)],
    ['n', createBoardNameCell(entry.name, null, isMe)],
    ['v', formatSurvivalTime(entry.value)],
    ['', survivalBoardWave(entry.meta)],
    ['', survivalBoardKills(entry.meta)],
    ['', Number.isFinite(entry.at) ? formatBoardDate(entry.at) : ''],
  ];
}

function survivalBoardTable(answer) {
  const headers = ['#', t('surv.col.name'), t('surv.stat.time'), t('surv.stat.wave'), t('surv.col.kills'), t('surv.col.date')];
  const { table, body } = createBoardTable(headers);
  const isMe = entry => !!answer.me && entry.rank === answer.me.rank;
  for (const entry of answer.entries) appendBoardRow(body, survivalBoardCells(entry, isMe(entry)), isMe(entry) ? 'me' : '');
  if (answer.me && !answer.entries.some(isMe)) {
    appendBoardRow(body, survivalBoardCells({ rank: answer.me.rank, name: playerName, value: answer.me.value }, true), 'me');
  }
  return table;
}

function survivalBoardContent(answer, retry) {
  if (!answer) return createBoardState({ icon: 'wifi-slash', titleKey: 'board.offlineTitle', hintKey: 'board.offlineHint', onRetry: retry });
  if (!answer.entries.length) return createBoardState({ icon: 'trophy', titleKey: 'board.emptyTitle', hintKey: 'surv.boardEmptyHint' });
  return survivalBoardTable(answer);
}

async function loadSurvivalPublicBoard(area) {
  const requestId = ++survivalBoardRequestId;
  area.textContent = '';
  area.appendChild(createBoardSkeleton());
  const url = runClient.boardsUrl(SURVIVAL_BOARD_ID, SURVIVAL_BOARD_LIMIT, playerName || '');
  const answer = url ? await fetchPublicShiftBoard(url) : null;
  if (requestId !== survivalBoardRequestId || !area.isConnected) return;
  area.textContent = '';
  area.appendChild(survivalBoardContent(answer, () => loadSurvivalPublicBoard(area)));
}

function renderSurvivalPublicBoard(view) {
  const area = createBoardNode('div', 'boardArea');
  view.appendChild(area);
  loadSurvivalPublicBoard(area);
}

registerBoardTab({ id: 'survival', labelKey: 'board.survival', shortLabelKey: 'board.survivalShort', render: view => renderSurvivalPublicBoard(view) });
