const CHALLENGE_PANEL_KINDS = ['daily', 'weekly'];
const CHALLENGE_TICK_MS = 1000;
const CHALLENGE_FETCH_TIMEOUT_MS = 8000;
const CHALLENGE_BOARD_LIMIT = 100;
const CHALLENGE_SECONDS_PER_DAY = 86400;
const CHALLENGE_UNRANKED_TEXT = '—';
const CHALLENGE_BEYOND_TOP_TEXT = '100+';

let challengeServerOffsetMs = 0;
let challengePanelModelShown = null;
let challengeTickTimer = null;
let challengePanelEpoch = 0;

function challengeCountdownMs(endsAt, offsetMs, localNowMs) {
  return Math.max(0, endsAt - (localNowMs + offsetMs));
}

function formatChallengeCountdown(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / CHALLENGE_SECONDS_PER_DAY);
  const hours = Math.floor(totalSeconds % CHALLENGE_SECONDS_PER_DAY / 3600);
  const minutes = Math.floor(totalSeconds % 3600 / 60);
  const clock = challengeTwoDigits(hours) + ':' + challengeTwoDigits(minutes);
  if (days > 0) return t('chal.days', { n: days }) + ' ' + clock;
  return clock + ':' + challengeTwoDigits(totalSeconds % 60);
}

function sameChallengeMutators(first, second) {
  if (!Array.isArray(first) || !Array.isArray(second) || first.length !== second.length) return false;
  return first.every(mutatorId => second.includes(mutatorId));
}

function isStaleChallenge(serverDef, localDef) {
  if (!serverDef && !localDef) return false;
  if (!serverDef || !localDef) return true;
  return serverDef.id !== localDef.id || serverDef.roomCode !== localDef.roomCode || serverDef.job !== localDef.job
    || !sameChallengeMutators(serverDef.mutators, localDef.mutators);
}

function localChallenges(nowMs) {
  const ids = currentChallengeIds(nowMs);
  return { daily: challengeById(ids.daily), weekly: challengeById(ids.weekly) };
}

function challengePanelModel(answer, localNowMs) {
  if (!answer || answer.ok !== true || !Number.isFinite(answer.now)) {
    return { status: 'practice', offsetMs: 0, defs: localChallenges(localNowMs) };
  }
  const defs = localChallenges(answer.now);
  const stale = CHALLENGE_PANEL_KINDS.some(kind => isStaleChallenge(answer[kind], defs[kind]));
  return { status: stale ? 'stale' : 'online', offsetMs: answer.now - localNowMs, defs };
}

function challengeRunConfig(def, practice) {
  const config = { mode: def.kind, challengeId: def.id, job: def.job, minutes: def.minutes, roomCode: def.roomCode, mutators: def.mutators.slice() };
  if (practice) config.practice = true;
  return config;
}

function challengeRankText(boardAnswer, hasLocalBest) {
  if (!boardAnswer) return CHALLENGE_UNRANKED_TEXT;
  if (boardAnswer.me && Number.isInteger(boardAnswer.me.rank)) return '#' + boardAnswer.me.rank;
  return hasLocalBest ? CHALLENGE_BEYOND_TOP_TEXT : CHALLENGE_UNRANKED_TEXT;
}

function challengeLocalBest(challengeId) {
  const bests = store.get('dailyBests', {});
  if (!bests || typeof bests !== 'object' || !Object.prototype.hasOwnProperty.call(bests, challengeId)) return null;
  const entry = bests[challengeId];
  return entry && Number.isFinite(entry.score) ? entry : null;
}

function challengeStandingText(boardAnswer, localBest) {
  const serverBest = boardAnswer && boardAnswer.me ? boardAnswer.me.value : null;
  const bestScore = Number.isFinite(serverBest) ? serverBest : localBest && localBest.score;
  if (!Number.isFinite(bestScore)) return t('chal.notPlayed');
  const rank = challengeRankText(boardAnswer, !!localBest || Number.isFinite(serverBest));
  const rankText = boardAnswer ? t('chal.rankOf', { rank, total: boardAnswer.total }) : t('chal.rank', { rank });
  return t('chal.best', { score: formatRunScore(bestScore) }) + ' · ' + rankText;
}

async function fetchChallengeJson(url) {
  try {
    const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(CHALLENGE_FETCH_TIMEOUT_MS) : undefined;
    const answer = await (await fetch(url, { cache: 'no-store', signal })).json();
    return answer && typeof answer === 'object' && answer.ok === true ? answer : null;
  } catch {
    return null;
  }
}

function stopChallengeTicker() {
  if (challengeTickTimer) clearInterval(challengeTickTimer);
  challengeTickTimer = null;
}

function closeChallengePanel() {
  stopChallengeTicker();
  challengePanelEpoch++;
  challengePanelModelShown = null;
}

function tickChallengePanel() {
  const model = challengePanelModelShown;
  if (!model) return;
  const countdowns = CHALLENGE_PANEL_KINDS.filter(kind => model.defs[kind])
    .map(kind => ({ kind, ms: challengeCountdownMs(model.defs[kind].endsAt, challengeServerOffsetMs, Date.now()) }));
  for (const { kind, ms } of countdowns) setChallengeCountdown(kind, ms);
  if (countdowns.some(countdown => countdown.ms <= 0)) loadChallengePanel();
}

async function loadChallengeBoard(kind, def, epoch) {
  const url = runClient.boardsUrl(def.id, CHALLENGE_BOARD_LIMIT, playerName || '');
  const answer = url ? await fetchChallengeJson(url) : null;
  if (epoch !== challengePanelEpoch) return;
  renderChallengeStanding(kind, def, answer && Array.isArray(answer.entries) ? answer : null);
}

async function loadChallengePanel() {
  stopChallengeTicker();
  const epoch = ++challengePanelEpoch;
  renderChallengeLoading();
  const base = runApiBase();
  const answer = base ? await fetchChallengeJson(base + '/challenges') : null;
  if (epoch !== challengePanelEpoch) return;
  const model = challengePanelModel(answer, Date.now());
  challengeServerOffsetMs = model.offsetMs;
  challengePanelModelShown = model;
  renderChallengePanel(model);
  tickChallengePanel();
  challengeTickTimer = setInterval(tickChallengePanel, CHALLENGE_TICK_MS);
  if (model.status !== 'online') return;
  for (const kind of CHALLENGE_PANEL_KINDS.filter(kind => model.defs[kind])) loadChallengeBoard(kind, model.defs[kind], epoch);
}

function openChallengePanel() {
  showPanel('challengePanel');
  loadChallengePanel();
}

function renderChallengeButton() {
  const label = $('#challengeBtnTime'); if (!label) return;
  const localNowMs = Date.now();
  const daily = localChallenges(localNowMs + challengeServerOffsetMs).daily;
  label.textContent = daily ? formatChallengeCountdown(challengeCountdownMs(daily.endsAt, challengeServerOffsetMs, localNowMs)) : '';
}

if (typeof module !== 'undefined') {
  module.exports = {
    challengeCountdownMs, formatChallengeCountdown, isStaleChallenge, challengePanelModel, challengeRunConfig,
    challengeRankText, challengeStandingText, challengeLocalBest,
  };
}
