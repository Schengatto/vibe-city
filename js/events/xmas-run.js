const XMAS_HUD_REFRESH_MS = 250;
const XMAS_BEST_KEY_PREFIX = 'xmasBest:';
const XMAS_FRAMES_PER_SECOND = 60;
let xmasHudTimer = null;
let xmasRunYear = null;

const xmasRunConfig = () => ({ mode: 'xmas', job: XMAS_RULES.job, minutes: XMAS_RULES.minutes, roomCode: XMAS_RULES.roomCode, mutators: [] });

const currentXmasYear = () => xmasEventYear(Date.now()) ?? new Date().getUTCFullYear();

const xmasBestKey = () => `${XMAS_BEST_KEY_PREFIX}${xmasRunYear ?? currentXmasYear()}:v${BOARD_CITY_VERSION}`;

function readXmasBest() {
  const best = store.get(xmasBestKey(), null);
  return Number.isFinite(best) ? best : null;
}

function formatXmasCountdown(frames) {
  const totalSeconds = Math.ceil(Math.max(0, frames) / XMAS_FRAMES_PER_SECOND);
  return Math.floor(totalSeconds / 60) + ':' + String(totalSeconds % 60).padStart(2, '0');
}

function updateXmasHud() {
  const hud = $('#xmasHud'); if (!hud) return;
  const live = isXmasRun() && !!runState && !runState.ended;
  hud.classList.toggle('hidden', !live);
  if (live) $('#xmasHudText').textContent = runModes.xmas.hud(runState);
}

function startXmasHud() {
  clearInterval(xmasHudTimer);
  xmasHudTimer = setInterval(updateXmasHud, XMAS_HUD_REFRESH_MS);
  updateXmasHud();
}

function stopXmasHud() {
  clearInterval(xmasHudTimer);
  xmasHudTimer = null;
  const hud = $('#xmasHud'); if (hud) hud.classList.add('hidden');
}

function enterXmasNight() {
  TUNING.snow = true;
  TUNING.forceNight = true;
  worldChunks.clear();
}

function leaveXmasNight() {
  resetMutators();
  worldChunks.clear();
}

function seatXmasSleigh() {
  const origin = IS_ISLAND ? spCitySpawnPoint() : { x: WORLD_W / 2, y: WORLD_H / 2 };
  const spot = randomParkingNear(origin.x, origin.y, 40, SHIFT_SPAWN_MAX_DISTANCE) || { x: player.x, y: player.y, angle: 0 };
  const sleigh = makeSleigh(spot);
  cars.push(sleigh);
  seatPlayerIn(sleigh);
}

function buildXmasResult(state, outcome) {
  const complete = outcome === 'time';
  const bestBefore = readXmasBest();
  const newBest = complete && state.score > (bestBefore ?? 0);
  if (newBest) store.set(xmasBestKey(), state.score);
  return {
    mode: 'xmas', job: null, titleKey: complete ? 'xmas.done' : null, score: state.score,
    medal: complete ? xmasMedal(state.score) : null, bestBefore, newBest, complete,
    stats: [{ key: 'xmas.stat.gifts', value: gifts.delivered }, { key: 'xmas.stat.missed', value: gifts.missed }],
  };
}

runModes.xmas = {
  start(config) {
    xmasRunYear = currentXmasYear();
    gameMinutes = config.minutes;
    policeOn = false;
    missionsOn = false;
    wanted = 0; wantedHeat = 0; updateStars();
    enterXmasNight();
    resetGifts();
    seatXmasSleigh();
    pickGiftHouse();
    startXmasHud();
  },
  result: buildXmasResult,
  resultIcon: () => 'gift',
  retryConfig: xmasRunConfig,
  boardAction: () => leaveRunToXmasBoard(),
  hud: state => t('xmas.hud', { time: formatXmasCountdown(timeLeft), gifts: gifts.delivered, score: formatRunScore(state.score) }),
};

gameEvents.on('run:end', payload => {
  if (payload.mode !== 'xmas') return;
  xmasRunYear = null;
  gifts.door = null;
  stopXmasHud();
  leaveXmasNight();
});
