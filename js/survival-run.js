const SURVIVAL_FPS = 60;
const SURVIVAL_HUD_REFRESH_MS = 250;
const SURVIVAL_BEST_KEY = 'survivalBest';
const SURVIVAL_RESULT_TITLES = { dead: 'surv.result.dead', busted: 'surv.result.busted' };
let survivalHudTimer = null;
let survivalHudWave = 0;

const survivalFramesToMs = frames => Math.round(Math.max(0, frames) * 1000 / SURVIVAL_FPS);

function formatSurvivalTime(ms) {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  return Math.floor(totalSeconds / 60) + ':' + String(totalSeconds % 60).padStart(2, '0');
}

const formatSurvivalCountdown = ms => formatSurvivalTime(Math.ceil(Math.max(0, ms) / 1000) * 1000);

function survivalElapsedFrames(run) {
  if (!run) return 0;
  const endFrame = run.endFrame === null ? matchElapsedFrames : run.endFrame;
  return Math.max(0, endFrame - run.startFrame);
}

function survivalEntryOf(run) {
  const frames = survivalElapsedFrames(run);
  const kills = { cop: run ? run.kills.cop : 0, soldier: run ? run.kills.soldier : 0 };
  return { ms: survivalFramesToMs(frames), score: survivalScore(frames, kills), wave: survivalWave(frames), kills, at: Date.now() };
}

function readSurvivalBest() {
  const best = store.get(SURVIVAL_BEST_KEY, null);
  return isValidSurvivalBest(best) ? best : null;
}

function isBetterSurvivalRun(entry, best) {
  if (!best) return true;
  return entry.ms > best.ms || (entry.ms === best.ms && entry.score > best.score);
}

function recordSurvivalBest(entry) {
  if (!isBetterSurvivalRun(entry, readSurvivalBest())) return false;
  store.set(SURVIVAL_BEST_KEY, entry);
  return true;
}

function survivalResultStats(entry) {
  return [
    { key: 'surv.stat.time', value: formatSurvivalTime(entry.ms) },
    { key: 'surv.stat.wave', value: entry.wave },
    { key: 'surv.stat.cops', value: entry.kills.cop },
    { key: 'surv.stat.soldiers', value: entry.kills.soldier },
    { key: 'surv.stat.points', value: formatRunScore(entry.score) },
  ];
}

function buildSurvivalResult(outcome) {
  const entry = survivalEntryOf(survivalRun);
  const best = readSurvivalBest();
  const complete = outcome === 'down';
  const endKind = survivalRun && survivalRun.endKind;
  return {
    mode: 'survival', job: null, titleKey: SURVIVAL_RESULT_TITLES[endKind] || SURVIVAL_RESULT_TITLES.dead, score: entry.ms,
    medal: complete ? survivalMedal(entry.ms) : null, bestBefore: best ? best.ms : null,
    newBest: complete && recordSurvivalBest(entry), complete, firstRunKey: 'surv.firstRun',
    stats: survivalResultStats(entry),
  };
}

function survivalHudParts(run) {
  const frames = survivalElapsedFrames(run);
  const framesIntoWave = frames % SURVIVAL_WAVE_FRAMES;
  return {
    wave: survivalWave(frames),
    time: formatSurvivalTime(survivalFramesToMs(frames)),
    nextIn: formatSurvivalCountdown(survivalFramesToMs(SURVIVAL_WAVE_FRAMES - framesIntoWave)),
    progress: framesIntoWave / SURVIVAL_WAVE_FRAMES,
  };
}

const isSurvivalRunLive = () => !!runState && runState.mode === 'survival' && !runState.ended && !!survivalRun;

function announceSurvivalWave(wave) {
  if (wave === survivalHudWave) return;
  if (survivalHudWave > 0) toast(t('surv.wave', { n: wave }));
  survivalHudWave = wave;
}

function updateSurvivalHud() {
  const hud = $('#survHud'); if (!hud) return;
  const live = isSurvivalRunLive();
  hud.classList.toggle('hidden', !live);
  if (!live) return;
  const parts = survivalHudParts(survivalRun);
  $('#survHudText').textContent = runModes.survival.hud(runState);
  $('#survWaveFill').style.width = (parts.progress * 100).toFixed(1) + '%';
  announceSurvivalWave(parts.wave);
}

function stopSurvivalHud() {
  clearInterval(survivalHudTimer);
  survivalHudTimer = null;
  const hud = $('#survHud'); if (hud) hud.classList.add('hidden');
}

function startSurvivalHud() {
  stopSurvivalHud();
  survivalHudWave = 0;
  survivalHudTimer = setInterval(updateSurvivalHud, SURVIVAL_HUD_REFRESH_MS);
  updateSurvivalHud();
}

function survivalBestLine(best) {
  if (!best) return t('surv.noBest');
  const line = t('surv.best', { time: formatSurvivalTime(best.ms), wave: best.wave, kills: best.kills.cop + best.kills.soldier });
  const medal = survivalMedal(best.ms);
  return medal ? line + ' (' + t('shift.medal.' + medal) + ')' : line;
}

function renderSurvivalPanel() {
  const line = $('#survBest'); if (!line) return;
  line.textContent = survivalBestLine(readSurvivalBest());
}

const survivalRunConfig = () => ({ mode: 'survival', roomCode: makeSizedRoomCode('P'), mutators: [] });

function launchSurvivalRun() {
  launchRun(survivalRunConfig());
}

function openSurvivalBoard() {
  showPanel('boardPanel');
  renderBoardPanel('survival');
}

runModes.survival = {
  quitShowsNoResult: true,
  formatScore: formatSurvivalTime,
  formatDelta: formatSurvivalTime,
  start() {
    startSurvivalRun();
    startSurvivalHud();
  },
  result: (state, outcome) => buildSurvivalResult(outcome),
  resultIcon: () => 'shield-chevron',
  retryConfig: survivalRunConfig,
  hud() {
    const parts = survivalHudParts(survivalRun);
    return t('surv.hud', { wave: parts.wave, time: parts.time }) + '   ' + t('surv.next', { time: parts.nextIn });
  },
};

gameEvents.on('run:end', payload => {
  if (payload.mode === 'survival') stopSurvivalHud();
});
