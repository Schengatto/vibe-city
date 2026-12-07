const SURVIVAL_BOARD_ID = 'survival:all';
const SURVIVAL_BOARD_LIMIT = 50;
const SURVIVAL_MIN_RANKED_FRAMES = 600;
const SURVIVAL_LOG_VERSION = 1;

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

const SURVIVAL_PUBLIC_BOARD = {
  boardId: () => SURVIVAL_BOARD_ID,
  limit: SURVIVAL_BOARD_LIMIT,
  headers: () => ['#', t('surv.col.name'), t('surv.stat.time'), t('surv.stat.wave'), t('surv.col.kills'), t('surv.col.date')],
  cells: survivalBoardCells,
  emptyHintKey: 'surv.boardEmptyHint',
};

registerBoardTab({ id: 'survival', labelKey: 'board.survival', shortLabelKey: 'board.survivalShort', render: view => renderPublicBoard(view, SURVIVAL_PUBLIC_BOARD) });
