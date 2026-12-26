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

const PAUSE_PAGE_SECTIONS = { controls: '#pauseControls', howto: '#pauseHowto' };

function currentPausePage() {
  const pauseOverlay = $('#pause');
  return (pauseOverlay && pauseOverlay.dataset.page) || '';
}

function showPausePage(page) {
  const pauseOverlay = $('#pause'); if (!pauseOverlay) return;
  const closingPage = currentPausePage();
  if (page) pauseOverlay.dataset.page = page; else delete pauseOverlay.dataset.page;
  const pageBody = page && $(PAUSE_PAGE_SECTIONS[page] + ' .pause-page-body');
  if (pageBody) pageBody.scrollTop = 0;
  const focusTarget = page ? $(PAUSE_PAGE_SECTIONS[page] + ' .pause-page-back') : $(`[data-pause-page="${closingPage}"]`);
  if (focusTarget) focusTarget.focus({ preventScroll: true });
}

function togglePause() {
  if (!started) return;
  const openLadder = $('#ladder');
  if (openLadder && !openLadder.classList.contains('hidden')) { openLadder.classList.add('hidden'); return; }
  if (paused && currentPausePage()) { showPausePage(''); return; }
  paused = !paused;
  const el = $('#pause'); if (el) { el.classList.toggle('hidden', !paused); delete el.dataset.page; }
  const pc = $('#pauseShare'); if (pc) pc.classList.toggle('hidden', !netActive());
  const pl = $('#pauseLadder'); if (pl) pl.classList.toggle('hidden', !netActive());
  const pm = $('#pauseMissions'); if (pm) pm.classList.toggle('hidden', netActive() || !!runConfig);
  const qb = $('#quitBtn'); if (qb) qb.textContent = netActive() ? t('pause.leave') : t(runConfig && !isInMatchRun() ? (runConfig.mode === 'race' ? 'race.quit' : 'shift.quit') : 'pause.quit');
  renderPauseHeading();
  if (paused) { engineGain(0); releaseHeldInput(false); }
}

function endGame(reason) {
  if (reason === 'quit' && typeof phoneFetch !== 'undefined' && phoneFetch) cancelPhoneFetch('quit');
  if (isInMatchRun()) {
    if (reason === 'quit' || reason === 'restart') abortInMatchRun();
    else { finishInMatchRun(reason); return; }
  }
  if (!started) return;
  statsTrack('run_end');
  if (reason === 'quit') autosaveFreePlay();
  started = false; paused = false;
  if (typeof quitStory === 'function') quitStory();
  if (typeof resetPhoneCall === 'function') resetPhoneCall();
  careerPlayFlush();
  resetActionDock();
  firstHintsHide();
  engineGain(0);
  const p = $('#pause'); if (p) p.classList.add('hidden');
  const bm = $('#bigMsg'); if (bm) bm.classList.add('hidden');
  const lad = $('#ladder'); if (lad) lad.classList.add('hidden');
  if (runConfig) { finishRun(reason); return; }
  const rank = saveScore();
  if (!netActive()) { showFreePlayResult(reason, rank); sfx.coin(); return; }
  const gt = $('#goTitle'); if (gt) gt.textContent = t(matchEndTitleKey(reason));
  const sc = net.score | 0;
  const s = $('#goScore'); if (s) s.textContent = `🏆 ${sc} · $${cash}`;
  const r = $('#goRank');
  const glw = $('#goLadderWrap');
  renderLadder();
  if (glw) glw.classList.remove('hidden');
  const rows = ladderRows(), my = rows.findIndex(x => x.me) + 1;
  const matchXp = awardMatchXp({ reason, playedFrames: matchElapsedFrames, place: my, players: rows.length, kills: net.kills });
  recordMatchEnd({ reason, place: my, players: rows.length, kills: net.kills });
  if (r) r.textContent = t('go.mpRank', { name: playerName, rank: my, tot: rows.length,
                                          kills: net.kills, deaths: net.deaths });
  renderRunXp(matchXp.gained, matchXp.level, 'goXp');
  renderNextRoundButton(reason);
  const go = $('#gameOver'); if (go) go.classList.remove('hidden');
  if (reason === 'quit') netSend({ t: 'leave', quit: true });
  if (matchEndClosesSocket(reason)) netShutdown();
  sfx.coin();
}
function matchEndTitleKey(reason) {
  if (reason === 'time') return 'go.time';
  return reason === 'restart' ? 'go.restart' : 'go.left';
}
function matchEndClosesSocket(reason) {
  return reason === 'quit' || reason === 'restart';
}

function startMatch(resume) {
  if (started) return;
  stopPublicGamesPolling();
  initAudio();
  $('#start').style.display = 'none';
  stopMenuMusic();
  started = true;
  statsTrack('match_start');
  careerPlayBegin();
  gameEvents.enabled = !netActive();
  if (netActive()) resetMutators();
  if (!resume) {
    timeLeft = gameMinutes * 60 * 60;
    if (netActive() && net.clockLeft != null) timeLeft = net.clockLeft;
    matchElapsedFrames = 0;
    if (netActive() && net.clockLeft != null && gameMinutes > 0) matchElapsedFrames = gameMinutes * 60 * 60 - net.clockLeft;
    player.score = 0;
    if (typeof cleanStoryProgress === 'function') storyProgress = cleanStoryProgress();
  }
  if (!netActive()) snapshotWhatNextGoals();
  resetSurvivalRun();
  if (runConfig) startRun();
  const peace = peaceMode();
  const wpn = $('#weapon'); if (wpn) wpn.style.display = peace ? 'none' : '';
  updateStars(); updateHealth(); updateCash(); updateScore(); updateWeapon(); updateTimer(); updateMutatorBadges();
  const hi = t(usingTouch ? 'game.hintTouch' : 'game.hintKb');
  const mp = netActive() ? t(usingTouch ? 'game.mpLadderTouch' : 'game.mpLadderKb') : '';
  const welcome = resume ? t('game.welcomeBack', { name: playerName })
                         : t('game.welcome', { name: playerName, hint: hi, mp });
  if (resume || !firstHintsBegin()) toast(welcome);
  _loopLast = 0; _loopAcc = 0;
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
