const SHIFT_MINUTES = 5;
const SHIFT_RULES_VERSION = 4;
const JOB_BASE_POINTS = 100;

const MEDAL_THRESHOLDS = {
  taxi: { bronze: 2500, silver: 6000, gold: 11000 },
  pizza: { bronze: 2500, silver: 6000, gold: 11000 },
  ambulance: { bronze: 2500, silver: 6000, gold: 11000 },
  patrol: { bronze: 2000, silver: 4500, gold: 8000 },
  fire: { bronze: 2000, silver: 4500, gold: 8000 },
  trucker: { bronze: 1000, silver: 2200, gold: 3800 },
};

function timerEfficiency(timerLeft, timerTotal) {
  return timerTotal > 0 ? Math.min(Math.max(timerLeft / timerTotal, 0), 1) : 0;
}

function truckerJobScore({ gross, tip, timerLeft, timerTotal, integrity } = {}) {
  if (![gross, tip, timerLeft, timerTotal, integrity].every(Number.isFinite)) return 0;
  const keptShare = Math.min(Math.max(integrity, 0), 100) / 100;
  const base = (JOB_BASE_POINTS + 2 * gross + tip) * (0.5 + timerEfficiency(timerLeft, timerTotal));
  return Math.max(0, Math.round(base * keptShare));
}

function jobScore(payload = {}) {
  const { job, pay, tip, timerLeft, timerTotal } = payload;
  if (!Object.prototype.hasOwnProperty.call(MEDAL_THRESHOLDS, job)) return 0;
  if (job === 'trucker') return truckerJobScore(payload);
  if (![pay, tip, timerLeft, timerTotal].every(Number.isFinite)) return 0;
  return Math.max(0, Math.round((JOB_BASE_POINTS + 2 * pay + tip) * (0.5 + timerEfficiency(timerLeft, timerTotal))));
}

function shiftMedal(job, shiftScore) {
  if (!Object.prototype.hasOwnProperty.call(MEDAL_THRESHOLDS, job)) return null;
  const { bronze, silver, gold } = MEDAL_THRESHOLDS[job];
  if (shiftScore >= gold) return 'gold';
  if (shiftScore >= silver) return 'silver';
  if (shiftScore >= bronze) return 'bronze';
  return null;
}

if (typeof module !== 'undefined') module.exports = { SHIFT_MINUTES, SHIFT_RULES_VERSION, JOB_BASE_POINTS, MEDAL_THRESHOLDS, jobScore, truckerJobScore, shiftMedal };
