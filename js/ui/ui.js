// VIBE CITY · js/ui/ui.js — DOM HUD, main loop, menus, settings, high scores, pause and start-up.

// =========================================================
//  HUD
// =========================================================
const $ = s => document.querySelector(s);
function updateStars() {
  const el = $('#stars'); if (!el) return;
  let s = '';
  for (let i = 0; i < 5; i++) s += `<span class="star ${i < wanted ? 'on' : ''}">★</span>`;
  el.innerHTML = s;
  $('#wantedLabel').classList.toggle('hidden', wanted === 0);
  document.body.classList.toggle('wanted', wanted > 0);
}
function updateHealth() {
  const b = $('#healthBar'); if (b) b.style.width = clamp(player.health, 0, 100) + '%';
  const armorBox = $('#armor'), armorBar = $('#armorBar');
  if (!armorBox || !armorBar) return;
  const armor = player.armor || 0;
  armorBox.classList.toggle('hidden', armor <= 0);
  armorBar.style.width = clamp(armor, 0, ARMOR_MAX) + '%';
}
function updateCash() { const c = $('#cash'); if (c) c.textContent = '$' + cash; }
// Action score: in multiplayer this is the server's authoritative one (net.score), in
// single-player the local player's.
function updateScore() {
  const el = $('#score'); if (!el) return;
  el.classList.toggle('hidden', isShiftRun());
  el.textContent = '🏆 ' + (netActive() ? (net.score | 0) : (player.score | 0));
}
// Clock for a timed match (hidden in untimed mode).
function updateTimer() {
  const el = $('#timer'); if (!el) return;
  el.classList.toggle('hidden', gameMinutes <= 0);
  if (gameMinutes <= 0) return;
  const s = Math.max(0, Math.ceil(timeLeft / 60));
  el.textContent = `⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  el.classList.toggle('low', s <= 60);
}
function updateWeapon() {
  updateWeaponButton();
  const el = $('#weapon'); if (!el) return;
  const w = WEAPONS[player.weaponIdx];
  el.textContent = w.melee ? `${w.icon} ${wName(w)}` : `${w.icon} ${wName(w)} · ∞`;
}
// Current gear: only visible while driving (R for reverse).
function updateGear() {
  const el = $('#gear'); if (!el) return;
  const c = player.car;
  el.classList.toggle('hidden', !c);
  if (!c) return;
  const txt = c.speed < -0.3 ? t('hud.gearR') : t('hud.gear', { g: c.gear || 1 });
  if (el.textContent !== txt) el.textContent = txt;
}
let toastT = 0;
function toast(msg) { const el = $('#toast'); if (!el) return; el.textContent = msg; el.classList.add('show'); toastT = 150; }
function updateToast() { if (toastT > 0 && --toastT === 0) $('#toast').classList.remove('show'); }
// Controls guide (desktop): compact by default; H or a click expands/collapses it.
function toggleHelp() { const el = $('#hint'); if (el) el.classList.toggle('open'); }
const hintBox = $('#hint');
if (hintBox) hintBox.onclick = toggleHelp;

// =========================================================
//  LOOP
// =========================================================
// FIXED TIMESTEP. The sim is tuned for 60 steps per second (movement, physics, countdowns
// in frames). It used to advance ONE step per rendered frame: on a 30fps device EVERYTHING
// ran at half speed (the multiplayer "slowness"). Now an accumulator scales the logic to
// REAL time — 60 updates/s at any frame rate — and we draw once per frame. The
// authoritative world (interpolated against real time) and the predicted player therefore
// stay at the correct speed even at 30/40 fps.
const LOGIC_STEP = 1000 / 60;          // duration of one logic step (ms)
const LOGIC_MAX = 5;                    // max catch-up steps per frame (brake on the "death spiral")
let _loopLast = 0, _loopAcc = 0;
function loop(nowT) {
  if (!started) return;
  requestAnimationFrame(loop);
  const t = nowT || performance.now();
  // While paused the RAF chain stays alive but no time accumulates (no jump on resume).
  if (paused) { _loopLast = t; return; }
  if (!_loopLast) _loopLast = t;
  _loopAcc += Math.min(t - _loopLast, LOGIC_STEP * LOGIC_MAX);   // clamp: do not blow up after a stall (backgrounded tab)
  _loopLast = t;
  let n = 0;
  while (_loopAcc >= LOGIC_STEP && n < LOGIC_MAX) { update(); _loopAcc -= LOGIC_STEP; n++; }
  render();                             // one draw per frame, at ANY fps
  if ((frame & 7) === 0) { updateCash(); updateScore(); }
  if ((frame & 3) === 0) { updateGear(); updateActionDock(t); }
  updateToast();
}

// =========================================================
//  MAIN MENU · SETTINGS · HIGH SCORES · PAUSE
// =========================================================
const PANELS = ['namePanel','menuPanel', 'spHubPanel', 'spPanel', 'shiftPanel', 'racePanel', 'survPanel', 'settingsPanel', 'boardPanel',
                'howtoPanel', 'mpPanel', 'publicPanel', 'hostPanel', 'queuePanel', 'invitePanel', 'joinPanel', 'challengePanel', 'arenaEditorPanel'];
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
  const nm = $('#menuName'); if (nm) nm.textContent = playerName;
  updateHiScore();                                                              // must be rewritten after a language change
  resetMutators();
  renderMenuRank();
  renderChallengeButton();
  showPanel('menuPanel');
}
function renderSpShiftTally() {
  const tally = $('#spShiftTally'); if (!tally) return;
  const counts = shiftMedalTally();
  for (const medalSpan of tally.children) medalSpan.querySelector('.count').textContent = String(counts[medalSpan.dataset.medal]);
  tally.setAttribute('aria-label', t('spHub.tally', counts));
}
function openSpHub() {
  const resumeCard = $('#loadBtn'); if (resumeCard) resumeCard.classList.toggle('hidden', !hasSave());
  const raceButton = $('#raceBtn'); if (raceButton) raceButton.classList.toggle('hidden', netActive());
  renderSpShiftTally();
  showPanel('spHubPanel');
}
// ---- Arcade-cabinet HI-SCORE on the title screen (best saved score) ----
function updateHiScore() {
  const el = $('#hiScore'); if (!el) return;
  const best = store.get('scores', [])[0];
  if (best) el.textContent = t('hi.score', { score: best.score, name: String(best.name).toUpperCase() });
}

// ---- High scores (top 10 in localStorage) ----
// Saves the match just finished and returns its rank (0 = outside the top 10).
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

// ---- Shared online leaderboard (the server's, not this device's) ----
// The high scores above are local: they live in this browser's localStorage and only know
// about single-player. This one comes from the SERVER and holds everyone who has played
// multiplayer, ranked on POINTS PER MINUTE — the score divided by the minutes actually
// played, so a 5-minute room and a 20-minute one are comparable (see server/leaderboard.js).
// It is fetched over plain HTTP: it is read from the menu, with no match and no socket open.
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

const missionLineEl = $('#missionLine');
let missionLineText = '';
function setMissionLine(text) {
  if (!missionLineEl || text === missionLineText) return;
  missionLineText = text;
  missionLineEl.textContent = text;
  missionLineEl.classList.toggle('hidden', !text);
}
let hudBandBottomCache = null;
function hudBandBottom() {
  if (hudBandBottomCache !== null) return hudBandBottomCache;
  const rightPinned = getComputedStyle($('#hudRight')).position === 'absolute';
  const zones = ['#hudLeft', '#hudCentre'].concat(rightPinned ? ['#hudRight'] : []);
  hudBandBottomCache = Math.max(0, ...zones.map(selector => $(selector).getBoundingClientRect().bottom));
  return hudBandBottomCache;
}
const invalidateHudBandBottom = () => { hudBandBottomCache = null; };
addEventListener('resize', invalidateHudBandBottom);
if (typeof ResizeObserver === 'function') {
  const hudBandObserver = new ResizeObserver(invalidateHudBandBottom);
  hudBandObserver.observe($('#hudTop'));
  hudBandObserver.observe($('#hudRight'));
}

// ---- Pause (Esc, or the ⏸ button on touch) ----
function togglePause() {
  if (!started) return;
  const openLadder = $('#ladder');
  if (openLadder && !openLadder.classList.contains('hidden')) { openLadder.classList.add('hidden'); return; }
  paused = !paused;
  const el = $('#pause'); if (el) el.classList.toggle('hidden', !paused);
  const pc = $('#pauseShare'); if (pc) pc.classList.toggle('hidden', !netActive());   // invite, in multiplayer
  const pl = $('#pauseLadder'); if (pl) pl.classList.toggle('hidden', !netActive());
  const pm = $('#pauseMissions'); if (pm) pm.classList.toggle('hidden', netActive() || !!runConfig);
  const ps = $('#pauseSave');                                                         // 💾 save: single-player only
  if (ps) { ps.classList.toggle('hidden', netActive() || !!runConfig); ps.textContent = t('pause.save'); ps.disabled = false; }
  const qb = $('#quitBtn'); if (qb) qb.textContent = t(runConfig ? (runConfig.mode === 'race' ? 'race.quit' : 'shift.quit') : 'pause.quit');
  if (paused) { engineGain(0); releaseHeldInput(false); }
}

// ---- End of match: time up, or quitting from the pause menu ----
function endGame(reason) {
  if (!started) return;
  started = false; paused = false;
  resetActionDock();
  engineGain(0);
  const p = $('#pause'); if (p) p.classList.add('hidden');
  const bm = $('#bigMsg'); if (bm) bm.classList.add('hidden');
  const lad = $('#ladder'); if (lad) lad.classList.add('hidden');
  if (runConfig) { finishRun(reason); return; }
  const rank = saveScore();
  if (!netActive()) { showFreePlayResult(reason, rank); sfx.coin(); return; }
  const gt = $('#goTitle'); if (gt) gt.textContent = t(reason === 'time' ? 'go.time' : 'go.quit');
  const sc = net.score | 0;
  const s = $('#goScore'); if (s) s.textContent = `🏆 ${sc} · $${cash}`;
  const r = $('#goRank');
  const glw = $('#goLadderWrap');
  // Multiplayer: the server calls time ('end' message); here we only show the summary
  // with the ladder.
  renderLadder();
  if (glw) glw.classList.remove('hidden');
  const rows = ladderRows(), my = rows.findIndex(x => x.me) + 1;
  const matchXp = awardMatchXp({ reason, playedFrames: matchElapsedFrames, place: my, players: rows.length, kills: net.kills });
  if (r) r.textContent = t('go.mpRank', { name: playerName, rank: my, tot: rows.length,
                                          kills: net.kills, deaths: net.deaths });
  renderRunXp(matchXp.gained, matchXp.level, 'goXp');
  renderNextRoundButton(reason);
  const go = $('#gameOver'); if (go) go.classList.remove('hidden');
  sfx.coin();
}

// ---- Starting a match (single-player, host, or a guest who just joined) ----
// resume=true → a match resumed from a save: time and score have already been applied by
// applySave() and must not be reset.
function startMatch(resume) {
  if (started) return;
  stopPublicGamesPolling();
  initAudio();
  $('#start').style.display = 'none';
  stopMenuMusic();
  started = true;
  gameEvents.enabled = !netActive();
  if (netActive()) resetMutators();
  if (!resume) {
    timeLeft = gameMinutes * 60 * 60;            // minutes → frames (~60 fps)
    if (netActive() && net.clockLeft != null) timeLeft = net.clockLeft;   // the server's authoritative clock
    matchElapsedFrames = 0;
    if (netActive() && net.clockLeft != null && gameMinutes > 0) matchElapsedFrames = gameMinutes * 60 * 60 - net.clockLeft;
    player.score = 0;                            // new match: score reset (in MP net.score is what counts)
  }
  resetSurvivalRun();
  if (runConfig) startRun();
  // Violence filter (single-player): no weapons in hand → hide the weapon readout.
  const peace = peaceMode();
  const wpn = $('#weapon'); if (wpn) wpn.style.display = peace ? 'none' : '';
  updateStars(); updateHealth(); updateCash(); updateScore(); updateWeapon(); updateTimer(); updateMutatorBadges();
  const hi = t(usingTouch ? 'game.hintTouch' : 'game.hintKb');
  const mp = netActive() ? t(usingTouch ? 'game.mpLadderTouch' : 'game.mpLadderKb') : '';
  toast(resume ? t('game.welcomeBack', { name: playerName })
               : t('game.welcome', { name: playerName, hint: hi, mp }));
  _loopLast = 0; _loopAcc = 0;                    // start clean (no catch-up from the previous match)
  loop();
}
function updateMutatorBadges() {
  const badges = $('#mutatorBadges'); if (!badges) return;
  badges.textContent = '';
  const visible = activeMutatorIds.length > 0 && !netActive();
  badges.classList.toggle('hidden', !visible);
  if (!visible) return;
  badges.title = t('hud.mutators');
  for (const id of activeMutatorIds) {
    const badge = document.createElement('span');
    badge.textContent = MUTATORS[id].icon;
    badge.title = t('mut.' + id);
    badges.appendChild(badge);
  }
}
const MUTATOR_ICON_NAMES = { night: 'moon-stars', traffic2x: 'traffic-signal', copsAggro: 'siren', glassCars: 'car-profile', tightClock: 'timer', crowds: 'users-three' };
const FREE_PLAY_INPUT_IDS = ['spViolence', 'spDuration', 'spDayNight', 'spSize'];
function readSpMutatorPick() {
  const ticked = [...document.querySelectorAll('#spMutators input:checked')].map(input => input.value);
  return sanitizeMutatorIds(ticked);
}
function renderFreePlaySummary() {
  const summary = $('#spSummary'); if (!summary) return;
  summary.textContent = matchSummaryParts({
    violence: $('#spViolence').value === 'on',
    minutes: +$('#spDuration').value,
    size: $('#spSize').value,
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
// ---- Single-player: creation panel (violence, duration, map size) ----
// As for the host, the map size lives in the code's seed → a reload onto the right city is
// needed; violence and duration travel inside the intent and are applied on the way back.
function openSpPanel(mutatorIds) {
  const d = $('#spDuration'); if (d) d.value = String(gameMinutes);
  const v = $('#spViolence'); if (v) v.value = violenceOn ? 'on' : 'off';
  for (const inputId of FREE_PLAY_INPUT_IDS) syncSegmentedControl(inputId);
  renderSpViolenceHint();
  buildSpMutatorChips();
  fillSpMutatorPick(mutatorIds);
  showPanel('spPanel');
}
for (const inputId of FREE_PLAY_INPUT_IDS) { const input = $('#' + inputId); if (input) input.addEventListener('change', refreshFreePlaySetup); }
onClick('playBtn', openSpHub);
onClick('challengeBtn', openChallengePanel);
onClick('challengeBack', showMenu);
onClick('challengeReload', () => location.reload());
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
onClick('spGo', () => {
  const mins = $('#spDuration') ? +$('#spDuration').value : 0;
  const viol = $('#spViolence') ? $('#spViolence').value === 'on' : true;
  const dayNight = $('#spDayNight') ? $('#spDayNight').value !== 'off' : true;
  const size = $('#spSize') ? $('#spSize').value : 'P';
  const code = makeSizedRoomCode(size);
  const mutators = readSpMutatorPick();
  store.set('mutatorsPick', mutators);
  store.set('spIntent', { code, mins, violence: viol, dayNight, name: playerName, mutators });
  location.hash = 'room=' + code;
  location.reload();
});

// ---- Panel navigation ----
function onClick(id, fn) { const el = $('#' + id); if (el) el.onclick = fn; }
function savedSettings() {
  return { name: playerName, lang: LANG, audio: audioOn ? 'on' : 'off', music: musicOn ? 'on' : 'off' };
}
function settingsDraft() {
  const field = id => { const input = $('#' + id); return input ? input.value : ''; };
  return { name: field('setName'), lang: field('setLang'), audio: field('setAudio'), music: field('setMusic') };
}
function refreshSettingsForm() {
  const draft = settingsDraft();
  const preview = $('#setNamePreview');
  if (preview) preview.textContent = validatePlayerName(draft.name).name;
  const audioOff = draft.audio === 'off';
  const musicField = $('#setMusicField');
  if (musicField) {
    musicField.classList.toggle('dim', audioOff);
    musicField.querySelector('.seg').setAttribute('aria-disabled', String(audioOff));
  }
  const musicHint = $('#setMusicHint');
  if (musicHint) {
    musicHint.setAttribute('data-i18n', audioOff ? 'set.musicMuted' : 'set.musicHint');
    musicHint.textContent = t(musicHint.getAttribute('data-i18n'));
  }
  const summary = $('#settingsSummary');
  if (!summary) return;
  const pendingKeys = pendingSettingsKeys(savedSettings(), draft);
  if (!pendingKeys.length) { summary.textContent = t('set.noChanges'); return; }
  const parts = [t('set.pendingLead') + ' '];
  pendingKeys.forEach((key, index) => {
    const item = document.createElement('b');
    item.textContent = t(key);
    parts.push(item);
    if (index < pendingKeys.length - 1) parts.push(', ');
  });
  summary.replaceChildren(...parts);
}
for (const id of ['setLang', 'setAudio', 'setMusic']) { const input = $('#' + id); if (input) input.addEventListener('change', refreshSettingsForm); }
{ const settingsNameInput = $('#setName'); if (settingsNameInput) settingsNameInput.addEventListener('input', refreshSettingsForm); }
bindNameField('setName', 'setNameCount', 'setNameError');
onClick('settingsBtn', () => {
  const settings = savedSettings();
  const settingsNameInput = $('#setName');
  if (settingsNameInput) settingsNameInput.value = settings.name;
  refreshNameField('setName', 'setNameCount', 'setNameError');
  setSegmentValue('setLang', settings.lang);
  setSegmentValue('setAudio', settings.audio);
  setSegmentValue('setMusic', settings.music);
  refreshSettingsForm();
  showPanel('settingsPanel');
});
onClick('settingsSave', () => {
  const draft = settingsDraft();
  const validation = validatePlayerName(draft.name);
  if (!validation.ok) { showNameError('setName', 'setNameError', validation.errorKey); $('#setName').focus(); return; }
  const name = validation.name;
  storePlayerName(name);
  if (draft.lang !== LANG) setLang(draft.lang);
  audioOn = draft.audio === 'on'; store.set('audio', audioOn);
  applyAudioSetting();
  if ((draft.music === 'on') !== musicOn) toggleMenuMusic();
  showMenu();
});
onClick('settingsBack', showMenu);
// The online leaderboard is shown FIRST and filled in when the reply arrives: the panel must
// not wait on the network to open.
onClick('boardBtn', () => { showPanel('boardPanel'); renderBoardPanel(); });
onClick('boardBack', showMenu);
function howtoTabButtons() { return [...document.querySelectorAll('#howtoTabs [role="tab"]')]; }
function selectHowtoTab(tabId) {
  for (const tab of howtoTabButtons()) {
    const selected = tab.dataset.tab === tabId;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    if (panel) panel.hidden = !selected;
  }
}
for (const tab of howtoTabButtons()) {
  tab.addEventListener('click', () => selectHowtoTab(tab.dataset.tab));
  tab.addEventListener('keydown', event => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const tabs = howtoTabButtons();
    const nextTab = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    selectHowtoTab(nextTab.dataset.tab);
    nextTab.focus();
  });
}
onClick('howtoBtn', () => { selectHowtoTab('jobs'); showPanel('howtoPanel'); });
onClick('howtoBack', showMenu);
onClick('resumeBtn', togglePause);
onClick('pauseMissions', () => { togglePause(); queueSimAction(SIM_ACTION.jobs); });
onClick('pauseLadder', () => { togglePause(); toggleLadder(); });
// 💾 Saves the running match (single-player only): feedback on the button itself.
onClick('pauseSave', () => {
  const ok = saveGame();
  const ps = $('#pauseSave');
  if (ps) { ps.textContent = t(ok ? 'pause.saved' : 'pause.saveFail'); ps.disabled = ok; }
  if (ok) toast(t('game.saved'));
});
// 💾 Resumes the saved match: regenerates the right city (reload onto #room=…) and applies
// the state.
onClick('loadBtn', () => {
  const s = store.get('save', null);
  if (!hasSave() || !s) { toast(t('game.noSave')); return; }
  if (s.code === ROOM_CODE) {                     // already the right city: apply and go
    if (applySave(s)) startMatch(true);
    return;
  }
  // A different city: store the intent and reload onto the saved seed (it is applied below
  // on the way back).
  store.set('loadIntent', true);
  location.hash = 'room=' + s.code;
  location.reload();
});
onClick('quitBtn', () => { paused = false; endGame('quit'); });
onClick('backToMenu', () => location.reload());
bindBtn('btnPause', togglePause);

// =========================================================
//  MULTIPLAYER: create/join, invite, start (the networking lives in the js/net-*.js files)
// =========================================================
onClick('mpBtn', () => {
  if (!netServerUrl()) { toast(t('mp.noServer')); return; }
  showPanel('mpPanel');
});
onClick('mpBack', showMenu);
onClick('mpPublicBtn', () => {
  if (!netServerUrl()) { toast(t('mp.noServer')); return; }
  showPanel('publicPanel');
});
function stopPublicGamesPolling() {
  publicGamesEpoch++;
  clearInterval(publicGamesFetchTimer);
  clearInterval(publicGamesTickTimer);
  publicGamesFetchTimer = null;
  publicGamesTickTimer = null;
  publicGamesFetching = false;
}
function startPublicGamesPolling() {
  stopPublicGamesPolling();
  publicGamesJoining = false;
  publicGamesList = [];
  publicGamesFetchedAtMs = 0;
  publicGamesFailed = false;
  publicGamesRenderedKey = null;
  renderPublicGames();
  fetchPublicGames();
  publicGamesFetchTimer = setInterval(fetchPublicGames, PUBLIC_GAMES_POLL_MS);
  publicGamesTickTimer = setInterval(renderPublicGames, PUBLIC_GAMES_TICK_MS);
}
function isRenderablePublicRoom(room) {
  return !!room && PUBLIC_ROOM_CODE_PATTERN.test(room.code) && Number.isFinite(room.players) &&
    Number.isFinite(room.max) && (room.leftSec === null || Number.isInteger(room.leftSec));
}
async function fetchPublicGames() {
  if (publicGamesFetching) return;
  const epoch = publicGamesEpoch;
  publicGamesFetching = true;
  try {
    const fetchStartedAt = performance.now();
    const res = await fetch(publicRoomsUrl(netServerUrl()), { cache: 'no-store', signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(PUBLIC_GAMES_POLL_MS) : undefined });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    publicGamesFetchDurations = recentFetchDurations(publicGamesFetchDurations, performance.now() - fetchStartedAt);
    const data = await res.json();
    if (epoch !== publicGamesEpoch) return;
    publicGamesList = (Array.isArray(data.rooms) ? data.rooms : []).filter(isRenderablePublicRoom);
    publicGamesFetchedAtMs = Date.now();
    publicGamesFailed = false;
  } catch (e) {
    if (epoch !== publicGamesEpoch) return;
    publicGamesFailed = true;
  } finally {
    if (epoch === publicGamesEpoch) { publicGamesFetching = false; renderPublicGames(); }
  }
}
function setPublicGameTime(cell, leftSec) {
  cell.textContent = formatTimeLeft(leftSec);
  cell.className = 'tm' + (isTimeLeftLow(leftSec) ? ' low' : '');
}
function publicGamePingMs(room) {
  return estimatedHostPingMs(ownRttEstimateMs(publicGamesFetchDurations), publicRoomHostRttMs(room));
}
function setPublicGamePing(cell, room) {
  const ms = publicGamePingMs(room);
  const badge = document.createElement('span');
  badge.className = ('ping ' + pingBandClass(ms)).trim();
  badge.append(document.createElement('i'), document.createTextNode(formatPingEstimate(ms)));
  cell.className = 'pg';
  cell.title = t('pub.pingTitle');
  cell.replaceChildren(badge);
}
function buildPublicGameRow(room) {
  const row = document.createElement('tr');
  const isFull = isPublicRoomFull(room);
  if (isFull) row.className = 'full';
  const nameCell = document.createElement('td');
  nameCell.className = 'nm';
  nameCell.textContent = room.title;
  const playersCell = document.createElement('td');
  playersCell.className = 'pl';
  playersCell.textContent = room.players + '/' + room.max;
  const sizeCell = document.createElement('td');
  sizeCell.textContent = t(publicGameSizeKey(room.code));
  const timeCell = document.createElement('td');
  setPublicGameTime(timeCell, room.leftSec);
  const pingCell = document.createElement('td');
  setPublicGamePing(pingCell, room);
  const joinCell = document.createElement('td');
  const joinButton = document.createElement('button');
  joinButton.className = 'pubjoin';
  joinButton.textContent = t(isFull ? 'pub.full' : 'pub.join');
  joinButton.disabled = isFull;
  joinButton.onclick = () => joinPublicGame(room.code);
  joinCell.appendChild(joinButton);
  row.append(nameCell, playersCell, sizeCell, timeCell, pingCell, joinCell);
  return row;
}
function fillPublicGamePick(room) {
  $('#pubPickName').textContent = room.title;
  $('#pubPickPlayers').textContent = room.players + '/' + room.max;
  $('#pubPickSize').textContent = t(publicGameSizeKey(room.code));
  setPublicGameTime($('#pubPickTime'), room.leftSec);
  setPublicGamePing($('#pubPickPing'), room);
  $('#pubPickJoin').onclick = () => joinPublicGame(room.code);
}
function renderPublicGames() {
  renderPublicArenaButton(publicGamesList, publicGamesFetchedAtMs > 0 || publicGamesFailed);
  const table = $('#pubTable'), body = $('#pubTable tbody'), msg = $('#pubMsg'), count = $('#pubCount');
  const empty = $('#pubEmpty'), loading = $('#pubLoading'), pick = $('#pubPick'), listHead = $('#pubListHead'), foot = $('#pubFoot');
  if (!table || !body || !msg || !count || !empty || !loading || !pick || !listHead || !foot) return;
  const loaded = publicGamesFetchedAtMs > 0 && !publicGamesFailed;
  const elapsedSec = Math.max(0, Math.floor((Date.now() - publicGamesFetchedAtMs) / 1000));
  const rooms = loaded ? visiblePublicRooms(publicGamesList, elapsedSec) : [];
  const pickedRoom = pickRecommendedGame(rooms, publicGamePingMs);
  const otherRooms = rooms.filter(room => room !== pickedRoom);
  msg.classList.toggle('hidden', !publicGamesFailed);
  loading.classList.toggle('hidden', loaded || publicGamesFailed);
  foot.classList.toggle('hidden', !loaded);
  $('#pubRefresh').disabled = !loaded && !publicGamesFailed;
  count.textContent = loaded ? t(rooms.length === 1 ? 'pub.countOne' : 'pub.count', { n: rooms.length }) : '';
  pick.classList.toggle('hidden', !pickedRoom);
  if (pickedRoom) fillPublicGamePick(pickedRoom);
  $('#pubListTitle').textContent = t(pickedRoom ? 'pub.others' : 'pub.all');
  listHead.classList.toggle('hidden', otherRooms.length === 0);
  table.classList.toggle('hidden', otherRooms.length === 0);
  empty.classList.toggle('hidden', !loaded || rooms.length > 0);
  const renderedKey = otherRooms.map(room => room.code + ':' + room.players + '/' + room.max).join('|');
  if (renderedKey !== publicGamesRenderedKey) {
    body.replaceChildren(...otherRooms.map(buildPublicGameRow));
    publicGamesRenderedKey = renderedKey;
  } else {
    otherRooms.forEach((room, index) => {
      setPublicGameTime(body.rows[index].cells[3], room.leftSec);
      setPublicGamePing(body.rows[index].cells[4], room);
    });
  }
}
function joinPublicGame(code) {
  if (publicGamesJoining || !PUBLIC_ROOM_CODE_PATTERN.test(code)) return;
  publicGamesJoining = true;
  if (code !== ROOM_CODE) {
    reloadIntoPublicRoom(code);
    return;
  }
  stopPublicGamesPolling();
  showJoinPanel();
  const joinCodeInput = $('#joinCode'); if (joinCodeInput) joinCodeInput.value = code;
  if (!playerName) {
    publicGamesJoining = false;
    const joinNameInput = $('#joinName'); if (joinNameInput) joinNameInput.focus();
    return;
  }
  showJoinStatus(t('join.connecting'), false, 'joinCode');
  netJoin(code, '', err => {
    publicGamesJoining = false;
    if (err) { reportJoinError(err); return; }
    startMatch();
  });
}
onClick('mpArenaBtn', joinPublicArena);
onClick('goNextRound', playNextArenaRound);
onClick('pubRefresh', fetchPublicGames);
onClick('pubRetry', fetchPublicGames);
onClick('pubHaveCode', showJoinPanel);
onClick('pubCreate', () => { const hostButton = $('#mpHostBtn'); if (hostButton) hostButton.onclick(); });
onClick('publicBack', () => showPanel('mpPanel'));
const HOST_INPUT_IDS = ['hostVisibility', 'hostMax', 'hostPolice', 'hostDuration', 'hostDayNight', 'hostSize'];
let hostPassRevealed = false;
function syncHostPassField() {
  const visibility = $('#hostVisibility');
  const passInput = $('#hostPass');
  const passField = $('#hostPassField');
  const passToggle = $('#hostPassToggle');
  const isPublic = !!visibility && visibility.value === 'public';
  const fieldShown = !isPublic && (hostPassRevealed || (!!passInput && passInput.value !== ''));
  if (passField) passField.classList.toggle('hidden', !fieldShown);
  if (passToggle) passToggle.classList.toggle('hidden', isPublic || fieldShown);
}
function revealHostPass() {
  hostPassRevealed = true;
  syncHostPassField();
  const passInput = $('#hostPass');
  if (passInput) passInput.focus();
}
function renderHostHints() {
  const visibilityHint = $('#hostVisibilityHint');
  if (visibilityHint) visibilityHint.textContent = t($('#hostVisibility').value === 'private' ? 'host.visHintPrivate' : 'host.visHintPublic');
  const policeHint = $('#hostPoliceHint');
  if (policeHint) policeHint.textContent = t($('#hostPolice').value === 'off' ? 'host.policeHintOff' : 'host.policeHintOn');
}
function renderHostSummary() {
  const summary = $('#hostSummary'); if (!summary) return;
  summary.textContent = matchSummaryParts({
    visibility: $('#hostVisibility').value,
    maxPlayers: +$('#hostMax').value,
    police: $('#hostPolice').value !== 'off',
    minutes: +$('#hostDuration').value,
    size: $('#hostSize').value,
    dayNight: $('#hostDayNight').value !== 'off'
  }).join(' · ');
}
function refreshHostSetup() {
  renderHostHints();
  renderHostSummary();
  syncHostPassField();
}
for (const inputId of HOST_INPUT_IDS) { const input = $('#' + inputId); if (input) input.addEventListener('change', refreshHostSetup); }
onClick('hostPassToggle', revealHostPass);
onClick('mpHostBtn', () => {
  const s = $('#hostStatus'); if (s) s.textContent = '';
  const titleInput = $('#hostTitle');
  if (titleInput && !titleInput.value.trim() && playerName) titleInput.value = t('host.titleDefault', { name: playerName });
  for (const inputId of HOST_INPUT_IDS) syncSegmentedControl(inputId);
  renderHostHints();
  renderHostSummary();
  syncHostPassField();
  showPanel('hostPanel');
});
onClick('hostBack', () => showPanel('mpPanel'));
onClick('joinBack', () => showPanel('mpPanel'));

// Network error messages, translated (an unknown key → a generic message).
const NET_ERRS = ['offline', 'noserver', 'pass', 'full', 'notfound', 'exists', 'badcode', 'timeout', 'qfull'];
function netErrText(err) {
  return NET_ERRS.includes(err) ? t('net.err.' + err) : t('net.err.other', { err });
}

// ---- Host: creates the room and shows the invite panel ----
// A room code whose 1st letter encodes the map size (P/M/G, see city.js).
function makeSizedRoomCode(sizeChar) {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';        // no ambiguous glyphs (0/O, 1/I/L)
  let tail = '';
  for (let i = 0; i < 5; i++) tail += A[Math.floor(Math.random() * A.length)];
  return (/[PMG]/.test(sizeChar) ? sizeChar : 'P') + tail;
}
onClick('hostGo', () => {
  const st = $('#hostStatus');
  const isPublic = !!$('#hostVisibility') && $('#hostVisibility').value === 'public';
  const pass = !isPublic && $('#hostPass') ? $('#hostPass').value : '';
  const typedTitle = $('#hostTitle') ? $('#hostTitle').value.trim() : '';
  const title = typedTitle || t('host.titleDefault', { name: playerName });
  const maxP = $('#hostMax') ? +$('#hostMax').value : 4;
  const mins = $('#hostDuration') ? +$('#hostDuration').value : 10;
  const size = $('#hostSize') ? $('#hostSize').value : 'P';
  const police = $('#hostPolice') ? $('#hostPolice').value !== 'off' : true;
  const dayNight = $('#hostDayNight') ? $('#hostDayNight').value !== 'off' : true;
  const code = makeSizedRoomCode(size);
  // The city of the chosen size is generated at LOAD time from the seed = code: as when
  // joining with a code, we reload onto the right room; on the way back, once the hostIntent
  // is recognised, we actually create the room and show the invite.
  store.set('hostIntent', { code, pass, maxP, mins, police, dayNight, title, isPublic, name: playerName });
  if (st) st.textContent = t('host.creating');
  location.hash = 'room=' + code;
  location.reload();
});
// ---- Waiting room: the server is at its room cap and we are queued ----
// The place in line and the estimate come from the server (netOnQueued in net-room.js); here we
// draw them and tick the countdown down between refreshes.
function fmtWait(ms) {
  if (ms < 15_000) return t('queue.etaNow');
  const s = Math.round(ms / 1000);
  if (s < 90) return t('queue.etaSec', { n: Math.ceil(s / 10) * 10 });
  return t('queue.etaMin', { n: Math.ceil(s / 60) });
}
function updateQueuePanel() {
  const q = net.queue; if (!q) return;
  const pos = $('#queuePos'); if (pos) pos.textContent = t('queue.posFmt', { n: q.pos });
  const sub = $('#queueSub'); if (sub) sub.textContent = t('queue.sub', { rooms: q.rooms, max: q.max });
  const why = $('#queueWhy'); if (why) why.textContent = t(q.max === 1 ? 'queue.whyOne' : 'queue.why', { rooms: q.rooms, max: q.max });
  const eta = $('#queueEta'); if (eta) eta.textContent = fmtWait(netQueueEta());
}
function showQueuePanel() {
  updateQueuePanel();
  showPanel('queuePanel');
}
function leaveQueue() {
  netCancelQueue();
  showPanel('hostPanel');
}
onClick('queueCancel', leaveQueue);
onClick('queueBack', leaveQueue);
onClick('queueJoin', () => { netCancelQueue(); showJoinPanel(); });

function buildInviteSeat(state, guestName) {
  const seat = document.createElement('div');
  seat.className = 'seat ' + state;
  const avatar = document.createElement('span');
  avatar.className = 'av';
  if (state === 'you') avatar.append(makeIcon('crown-simple'));
  if (state === 'taken') avatar.append(makeIcon('user'));
  const label = document.createElement('span');
  if (state === 'you') {
    const role = document.createElement('small');
    role.dataset.i18n = 'invite.youHost';
    role.textContent = t('invite.youHost');
    const name = document.createElement('span');
    if (playerName) name.textContent = playerName;
    else { name.dataset.i18n = 'board.you'; name.textContent = t('board.you'); }
    label.append(name, role);
  } else if (state === 'taken') {
    label.textContent = guestName;
  } else {
    label.dataset.i18n = 'invite.seatFree';
    label.textContent = t('invite.seatFree');
  }
  seat.append(avatar, label);
  return seat;
}
function renderInviteSeats() {
  const seatList = $('#inviteSeats'); if (!seatList) return;
  const guestNames = [...net.players.values()].map(player => player.name);
  const seats = seatStates(net.players.size + 1, net.maxPlayers);
  seatList.replaceChildren(...seats.map((state, seatIndex) => buildInviteSeat(state, guestNames[seatIndex - 1])));
}
function fillHostedRoomPanels(intent) {
  const codeTiles = $('#inviteCode');
  if (codeTiles) {
    codeTiles.replaceChildren(...[...ROOM_CODE].map(letter => {
      const tile = document.createElement('span');
      tile.textContent = letter;
      return tile;
    }));
    codeTiles.setAttribute('aria-label', ROOM_CODE);
  }
  const link = $('#inviteLink'); if (link) link.value = inviteLink();
  const nativeShare = document.body.classList.contains('touch') && typeof navigator.share === 'function';
  $('#inviteShare').classList.toggle('hidden', !nativeShare);
  $('#inviteCopy').classList.toggle('hidden', nativeShare);
  const summary = matchSummaryParts({ visibility: intent.isPublic === true ? 'public' : 'private', maxPlayers: +intent.maxP, minutes: +intent.mins }).join(' · ');
  for (const summaryId of ['#inviteSummary', '#queueSummary']) { const summaryEl = $(summaryId); if (summaryEl) summaryEl.textContent = summary; }
}
function cancelHostedGame() {
  netShutdown();
  showMenu();
}

onClick('inviteShare', () => shareInvite($('#inviteShare span')));
onClick('inviteCopy', () => copyInvite($('#inviteCopy span')));
onClick('invitePlay', () => startMatch(false));   // NB: without the lambda the click event would arrive as `resume` (truthy) and skip the clock init → timer stuck at 0:00
onClick('inviteBack', cancelHostedGame);
onClick('inviteCancel', cancelHostedGame);
onClick('pauseShare', () => shareInvite($('#pauseShare')));

// ---- Join: panel with name + code + password ----
// Prefilled with: the saved name, the code from the link (#room=…) and the password of any
// attempt interrupted by the reload (joinIntent, see below).
function showJoinPanel() {
  const intent = store.get('joinIntent', null);
  const n = $('#joinName'); if (n) n.value = playerName;
  const c = $('#joinCode'); if (c) c.value = ROOM_FROM_URL || (intent && intent.code) || '';
  const p = $('#joinPass'); if (p) p.value = intent && intent.code === ROOM_CODE ? intent.pass || '' : '';
  setJoinPasswordShown(!!(p && p.value));
  showJoinStatus('', false, 'joinCode');
  updateJoinSummary();
  showPanel('joinPanel');
}
function setJoinPasswordShown(shown) {
  const passField = $('#joinPassField'); if (passField) passField.classList.toggle('hidden', !shown);
  const passToggle = $('#joinPassToggle'); if (passToggle) passToggle.classList.toggle('hidden', shown);
}
function revealJoinPassword() {
  setJoinPasswordShown(true);
  const passInput = $('#joinPass'); if (passInput) passInput.focus();
}
function showJoinStatus(text, isError, fieldId) {
  const joinStatus = $('#joinStatus'); if (!joinStatus) return;
  const fieldInput = $('#' + fieldId);
  if (fieldInput) fieldInput.parentNode.appendChild(joinStatus);
  joinStatus.textContent = text;
  joinStatus.classList.toggle('err', isError);
  const codeInput = $('#joinCode'); if (codeInput) codeInput.classList.toggle('bad', isError && fieldId === 'joinCode');
}
function reportJoinError(err) {
  const passInput = $('#joinPass');
  const messageKey = joinErrorKey(err, !!(passInput && passInput.value));
  if (err === 'pass') revealJoinPassword();
  showJoinStatus(messageKey ? t(messageKey) : netErrText(err), true, err === 'pass' ? 'joinPass' : 'joinCode');
}
function updateJoinSummary() {
  const summary = $('#joinSummary'); if (!summary) return;
  const code = ($('#joinCode') ? $('#joinCode').value : '').trim().toUpperCase();
  summary.textContent = '';
  if (!code) return;
  const codeText = document.createElement('b');
  codeText.textContent = code;
  summary.append(t('join.room') + ' ', codeText);
}
onClick('joinPassToggle', revealJoinPassword);
{
  const joinCodeInput = $('#joinCode');
  if (joinCodeInput) joinCodeInput.addEventListener('input', updateJoinSummary);
}
onClick('joinGo', () => {
  const name = $('#joinName') ? $('#joinName').value.trim() : playerName;
  const code = ($('#joinCode') ? $('#joinCode').value : '').trim().toUpperCase();
  const pass = $('#joinPass') ? $('#joinPass').value : '';
  if (!name) { const n = $('#joinName'); if (n) { n.focus(); n.placeholder = t('name.required'); } return; }
  if (!/^[A-Z0-9]{4,12}$/.test(code)) { showJoinStatus(t('join.badCode'), true, 'joinCode'); return; }
  playerName = name; store.set('name', playerName);
  if (code !== ROOM_CODE) {
    // The city has already been generated from a different seed: store the intent and reload
    // the page onto the right code (the panel comes back prefilled).
    store.set('joinIntent', { code, pass });
    location.hash = 'room=' + code;
    location.reload();
    return;
  }
  store.set('joinIntent', null);
  showJoinStatus(t('join.connecting'), false, 'joinCode');
  netJoin(code, pass, err => {
    if (err) { reportJoinError(err); return; }
    startMatch();
  });
});
function joinFromHub() {
  const rawCode = $('#mpJoinCode').value;
  const code = parseInviteCode(rawCode);
  showJoinPanel();
  if (code === null) {
    $('#joinCode').value = rawCode;
    $('#joinStatus').textContent = t('join.badCode');
    return;
  }
  $('#joinCode').value = code;
  $('#joinGo').onclick();
}
onClick('mpJoinGo', joinFromHub);
{
  const hubCodeInput = $('#mpJoinCode');
  if (hubCodeInput) {
    hubCodeInput.addEventListener('keydown', e => { if (e.key === 'Enter') joinFromHub(); });
    hubCodeInput.addEventListener('paste', e => {
      e.preventDefault();
      const pasted = e.clipboardData.getData('text');
      hubCodeInput.value = parseInviteCode(pasted) || pasted;
    });
  }
}
// Enter in the "join" panel's fields = the Join button.
for (const id of ['joinCode', 'joinPass', 'joinName']) {
  const el = $('#' + id);
  if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $('#joinGo'); if (b) b.onclick(); } });
}

// ---- First run: ask for the player's name ----
function storePlayerName(name) { playerName = name; store.set('name', playerName); }
function confirmName() {
  const input = $('#nameInput');
  const validation = validatePlayerName(input ? input.value : '');
  if (!validation.ok) { showNameError('nameInput', 'nameError', validation.errorKey); if (input) input.focus(); return; }
  storePlayerName(validation.name);
  showMenu();
}
onClick('nameOk', confirmName);
const nameInput = $('#nameInput');
if (nameInput) nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') confirmName(); });
bindNameField('nameInput', 'nameCount', 'nameError');
bindSegmentedControls();

function syncNameLangMenu() {
  const browserLang = _browserLang();
  for (const item of document.querySelectorAll('#nameLangMenu button[data-lang]')) {
    item.setAttribute('aria-checked', item.dataset.lang === LANG ? 'true' : 'false');
    item.querySelector('small').hidden = item.dataset.lang !== browserLang;
  }
}
function toggleNameLangMenu(open) {
  const menu = $('#nameLangMenu'), button = $('#nameLangBtn');
  if (!menu || !button) return;
  menu.hidden = !open;
  button.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (!open) return;
  syncNameLangMenu();
  menu.querySelector('[aria-checked="true"]').focus();
}
function chooseLang(lang) {
  setLang(lang);
  toggleNameLangMenu(false);
  $('#nameLangBtn').focus();
}
onClick('nameLangBtn', () => toggleNameLangMenu($('#nameLangMenu').hidden));
for (const item of document.querySelectorAll('#nameLangMenu button[data-lang]')) item.addEventListener('click', () => chooseLang(item.dataset.lang));
{
  const nameLangMenu = $('#nameLangMenu');
  if (nameLangMenu) nameLangMenu.addEventListener('keydown', e => {
    if (e.key === 'Escape') { toggleNameLangMenu(false); $('#nameLangBtn').focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...nameLangMenu.querySelectorAll('button[data-lang]')];
    const step = e.key === 'ArrowDown' ? 1 : items.length - 1;
    items[(items.indexOf(document.activeElement) + step) % items.length].focus();
  });
  document.addEventListener('click', e => {
    if (nameLangMenu && !nameLangMenu.hidden && !e.target.closest('.lang-wrap')) toggleNameLangMenu(false);
  });
}

function openRenameSheet() {
  const input = $('#renameInput');
  input.value = playerName;
  refreshNameField('renameInput', 'renameCount', 'renameError');
  $('#renameSheet').classList.remove('hidden');
  input.focus();
  input.select();
}
function closeRenameSheet() {
  $('#renameSheet').classList.add('hidden');
  $('#renameBtn').focus();
}
function saveRename() {
  const input = $('#renameInput');
  const validation = validatePlayerName(input.value);
  if (!validation.ok) { showNameError('renameInput', 'renameError', validation.errorKey); input.focus(); return; }
  storePlayerName(validation.name);
  $('#menuName').textContent = playerName;
  closeRenameSheet();
}
onClick('renameBtn', openRenameSheet);
onClick('renameCancel', closeRenameSheet);
onClick('renameSave', saveRename);
bindNameField('renameInput', 'renameCount', 'renameError');
{
  const renameSheet = $('#renameSheet'), renameInput = $('#renameInput');
  if (renameInput) renameInput.addEventListener('keydown', e => { if (e.key === 'Enter') saveRename(); });
  const keepFocusInRenameSheet = e => {
    const first = renameInput, last = $('#renameSave');
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  if (renameSheet) renameSheet.addEventListener('keydown', e => { if (e.key === 'Escape') closeRenameSheet(); else if (e.key === 'Tab') keepFocusInRenameSheet(e); });
  if (renameSheet) renameSheet.addEventListener('click', e => { if (e.target === renameSheet) closeRenameSheet(); });
}

// At start-up we decide WHICH screen to show based on what brought us here (a "Resume
// match" reload, a room creation, an invite link…).
const _loadIntent = store.get('loadIntent', null);
const _save = store.get('save', null);
const _hostIntent = store.get('hostIntent', null);
const _spIntent = store.get('spIntent', null);
const _joinIntent = store.get('joinIntent', null);
let pendingChallengeLink = null;
if (parseHashParams(location.hash).has(CHALLENGE_FRAGMENT_KEY)) {
  const rawChallengeLink = challengeLinkFromHash(location.hash);
  history.replaceState(null, '', location.pathname + location.search + hashWithout(location.hash, CHALLENGE_FRAGMENT_KEY));
  const decodedChallengeLink = rawChallengeLink ? decodeChallengeLink(rawChallengeLink, Date.now()) : null;
  if (decodedChallengeLink && decodedChallengeLink.ok) pendingChallengeLink = decodedChallengeLink.link;
  else toast(t('ch.invalid'));
}
if (_spIntent && ROOM_FROM_URL === _spIntent.code) {
  // Back from the SINGLE-PLAYER creation reload: the map of the chosen size has now been
  // generated from the code's seed → apply violence/duration and start. Clears the hash so a
  // later refresh starts over from the menu (without coming back through here).
  store.set('spIntent', null);
  history.replaceState(null, '', location.pathname + location.search);
  if (_spIntent.name) { playerName = _spIntent.name; store.set('name', playerName); }
  runConfig = _spIntent.runConfig || null;
  gameMinutes = _spIntent.mins | 0;
  if (!runConfig) store.set('minutes', gameMinutes);
  violenceOn = _spIntent.violence !== false;
  dayNightOn = _spIntent.dayNight !== false;
  applyMutators(runConfig ? (runConfig.mutators || []) : (_spIntent.mutators || []));
  startMatch(false);
}
else if (_loadIntent && _save && _save.code && ROOM_FROM_URL === _save.code) {
  // Back from the "Resume match" reload (single-player): the city has now been regenerated
  // from the saved seed → apply the state and resume. Clears the #room= hash so a later
  // refresh returns to ordinary single-player (the save keeps its own code regardless).
  store.set('loadIntent', null);
  history.replaceState(null, '', location.pathname + location.search);
  if (applySave(_save)) startMatch(true);
  else showMenu();
}
else if (_hostIntent && ROOM_FROM_URL === _hostIntent.code) {
  // Back from the room-creation reload (host): the map of the chosen size has now been
  // generated from the code's seed → actually create the room and show the invite.
  store.set('hostIntent', null);
  if (_hostIntent.name) { playerName = _hostIntent.name; store.set('name', playerName); }
  gameMinutes = _hostIntent.mins;
  showPanel('invitePanel');
  fillHostedRoomPanels(_hostIntent);
  netStartHost(_hostIntent.pass, _hostIntent.maxP, _hostIntent.police !== false, err => {
    if (err) {
      showPanel('hostPanel');
      const st = $('#hostStatus'); if (st) st.textContent = netErrText(err);
      return;
    }
    showPanel('invitePanel');       // if we were in the waiting room: the room is ours now
    netRefreshBadge();
  }, { title: _hostIntent.title, isPublic: _hostIntent.isPublic === true, dayNight: _hostIntent.dayNight !== false });
  renderInviteSeats();
}
// Arrived from an invite link (#room=…): straight to the "join match" panel (which also asks
// for the name, so it works on a first run too).
else if (_joinIntent && _joinIntent.auto && ROOM_FROM_URL === _joinIntent.code && playerName) {
  store.set('joinIntent', null);
  showJoinPanel();
  showJoinStatus(t('join.connecting'), false, 'joinCode');
  netJoin(_joinIntent.code, '', err => {
    if (err) { reportJoinError(err); return; }
    startMatch();
  });
}
else if (ROOM_FROM_URL) showJoinPanel();
else if (playerName) showMenu();
else { showPanel('namePanel'); if (nameInput) nameInput.focus(); }

updateHiScore();
