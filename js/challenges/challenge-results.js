const DAILY_BESTS_MAX_ENTRIES = 11;
const DAILY_BEST_SCORE_MAX = 10000000;
const CHALLENGE_RANK_KEYS = { daily: 'chal.rankDaily', weekly: 'chal.rankWeekly' };

function isDailyBestEntry(entry) {
  return isPlainObject(entry) && isIntegerInRange(entry.score, 0, DAILY_BEST_SCORE_MAX) && Number.isFinite(entry.at);
}

function isImportedDailyBests(value) {
  if (!isPlainObject(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= DAILY_BESTS_MAX_ENTRIES && entries.every(([id, entry]) => parseChallengeId(id) !== null && isDailyBestEntry(entry));
}

function retainedDailyBests(bests, nowMs) {
  if (!isPlainObject(bests)) return {};
  return Object.fromEntries(Object.entries(bests).filter(([id, entry]) => isChallengeRetained(id, nowMs) && isDailyBestEntry(entry)));
}

function recordDailyBest(bests, challengeId, score, at, nowMs) {
  const kept = retainedDailyBests(bests, nowMs);
  const bestBefore = Object.prototype.hasOwnProperty.call(kept, challengeId) ? kept[challengeId].score : null;
  const newBest = isChallengeRetained(challengeId, nowMs) && score > (bestBefore === null ? 0 : bestBefore);
  if (newBest) kept[challengeId] = { score, at };
  return { bests: kept, bestBefore, newBest };
}

function challengeMedal(job, score, minutes) {
  return shiftMedal(job, Math.round(score * SHIFT_MINUTES / minutes));
}

const challengeBoardOf = boards => boards.find(board => CHALLENGE_RANK_KEYS[String(board.id).split(':')[0]]) || null;

function challengeRankLine(board) {
  const key = CHALLENGE_RANK_KEYS[String(board.id).split(':')[0]];
  if (!Number.isInteger(board.rank)) return t(key + 'Beyond');
  return t(key, { rank: board.rank, total: board.total });
}

if (typeof module !== 'undefined') {
  module.exports = { CHALLENGE_RANK_KEYS, isImportedDailyBests, recordDailyBest, challengeMedal, challengeBoardOf, challengeRankLine };
}
