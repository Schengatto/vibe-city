const RUN_NEIGHBOUR_RADIUS = 1;
const RESULT_TITLE_ICONS = { time: 'timer', quit: 'flag-checkered' };

function setResultText(selector, text) {
  const element = $(selector);
  element.textContent = text;
  element.classList.toggle('hidden', !text);
}

function renderResultTitle(iconName, text) {
  const title = $('#runResultTitle');
  const label = document.createElement('span');
  label.textContent = text;
  title.textContent = '';
  title.append(makeIcon(iconName), label);
}

function renderResultBadge(iconName, iconClass, text, missing) {
  const badge = $('#runResultMedal');
  const label = document.createElement('span');
  label.className = missing ? 'none' : '';
  label.textContent = text;
  badge.textContent = '';
  badge.append(makeIcon(iconName, iconClass), label);
}

function renderMedalBadge(medal) {
  if (RUN_MEDAL_GLYPHS[medal]) return renderResultBadge('medal-fill', 'medal ' + medal, t('shift.medal.' + medal), false);
  renderResultBadge('medal', 'medal missing', t('result.noMedal'), true);
}

function renderResultTrack(track) {
  const slot = $('#runResultTrack');
  slot.textContent = '';
  if (track) slot.appendChild(track);
  slot.classList.toggle('hidden', !track);
}

function renderRunStats(container, stats) {
  container.textContent = '';
  for (const stat of stats) {
    const row = document.createElement('div'); row.className = 'runStat';
    const label = document.createElement('span'); label.textContent = t(stat.key);
    const value = document.createElement('b'); value.textContent = stat.value;
    row.append(label, value);
    container.appendChild(row);
  }
}

function renderRunMutators(mutatorIds) {
  const chips = $('#runResultMutatorChips');
  chips.textContent = '';
  for (const id of mutatorIds) {
    const chip = document.createElement('span');
    chip.className = 'mut-chip';
    chip.textContent = t('mut.' + id);
    chips.appendChild(chip);
  }
  $('#runResultMutators').classList.toggle('hidden', mutatorIds.length === 0);
}

function runResultNote(result) {
  if (!result.complete) return t('result.quitNote');
  if (runConfig.challengeId) return '';
  return hasRunMutators() ? t('result.mutatorsNote') : '';
}

function showRunResult(result) {
  const panel = $('#runResultPanel'); if (!panel) return;
  const hud = $('#shiftHud'); if (hud) hud.classList.add('hidden');
  const mode = runModeOf(result.mode);
  const jobName = result.job ? t('shift.job.' + result.job) : '';
  renderResultTitle(mode.resultIcon ? mode.resultIcon(result) : RESULT_TITLE_ICONS.quit, t(result.titleKey || (result.complete ? 'result.timeUp' : 'result.gameOver'), { job: jobName }));
  $('#runResultScore').textContent = formatRunValue(result.mode, result.score);
  setResultText('#runResultUnit', mode.formatScore ? '' : t('result.points'));
  renderMedalBadge(result.medal);
  renderResultTrack(mode.resultTrack ? mode.resultTrack(result) : null);
  setResultText('#runResultBest', runBestLine(result));
  setResultText('#runResultTarget', runTargetLine(result.target, result.mode));
  renderRunStats($('#runResultStats'), result.stats);
  renderRunMutators(runConfig.mutators || []);
  setResultText('#runResultNote', runResultNote(result));
  $('#runRetry').onclick = () => launchRun(mode.retryConfig ? mode.retryConfig(runConfig) : runConfig);
  const shareAction = typeof runShareHandler === 'function' ? runShareHandler(result) : null;
  $('#runShare').classList.toggle('hidden', !shareAction);
  $('#runShare').onclick = shareAction;
  const boardAction = mode.boardAction || null;
  $('#runBoard').classList.toggle('hidden', !boardAction);
  $('#runBoard').onclick = boardAction;
  $('#runMenu').onclick = arenaRoomBackToMenu;
  renderWhatNext();
  panel.classList.remove('hidden');
}

const freePlayNeighbours = (scoreRows, rank) => scoreRows.filter(row => Math.abs(row.rank - rank) <= RUN_NEIGHBOUR_RADIUS);

function renderFreePlayNeighbours(rank) {
  const slot = $('#runResultRows');
  slot.textContent = '';
  slot.classList.toggle('hidden', rank === 0);
  if (rank === 0) return;
  const { table, body } = createBoardTable([]);
  for (const row of freePlayNeighbours(localScoreRows(store.get('scores', [])), rank)) {
    const isThisRun = row.rank === rank;
    appendBoardRow(body, [['r', boardRankLabel(row.rank)], ['n', isThisRun ? t('result.thisRun') : row.name], ['v', '$' + formatRunScore(row.value)]], isThisRun ? 'me' : '');
  }
  slot.appendChild(table);
}

function replayFreePlay() {
  if (IS_ISLAND && !ACTIVE_ARENA_ID) { startFreePlay(); return; }
  const intent = { code: ROOM_CODE, mins: gameMinutes, violence: violenceOn, dayNight: dayNightOn, name: playerName, mutators: activeMutatorIds.slice() };
  if (IS_ISLAND) intent.seedNonce = islandMakeSeedNonce();
  store.set('spIntent', intent);
  arenaRoomReload(ROOM_CODE, ACTIVE_ARENA_ID);
}

function showFreePlayResult(reason, rank) {
  const panel = $('#runResultPanel'); if (!panel) return;
  renderResultTitle(RESULT_TITLE_ICONS[reason] || RESULT_TITLE_ICONS.quit, t(reason === 'time' ? 'result.timeUp' : 'result.gameOver'));
  $('#runResultScore').textContent = '$' + formatRunScore(cash);
  const points = formatRunScore(player.score | 0);
  setResultText('#runResultUnit', gameMinutes > 0 ? t('result.freeUnitTimed', { points, n: gameMinutes }) : t('result.freeUnit', { points }));
  renderResultBadge('trophy', '', rank > 0 ? t('result.rank', { rank }) : t('result.unranked'), rank === 0);
  setResultText('#runResultSub', rank > 0 ? t('result.rankLine', { name: playerName, rank }) : t('result.noRankLine'));
  renderFreePlayNeighbours(rank);
  renderRunMutators(activeMutatorIds);
  $('#runRetry').onclick = replayFreePlay;
  $('#runMenu').onclick = arenaRoomBackToMenu;
  renderWhatNext();
  panel.classList.remove('hidden');
}
