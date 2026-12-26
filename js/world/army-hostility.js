function isMilitaryVehicle(car) {
  return !!car && (car.isTank || car.livery === 'army' || car.role === 'armycar');
}
function isArmyHostile(target) {
  return !!target && (target.armyHostileT | 0) > 0 && !(target.downT > 0);
}
function markArmyHostile(target) {
  if (!target || target.downT > 0) return;
  target.armyHostileT = ARMY_ALERT_T;
  armyAlertT = ARMY_ALERT_T;
}
function clearArmyHostility(target) {
  if (target) target.armyHostileT = 0;
  let hottest = 0;
  eachActivePlayer(v => { hottest = Math.max(hottest, v.armyHostileT | 0); });
  armyAlertT = hottest;
}
function standDownArmy() {
  for (let i = peds.length - 1; i >= 0; i--) if (peds[i].role === 'soldier' && !belongsToGarrison(peds[i])) peds.splice(i, 1);
  for (const c of cars) if (c.role === 'armycar') c.role = 'parked';
}
function coolArmyHostility() {
  eachActivePlayer(v => { if (v.armyHostileT > 0) v.armyHostileT--; });
  clearArmyHostility(null);
}
function countArmyHostile() {
  let count = 0;
  eachActivePlayer(v => { if (isArmyHostile(v)) count++; });
  return count;
}
function nearestArmyTarget(x, y, isEligible = isArmyHostile) {
  let best = null, bestDistSq = Infinity;
  eachActivePlayer(v => {
    if (!isEligible(v)) return;
    const dx = v.x - x, dy = v.y - y, distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) { bestDistSq = distSq; best = v; }
  });
  return best;
}
function armySpawnFocus() {
  const rotated = spawnFocus();
  if (isArmyHostile(rotated)) return rotated;
  return nearestArmyTarget(rotated.x, rotated.y) || rotated;
}
function baseHoldingPlayer(v) {
  for (const lm of landmarks) if (lm.type === 'army' && playerInBase(lm, v)) return lm;
  return null;
}
