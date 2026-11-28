const SURVIVAL_WAVE_FRAMES = 3600;
const SURVIVAL_MEDALS = { bronze: 120000, silver: 240000, gold: 420000 };
const SURVIVAL_NEUTRAL_KNOBS = { copMul: 1, copSpawnEvery: 30, copCarSpawnEvery: 50, shootCdScale: 1, armyAlert: 'none' };
const SURVIVAL_MIN_SHOOT_CD = 8;

function survivalWave(frames) {
  return 1 + Math.floor(Math.max(0, frames) / SURVIVAL_WAVE_FRAMES);
}

function survivalArmyAlertMode(wave) {
  if (wave >= 7) return 'continuous';
  if (wave >= 3 && wave % 2 === 1) return 'onWaveStart';
  return 'none';
}

function survivalKnobs(wave) {
  const step = wave - 1;
  return {
    copMul: Math.min(3, 1 + 0.25 * step),
    copSpawnEvery: Math.max(10, 30 - 4 * step),
    copCarSpawnEvery: Math.max(20, 50 - 6 * step),
    shootCdScale: Math.max(0.5, 1 - 0.08 * step),
    armyAlert: survivalArmyAlertMode(wave),
  };
}

function survivalScore(frames, kills) {
  const counted = kills || {};
  return Math.floor(frames / 60) * 10 + (counted.cop | 0) * 50 + (counted.soldier | 0) * 75;
}

function survivalMedal(ms) {
  if (ms >= SURVIVAL_MEDALS.gold) return 'gold';
  if (ms >= SURVIVAL_MEDALS.silver) return 'silver';
  if (ms >= SURVIVAL_MEDALS.bronze) return 'bronze';
  return null;
}

function survivalScaleCooldown(cooldown, scale) {
  if (scale === 1) return cooldown;
  return Math.max(SURVIVAL_MIN_SHOOT_CD, Math.round(cooldown * scale));
}

if (typeof module !== 'undefined') module.exports = {
  SURVIVAL_WAVE_FRAMES, SURVIVAL_MEDALS, SURVIVAL_NEUTRAL_KNOBS, SURVIVAL_MIN_SHOOT_CD,
  survivalWave, survivalKnobs, survivalScore, survivalMedal, survivalScaleCooldown,
};
