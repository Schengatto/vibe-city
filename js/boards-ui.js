const PUBLIC_SHIFT_BOARD_LIMIT = 20;
const PUBLIC_SHIFT_DETAIL_ROWS = 5;
const PUBLIC_SHIFT_RANK_LIMIT = 1;
const PUBLIC_SHIFT_DAY_MS = 86400000;
const PUBLIC_SHIFT_WEEK_MS = 7 * PUBLIC_SHIFT_DAY_MS;
const PUBLIC_SHIFT_ALL_TIME = 'all';
const publicShiftBoardSelection = { job: SHIFT_JOBS[0], period: PUBLIC_SHIFT_ALL_TIME };
let publicShiftBoardRequestId = 0;
let shiftWorldRanks = {};
let shiftRankLabels = {};

function publicShiftWeekId(ms) {
  const date = new Date(ms);
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const weekdayFromMonday = (date.getUTCDay() + 6) % 7;
  const thursday = midnight + (3 - weekdayFromMonday) * PUBLIC_SHIFT_DAY_MS;
  const year = new Date(thursday).getUTCFullYear();
  const week = 1 + Math.floor((thursday - Date.UTC(year, 0, 1)) / PUBLIC_SHIFT_WEEK_MS);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

async function fetchPublicShiftBoard(url) {
  try {
    const answer = await (await fetch(url)).json();
    return answer && answer.ok === true && Array.isArray(answer.entries) ? answer : null;
  } catch (error) {
    return null;
  }
}

function publicShiftRows(answer) {
  return answer.entries.map(entry => ({ rank: entry.rank, name: entry.name, value: entry.value }));
}

function createPublicShiftYouCard(answer, job, period) {
  const jobName = t('shift.job.' + job);
  if (!answer.me) return createBoardState({ icon: 'user-circle-dashed', titleKey: 'board.notRankedTitle', hintKey: 'board.shiftNotRankedHint', hintParams: { job: jobName }, className: 'not-ranked' });
  const formatPoints = value => formatRunScore(value) + ' ' + t('board.unitPoints');
  return createYouCard({
    rank: answer.me.rank,
    label: t(period === PUBLIC_SHIFT_ALL_TIME ? 'board.youShiftAll' : 'board.youShiftWeek', { job: jobName }),
    value: formatRunScore(answer.me.value),
    unit: t('board.unitPoints'),
    gap: boardGapText(positionSummary(publicShiftRows(answer), answer.me), formatPoints),
  });
}

async function loadPublicShiftBoard(area, { rowLimit = PUBLIC_SHIFT_BOARD_LIMIT, youSlot = null } = {}) {
  const requestId = ++publicShiftBoardRequestId;
  const { job, period } = publicShiftBoardSelection;
  area.textContent = '';
  if (youSlot) youSlot.textContent = '';
  area.appendChild(createBoardSkeleton());
  const periodId = period === PUBLIC_SHIFT_ALL_TIME ? PUBLIC_SHIFT_ALL_TIME : publicShiftWeekId(Date.now());
  const url = runClient.boardsUrl(`shift:${job}:${periodId}`, PUBLIC_SHIFT_BOARD_LIMIT, playerName || '');
  const answer = url ? await fetchPublicShiftBoard(url) : null;
  if (requestId !== publicShiftBoardRequestId || !area.isConnected) return;
  area.textContent = '';
  if (!answer) {
    area.appendChild(createBoardState({ icon: 'wifi-slash', titleKey: 'board.offlineTitle', hintKey: 'board.shiftOfflineHint', onRetry: () => loadPublicShiftBoard(area, { rowLimit, youSlot }) }));
    return;
  }
  if (!answer.entries.length) {
    area.appendChild(createBoardState({ icon: 'trophy', titleKey: 'board.emptyTitle', hintKey: 'board.shiftEmptyHint' }));
    return;
  }
  const me = answer.me ? { rank: answer.me.rank, name: playerName, value: answer.me.value } : null;
  (youSlot || area).appendChild(createPublicShiftYouCard(answer, job, period));
  area.appendChild(createBoardRows(publicShiftRows(answer), me, { caption: t('board.capShift'), unit: t('scores.score'), formatValue: formatRunScore, limit: rowLimit }));
}

function createPublicShiftChoiceBar(choices, onPick) {
  const bar = createBoardNode('div', 'seg boardChips');
  const syncChoices = () => {
    for (const choice of choices) {
      const isActive = publicShiftBoardSelection[choice.key] === choice.value;
      choice.button.className = isActive ? 'boardTab active' : 'boardTab';
      choice.button.setAttribute('aria-pressed', String(isActive));
    }
  };
  for (const choice of choices) {
    choice.button = createBoardNode('button', '', choice.label);
    choice.button.setAttribute('type', 'button');
    choice.button.onclick = () => {
      publicShiftBoardSelection[choice.key] = choice.value;
      syncChoices();
      onPick();
    };
    bar.appendChild(choice.button);
  }
  syncChoices();
  return bar;
}

function publicShiftPeriodChoices() {
  return [
    { key: 'period', value: PUBLIC_SHIFT_ALL_TIME, label: t('board.allTime') },
    { key: 'period', value: 'week', label: t('board.thisWeek', { week: publicShiftWeekId(Date.now()).split('-')[1] }) },
  ];
}

function renderShiftPublicBoard(view) {
  const area = createBoardNode('div', 'boardArea');
  const reload = () => loadPublicShiftBoard(area);
  const jobChoices = SHIFT_JOBS.map(job => ({ key: 'job', value: job, label: t('shift.job.' + job) }));
  view.append(createPublicShiftChoiceBar(jobChoices, reload), createPublicShiftChoiceBar(publicShiftPeriodChoices(), reload), area);
  reload();
}

function shiftWorldRankText(job) {
  const rank = shiftWorldRanks[job];
  if (rank === undefined) return '';
  return rank === null ? t('board.unranked') : t('board.rankAllShort', { rank });
}

async function loadShiftWorldRank(job) {
  const url = playerName ? runClient.boardsUrl(`shift:${job}:${PUBLIC_SHIFT_ALL_TIME}`, PUBLIC_SHIFT_RANK_LIMIT, playerName) : null;
  const answer = url ? await fetchPublicShiftBoard(url) : null;
  if (!answer) return;
  shiftWorldRanks[job] = answer.me ? answer.me.rank : null;
  const label = shiftRankLabels[job];
  if (label && label.isConnected) label.textContent = shiftWorldRankText(job);
}

function shiftJobCardSub(job, best) {
  if (!best) return t('board.noShiftYet');
  if (!best.current) return t('board.oldRules');
  const next = nextShiftMedal(job, best.score);
  return next ? t('shift.goal.' + next.medal, { score: formatRunScore(next.threshold) }) : t('shift.goal.all');
}

function createShiftJobDetail(youSlot) {
  const detail = createBoardNode('div', 'job-open');
  const area = createBoardNode('div', 'boardArea');
  const reload = () => loadPublicShiftBoard(area, { rowLimit: PUBLIC_SHIFT_DETAIL_ROWS, youSlot });
  detail.append(createPublicShiftChoiceBar(publicShiftPeriodChoices(), reload), area);
  reload();
  return detail;
}

function createShiftJobCard(job, isOpen, onSelect, youSlot) {
  const best = shiftBestEntry(job);
  const isOld = !!best && !best.current;
  const card = createBoardNode('article', 'job-card' + (isOpen ? ' open' : '') + (best ? '' : ' none'));
  const top = createBoardNode('button', 'job-top');
  top.setAttribute('type', 'button');
  top.setAttribute('aria-expanded', String(isOpen));
  const name = createBoardNode('span', 'nm', t('shift.job.' + job));
  name.appendChild(createBoardNode('small', isOld ? 'old-note' : '', shiftJobCardSub(job, best)));
  const record = createBoardNode('span', 'rec');
  record.appendChild(createBoardNode('b', isOld ? 'old' : '', best ? formatRunScore(best.score) : t('shift.noBest')));
  shiftRankLabels[job] = record.appendChild(createBoardNode('small', 'world-rank', shiftWorldRankText(job)));
  top.append(makeIcon(SHIFT_JOB_ICONS[job], 'job-ico'), name, record);
  top.onclick = onSelect;
  card.append(top, createMedalTrack(job, best && best.current ? best.score : null));
  if (isOpen) card.appendChild(createShiftJobDetail(youSlot));
  return card;
}

function drawShiftJobCards(view) {
  view.textContent = '';
  shiftRankLabels = {};
  const youSlot = createBoardNode('div', 'you-slot');
  const list = createBoardNode('div', 'jobs-list');
  view.append(youSlot, list);
  for (const job of SHIFT_JOBS) {
    const select = () => { publicShiftBoardSelection.job = job; drawShiftJobCards(view); };
    list.appendChild(createShiftJobCard(job, job === publicShiftBoardSelection.job, select, youSlot));
  }
}

function renderShiftBestsBoard(view) {
  shiftWorldRanks = {};
  drawShiftJobCards(view);
  for (const job of SHIFT_JOBS) loadShiftWorldRank(job);
}

registerBoardTab({ id: 'shifts', labelKey: 'board.shifts', shortLabelKey: 'board.shiftsShort', render: view => renderShiftPublicBoard(view) });
