let survivalRun = null;
let survivalKillHandler = null;
function survivalFactor(name) {
  return survivalRun ? survivalKnobs(survivalRun.wave)[name] : SURVIVAL_NEUTRAL_KNOBS[name];
}
function survivalCooldown(cooldown) {
  return survivalRun ? survivalScaleCooldown(cooldown, survivalFactor('shootCdScale')) : cooldown;
}
function survivalLockHeat() {
  wantedHeat = 5.99;
  if (wanted === 5) return;
  const from = wanted;
  wanted = 5;
  updateStars();
  gameEvents.emit('wanted:change', { from, to: 5 });
}
function survivalArmyAlert() {
  const base = nearestArmyBase();
  if (base) triggerArmyAlert(base);
}
function startSurvivalRun() {
  if (survivalKillHandler) gameEvents.off('kill', survivalKillHandler);
  survivalRun = { startFrame: matchElapsedFrames, wave: 1, kills: { cop: 0, soldier: 0 }, ended: false, endKind: null, endFrame: null };
  player.owned[1] = true;
  grantWeaponAmmo(player, 1);
  player.weaponIdx = 1;
  player.health = 100;
  updateHealth();
  survivalLockHeat();
  survivalKillHandler = event => {
    if (!survivalRun || survivalRun.ended) return;
    if (event.victimKind === 'cop' || event.victimKind === 'soldier') survivalRun.kills[event.victimKind]++;
  };
  gameEvents.on('kill', survivalKillHandler);
}
function survivalTick() {
  if (!survivalRun || survivalRun.ended) return;
  survivalLockHeat();
  const wave = survivalWave(matchElapsedFrames - survivalRun.startFrame);
  if (wave !== survivalRun.wave) {
    survivalRun.wave = wave;
    if (survivalFactor('armyAlert') === 'onWaveStart') survivalArmyAlert();
  }
  if (survivalFactor('armyAlert') === 'continuous' && armyAlertT === 0) survivalArmyAlert();
}
function endSurvivalRun(kind) {
  if (!survivalRun || survivalRun.ended) return;
  survivalRun.ended = true;
  survivalRun.endKind = survivalRun.endKind || kind;
  if (survivalRun.endFrame === null) survivalRun.endFrame = matchElapsedFrames;
  if (survivalKillHandler) gameEvents.off('kill', survivalKillHandler);
  survivalKillHandler = null;
  if (typeof endGame === 'function') endGame('down');
}
function resetSurvivalRun() {
  if (survivalKillHandler) gameEvents.off('kill', survivalKillHandler);
  survivalKillHandler = null;
  survivalRun = null;
}
