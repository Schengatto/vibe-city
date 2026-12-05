const RACE_BOARD_LIMIT = 10;
const RACE_BOARD_GHOST = 'world';
let raceBoardTrackIndex = 0;
let raceBoardRequestId = 0;

const raceBoardTrackLabel = index => t('race.track.' + index) + ' · ' + t('race.time.' + RACE_CATALOGUE[index].time);

function raceBoardContent(answer, retry) {
  if (!answer) return createBoardState({ icon: 'wifi-slash', titleKey: 'board.offlineTitle', hintKey: 'board.offlineHint', onRetry: retry });
  if (!answer.entries.length) return createBoardState({ icon: 'trophy', titleKey: 'board.emptyTitle', hintKey: 'race.boardEmptyHint' });
  const me = answer.me ? { rank: answer.me.rank, name: playerName, value: answer.me.value } : null;
  return createBoardRows(publicShiftRows(answer), me, { caption: t('race.col.name'), unit: t('race.col.time'), formatValue: formatRaceTime, limit: RACE_BOARD_LIMIT });
}

async function loadRacePublicBoard(area) {
  const requestId = ++raceBoardRequestId;
  const trackIndex = raceBoardTrackIndex;
  area.textContent = '';
  area.appendChild(createBoardSkeleton());
  const url = runClient.boardsUrl(raceId(RACE_CATALOGUE[trackIndex].code, trackIndex), RACE_BOARD_LIMIT, playerName || '');
  const answer = url ? await fetchPublicShiftBoard(url) : null;
  if (requestId !== raceBoardRequestId || !area.isConnected) return;
  area.textContent = '';
  area.appendChild(raceBoardContent(answer, () => loadRacePublicBoard(area)));
}

function syncRaceBoardChoices(buttons) {
  buttons.forEach((button, index) => {
    const isActive = index === raceBoardTrackIndex;
    button.className = isActive ? 'boardTab active' : 'boardTab';
    button.setAttribute('aria-pressed', String(isActive));
  });
}

function createRaceBoardTrackBar(onPick) {
  const bar = createBoardNode('div', 'seg boardChips');
  bar.setAttribute('aria-label', t('race.boardPick'));
  const buttons = RACE_CATALOGUE.map((track, index) => {
    const button = createBoardNode('button', '', raceBoardTrackLabel(index));
    button.setAttribute('type', 'button');
    button.onclick = () => {
      raceBoardTrackIndex = index;
      syncRaceBoardChoices(buttons);
      onPick();
    };
    bar.appendChild(button);
    return button;
  });
  syncRaceBoardChoices(buttons);
  return bar;
}

function createRaceGhostsButton() {
  const button = createBoardNode('button', 'btn-gold', t('race.boardRaceGhosts'));
  button.setAttribute('type', 'button');
  button.onclick = () => launchRaceTrack(raceBoardTrackIndex, RACE_BOARD_GHOST);
  return button;
}

function renderRacePublicBoard(view) {
  const area = createBoardNode('div', 'boardArea');
  view.append(createRaceBoardTrackBar(() => loadRacePublicBoard(area)), createRaceGhostsButton(), area);
  loadRacePublicBoard(area);
}

registerBoardTab({ id: 'races', labelKey: 'board.races', shortLabelKey: 'board.racesShort', render: view => renderRacePublicBoard(view) });
