const CAREER_STREAK_SHIELD_EVERY = 7;
const CAREER_STREAK_SHIELDS_MAX = 1;
const CAREER_STREAK_DAY_MS = 86400000;

function emptyStreak() {
  return { v: 1, current: 0, best: 0, shields: 0, lastDay: null };
}

function streakIsDay(value) {
  if (typeof value !== 'string' || !CAREER_DAY_PATTERN.test(value)) return false;
  const parsed = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

function dayGap(fromDayId, toDayId) {
  const fromMs = Date.parse(fromDayId + 'T00:00:00Z');
  const toMs = Date.parse(toDayId + 'T00:00:00Z');
  return Math.round((toMs - fromMs) / CAREER_STREAK_DAY_MS);
}

function sanitizeStreak(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) || value.v !== 1) return null;
  const { current, best, shields, lastDay } = value;
  if (!careerIsCounter(current) || !careerIsCounter(best) || best < current) return null;
  if (!Number.isInteger(shields) || shields < 0 || shields > CAREER_STREAK_SHIELDS_MAX) return null;
  if (lastDay !== null && !streakIsDay(lastDay)) return null;
  if (lastDay === null && current > 0) return null;
  return { v: 1, current, best, shields, lastDay };
}

function streakContinuation(streak, gap) {
  if (gap === 1) return { current: streak.current + 1, shields: streak.shields, shieldUsed: false };
  if (gap === 2 && streak.shields > 0) return { current: streak.current + 1, shields: streak.shields - 1, shieldUsed: true };
  return { current: 1, shields: streak.shields, shieldUsed: false };
}

function advanceStreak(streak, dayId) {
  const unchanged = { streak, shieldUsed: false, shieldEarned: false };
  if (!streakIsDay(dayId)) return unchanged;
  if (streak.lastDay !== null && dayGap(streak.lastDay, dayId) <= 0) return unchanged;
  const next = streak.lastDay === null
    ? { current: 1, shields: streak.shields, shieldUsed: false }
    : streakContinuation(streak, dayGap(streak.lastDay, dayId));
  const shieldEarned = next.current % CAREER_STREAK_SHIELD_EVERY === 0 && next.shields < CAREER_STREAK_SHIELDS_MAX;
  return {
    streak: { v: 1, current: next.current, best: Math.max(streak.best, next.current), shields: next.shields + (shieldEarned ? 1 : 0), lastDay: dayId },
    shieldUsed: next.shieldUsed,
    shieldEarned,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { emptyStreak, sanitizeStreak, advanceStreak, dayGap };
}
