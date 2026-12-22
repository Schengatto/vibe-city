const FREIGHT_CLASSES = {
  normal: { threshold: 2.5, sensitivity: 6, payMultiplier: 1.0, healthFactor: 0.5 },
  fragile: { threshold: 1.6, sensitivity: 14, payMultiplier: 1.5, healthFactor: 1 },
  explosive: { threshold: 2.0, sensitivity: 10, payMultiplier: 2.2, healthFactor: 1.5 },
};
const FREIGHT_URGENT_TIMER = 0.75;
const FREIGHT_URGENT_PAY = 1.3;
const FREIGHT_TIMER_BASE_FRAMES = 600;
const FREIGHT_ARRIVAL_PX = 90;
const FREIGHT_ARRIVAL_SPEED = 0.6;
const FREIGHT_LATE_PAY = 0.7;
const FREIGHT_ON_TIME_BONUS = 0.25;

function freightCargoMix(level) {
  if (level <= 2) return { normal: 100, fragile: 0, explosive: 0 };
  if (level <= 4) return { normal: 65, fragile: 35, explosive: 0 };
  if (level <= 7) return { normal: 40, fragile: 35, explosive: 25 };
  return { normal: 20, fragile: 40, explosive: 40 };
}

function freightUrgentChance(level) {
  if (level <= 3) return 0;
  return Math.min(0.5, 0.1 * (level - 3));
}

function pickFreightCargo(level, roll) {
  const mix = freightCargoMix(level);
  const target = roll * 100;
  if (target < mix.normal) return 'normal';
  if (target < mix.normal + mix.fragile) return 'fragile';
  return 'explosive';
}

function freightLevelSensitivity(level) {
  return Math.min(1.5, 1 + 0.05 * (level - 1));
}

function freightDistanceWindow(level) {
  return {
    minPx: Math.min(9000, 2500 + 500 * (level - 1)),
    maxPx: Math.min(16000, 5000 + 1000 * (level - 1)),
  };
}

function freightShiftLevel(deliveries) {
  return 2 * deliveries + 1;
}

function freightShiftDistanceWindow(level) {
  return {
    minPx: Math.min(3500, 1500 + 250 * (level - 1)),
    maxPx: Math.min(5200, 3000 + 400 * (level - 1)),
  };
}

function freightCargoAllowed(cargo, level) {
  return Object.prototype.hasOwnProperty.call(FREIGHT_CLASSES, cargo) && freightCargoMix(level)[cargo] > 0;
}

function freightUrgentAllowed(level) {
  return freightUrgentChance(level) > 0;
}

function freightImpactLoss(cargo, impact, level) {
  const { threshold, sensitivity } = FREIGHT_CLASSES[cargo];
  return Math.max(0, impact - threshold) * sensitivity * freightLevelSensitivity(level);
}

function freightHealthLoss(cargo, healthDrop, level) {
  return healthDrop * FREIGHT_CLASSES[cargo].healthFactor * freightLevelSensitivity(level);
}

function freightGrossPay(distance, cargo, urgent) {
  const base = 30 + Math.round(distance * 0.01 / 5) * 5;
  return Math.round(base * FREIGHT_CLASSES[cargo].payMultiplier * (urgent ? FREIGHT_URGENT_PAY : 1));
}

function freightPayout(gross, onTime, integrity) {
  const pay = onTime ? gross : Math.round(gross * FREIGHT_LATE_PAY);
  const bonus = onTime ? Math.round(FREIGHT_ON_TIME_BONUS * gross) : 0;
  const keptShare = Math.min(100, Math.max(0, integrity)) / 100;
  return { pay, bonus, total: Math.round((pay + bonus) * keptShare) };
}

if (typeof module !== 'undefined') module.exports = {
  FREIGHT_CLASSES, FREIGHT_URGENT_TIMER, FREIGHT_URGENT_PAY, FREIGHT_TIMER_BASE_FRAMES, FREIGHT_ARRIVAL_PX, FREIGHT_ARRIVAL_SPEED,
  FREIGHT_LATE_PAY, FREIGHT_ON_TIME_BONUS, freightCargoMix, freightUrgentChance, pickFreightCargo, freightLevelSensitivity, freightDistanceWindow,
  freightShiftLevel, freightShiftDistanceWindow, freightCargoAllowed, freightUrgentAllowed, freightImpactLoss, freightHealthLoss, freightGrossPay, freightPayout,
};
