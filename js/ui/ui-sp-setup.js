const MUTATOR_ICON_NAMES = { night: 'moon-stars', traffic2x: 'traffic-signal', copsAggro: 'siren', glassCars: 'car-profile', tightClock: 'timer', crowds: 'users-three' };
const FREE_PLAY_INPUT_IDS = ['spViolence', 'spDuration', 'spDayNight', 'spSize'];
function islandFreePlayEnabled() {
  try { return localStorage.getItem('vibeCity.islandPreview') === '1'; } catch { return false; }
}
function islandMakeSeedNonce() { return Math.random().toString(36).slice(2, 10); }
function readSpMutatorPick() {
  const ticked = [...document.querySelectorAll('#spMutators input:checked')].map(input => input.value);
  return sanitizeMutatorIds(ticked);
}
function renderFreePlaySummary() {
  const summary = $('#spSummary'); if (!summary) return;
  summary.textContent = matchSummaryParts({
    violence: $('#spViolence').value === 'on',
    minutes: +$('#spDuration').value,
    size: islandFreePlayEnabled() ? ISLAND_CODE.charAt(0) : $('#spSize').value,
    dayNight: $('#spDayNight').value !== 'off',
    mutatorCount: readSpMutatorPick().length
  }).join(' · ');
}
function renderSpViolenceHint() {
  const hint = $('#spViolenceHint'); if (!hint) return;
  hint.textContent = t($('#spViolence').value === 'on' ? 'sp.violenceHint.on' : 'sp.violenceHint.off');
}
function refreshFreePlaySetup() {
  renderSpViolenceHint();
  renderFreePlaySummary();
}
function updateSpMutatorCount() {
  const counter = $('#spMutatorCount'); if (!counter) return;
  const count = readSpMutatorPick().length;
  counter.textContent = t(count === 0 ? 'mut.countNone' : count === 1 ? 'mut.countOne' : 'mut.count', { n: count });
  counter.classList.toggle('on', count > 0);
  renderFreePlaySummary();
}
function fillSpMutatorPick(ids) {
  const wanted = new Set(sanitizeMutatorIds(ids));
  for (const input of document.querySelectorAll('#spMutators input')) input.checked = wanted.has(input.value);
  updateSpMutatorCount();
}
function buildSpMutatorChips() {
  const box = $('#spMutators'); if (!box) return;
  box.textContent = '';
  for (const id of MUTATOR_IDS) {
    const card = document.createElement('label');
    card.className = 'mut-card';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = id;
    input.onchange = updateSpMutatorCount;
    const text = document.createElement('span');
    text.className = 'mut-text';
    const name = document.createElement('b');
    name.textContent = t('mut.' + id);
    const description = document.createElement('small');
    description.textContent = t('mut.' + id + 'Desc');
    text.append(name, description);
    card.append(input, makeIcon(MUTATOR_ICON_NAMES[id], 'mut-icon'), text, makeIcon('check', 'mut-check'));
    box.appendChild(card);
  }
}
function openSpPanel(mutatorIds) {
  const d = $('#spDuration'); if (d) d.value = String(gameMinutes);
  const v = $('#spViolence'); if (v) v.value = violenceOn ? 'on' : 'off';
  for (const inputId of FREE_PLAY_INPUT_IDS) syncSegmentedControl(inputId);
  const sizeField = $('#spSizeField'); if (sizeField) sizeField.hidden = islandFreePlayEnabled();
  renderSpViolenceHint();
  buildSpMutatorChips();
  fillSpMutatorPick(mutatorIds);
  showPanel('spPanel');
}
for (const inputId of FREE_PLAY_INPUT_IDS) { const input = $('#' + inputId); if (input) input.addEventListener('change', refreshFreePlaySetup); }
onClick('playBtn', openSpHub);
onClick('challengeBtn', openChallengePanel);
onClick('challengeBack', openSpHub);
onClick('challengeReload', () => location.reload());
onClick('challengeLinkAccept', acceptChallengeLink);
onClick('challengeLinkNotNow', dismissChallengeLink);
onClick('challengeLinkBack', dismissChallengeLink);
onClick('spHubBack', showMenu);
onClick('spFreeBtn', () => openSpPanel(store.get('mutatorsPick', [])));
onClick('spBack', openSpHub);
onClick('shiftBtn', () => { renderShiftPanel(); showPanel('shiftPanel'); });
onClick('shiftBack', openSpHub);
onClick('raceBtn', () => { renderRacePanel(); showPanel('racePanel'); });
onClick('raceStart', launchSelectedRace);
onClick('raceBack', openSpHub);
onClick('survBtn', () => { renderSurvivalPanel(); showPanel('survPanel'); });
onClick('survStart', launchSurvivalRun);
onClick('survBoard', openSurvivalBoard);
onClick('survBack', openSpHub);
onClick('xmasBtn', () => { renderXmasPanel(); showPanel('xmasPanel'); });
onClick('xmasStart', launchXmasRun);
onClick('xmasBoard', openXmasBoard);
onClick('xmasBack', openSpHub);
onClick('spGo', () => {
  const mins = $('#spDuration') ? +$('#spDuration').value : 0;
  const viol = $('#spViolence') ? $('#spViolence').value === 'on' : true;
  const dayNight = $('#spDayNight') ? $('#spDayNight').value !== 'off' : true;
  const mutators = readSpMutatorPick();
  store.set('mutatorsPick', mutators);
  const intent = { mins, violence: viol, dayNight, name: playerName, mutators };
  if (islandFreePlayEnabled()) Object.assign(intent, { code: ISLAND_CODE, seedNonce: islandMakeSeedNonce() });
  else intent.code = makeSizedRoomCode($('#spSize') ? $('#spSize').value : 'P');
  const code = intent.code;
  store.set('spIntent', intent);
  location.hash = 'room=' + code;
  location.reload();
});

function onClick(id, fn) { const el = $('#' + id); if (el) el.onclick = fn; }
