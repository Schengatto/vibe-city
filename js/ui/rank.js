const RANK_TIERS = ['rookie', 'runner', 'driver', 'pro', 'veteran', 'ace', 'elite', 'legend'];
const RANK_LEVEL_MAX = 23;
const ROMAN = ['I', 'II', 'III'];
const RUN_XP_BASE = { shift: 25, daily: 50, weekly: 100, survival: 25, race: 25, call: 50 };
const MEDAL_XP = { gold: 60, silver: 35, bronze: 15 };
const NEW_BEST_XP = 20;
const ACHIEVEMENT_XP = 40;
const GOAL_XP = { easy: 40, medium: 60, hard: 90 };
const GOALS_BONUS_XP = 60;
const MATCH_MIN_FRAMES = 3600;
const MATCH_PLACE_BONUS = { 1: 20, 2: 10, 3: 5 };
const MATCH_KILLS_CAP = 15;

function rankOwnValue(table, key) {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

function rankNonNegative(value) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function xpForLevel(level) {
  return 50 * level * (level + 1);
}

function levelForXp(xp) {
  if (!Number.isFinite(xp) || xp < 0) return 0;
  let level = Math.floor((-1 + Math.sqrt(1 + 0.08 * xp)) / 2);
  level = Math.max(0, Math.min(RANK_LEVEL_MAX, level));
  while (level < RANK_LEVEL_MAX && xpForLevel(level + 1) <= xp) level++;
  while (level > 0 && xpForLevel(level) > xp) level--;
  return level;
}

function rankInfo(xp) {
  const safeXp = Number.isFinite(xp) && xp >= 0 ? xp : 0;
  const level = levelForXp(safeXp);
  const xpInto = safeXp - xpForLevel(level);
  const atMax = level >= RANK_LEVEL_MAX;
  const xpNext = atMax ? null : xpForLevel(level + 1) - xpForLevel(level);
  return {
    level,
    tier: RANK_TIERS[Math.floor(level / 3)],
    sub: level % 3,
    xpInto,
    xpNext,
    progress: atMax ? 1 : Math.min(1, xpInto / xpNext),
  };
}

function rankRunEndXp(payload) {
  if (payload.complete !== true) return 0;
  const base = rankOwnValue(RUN_XP_BASE, payload.mode);
  if (base === undefined) return 0;
  const medal = rankOwnValue(MEDAL_XP, payload.medal) || 0;
  return base + medal + (payload.newBest ? NEW_BEST_XP : 0);
}

function xpForEvent(type, payload) {
  if (type === 'ach:unlock') return ACHIEVEMENT_XP;
  if (!payload || typeof payload !== 'object') return 0;
  if (type === 'job:complete') {
    return 10 + Math.floor(rankNonNegative(payload.pay) / 10) + (payload.tip > 0 ? 5 : 0);
  }
  if (type === 'run:end') return rankRunEndXp(payload);
  return 0;
}

function xpForMatch(match) {
  if (!match || typeof match !== 'object') return 0;
  if (match.reason !== 'time' || !(match.playedFrames >= MATCH_MIN_FRAMES)) return 0;
  const placeBonus = match.players >= 2 ? rankOwnValue(MATCH_PLACE_BONUS, match.place) || 0 : 0;
  const kills = Math.floor(rankNonNegative(match.kills));
  return 20 + placeBonus + Math.min(kills, MATCH_KILLS_CAP);
}

if (typeof module !== 'undefined') module.exports = {
  RANK_TIERS, RANK_LEVEL_MAX, ROMAN, RUN_XP_BASE, MEDAL_XP, NEW_BEST_XP, ACHIEVEMENT_XP, GOAL_XP, GOALS_BONUS_XP, MATCH_MIN_FRAMES,
  xpForLevel, levelForXp, rankInfo, xpForEvent, xpForMatch,
};
