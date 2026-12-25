const inShiftRun = () => typeof isShiftRun === 'function' && isShiftRun();
const inRaceRun = () => typeof isRaceRun === 'function' && isRaceRun();
const inXmasRun = () => typeof isXmasRun === 'function' && isXmasRun();
const inVehicleLockedRun = () => typeof isVehicleLockedRun === 'function' && isVehicleLockedRun();
function die() { startDown('dead'); }
function arrestPlayer() { startDown('busted'); }
function clearPursuit() {
  const wantedBefore = wanted;
  wantedHeat = 0; wanted = 0; crimeCd = 0; updateStars();
  if (wantedBefore !== 0) gameEvents.emit('wanted:change', { from: wantedBefore, to: 0 });
  clearArmyHostility(player);
}
function startDown(kind) {
  if (downT > 0) return;
  if (survivalRun && !survivalRun.ended && survivalRun.endFrame === null) { survivalRun.endFrame = matchElapsedFrames; survivalRun.endKind = kind; }
  downT = 180; downKind = kind;
  player.streak = 0; player.bounty = 0; player.fallT = 0;
  if (MP) {
    player.owned = WEAPONS.map(w => !w.price); player.ammo = WEAPONS.map(() => 0); player.weaponIdx = 0; player.armor = 0; player.spawnProtT = 0;
  }
  netReportDown(kind);
  sfx.bust();
  if (kind === 'dead') { cash = Math.floor(cash * 0.5); updateCash(); }
  clearPursuit();
  for (let i = peds.length - 1; i >= 0; i--) if (peds[i].role === 'cop') peds.splice(i, 1);
  for (const c of cars) if (c.role === 'police') c.role = 'parked';
  if (armyAlertT === 0) standDownArmy();
  if (player.car) { const c = player.car; c.driver = null; c.speed = 0; c.role = 'parked'; c.edge = null; netAbandonCar(c); player.car = null; engineGain(0); }
  cancelTaxi(null, 'down');
  cancelPizza(null, 'down');
  cancelRescue(null, 'down');
  cancelPatrol(null, 'down');
  cancelFirejob(null, 'down');
  cancelTrucker(null, 'down');
  gameEvents.emit('player:down', { reason: kind });
  const el = $('#bigMsg');
  if (el) {
    el.classList.remove('hidden');
    el.classList.toggle('busted', kind === 'busted');
    $('#bigTitle').textContent = t(kind === 'busted' ? 'big.busted' : 'big.dead');
    $('#bigCount').textContent = '3';
  }
}
function updateDown() {
  downT--;
  const el = $('#bigCount');
  if (el) el.textContent = Math.max(1, Math.ceil(downT / 60));
  if (downT <= 0) {
    if (survivalRun) { downT = 1; endSurvivalRun(downKind); }
    else if (inShiftRun()) { downT = 1; endGame(downKind); }
    else if (inRaceRun()) { downT = 1; endRace(downKind); }
    else if (inXmasRun()) { downT = 1; endGame(downKind); }
    else respawnPlayer();
  }
}
function respawnPlayer() {
  clearPursuit();
  player.health = 100; player.hurtCd = 0; updateHealth();
  const type = downKind === 'busted' ? 'police' : 'hospital';
  let best = null, bd = Infinity;
  for (const l of landmarks) if (l.type === type) { const d = dist(l.cx, l.cy, player.x, player.y); if (d < bd) { bd = d; best = l; } }
  const p = best ? best.door : (randomPublicRoadNear(player.x, player.y, 500, 1100) || nodes[Math.floor(nodes.length / 2)]);
  player.x = p.x; player.y = p.y;
  const el = $('#bigMsg'); if (el) el.classList.add('hidden');
  toast(t(downKind === 'busted' ? 'respawn.busted' : 'respawn.dead'));
  if (MP && downKind === 'dead') { player.spawnProtT = SPAWN_PROTECTION_FRAMES; pushEvent(player, 'spawn.protected', null, 'loadout.lost'); }
  else if (MP) pushEvent(player, 'loadout.lost');
  downKind = null;
}
