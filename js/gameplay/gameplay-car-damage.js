const DENT_ZONE = { front: 0, rear: 1, left: 2, right: 3 };
const DENT_THRESHOLDS = [8, 24, 48];
function dentZone(c, impactAngle) {
  const rel = angDiff(c.angle, impactAngle + Math.PI);
  const magnitude = Math.abs(rel);
  if (magnitude <= Math.PI / 4) return DENT_ZONE.front;
  if (magnitude >= 3 * Math.PI / 4) return DENT_ZONE.rear;
  return rel > 0 ? DENT_ZONE.right : DENT_ZONE.left;
}
function dentLevel(dents, zone) {
  return (dents >> (2 * zone)) & 3;
}
const HEADLAMP_BREAK_LEVEL = 3;
function headlampBroken(dents, sideZone) {
  const frontLevel = dentLevel(dents, DENT_ZONE.front);
  return frontLevel > 0 && frontLevel + dentLevel(dents, sideZone) >= HEADLAMP_BREAK_LEVEL;
}
function addDent(c, dmg, impactAngle) {
  if (c.isBike || c.isTank || !Number.isFinite(impactAngle) || !Number.isFinite(dmg)) return;
  const zone = dentZone(c, impactAngle);
  if (!c.dentDamage) { c.dentDamage = [0, 0, 0, 0]; c.dents = 0; }
  c.dentDamage[zone] += dmg;
  let level = 0;
  while (level < DENT_THRESHOLDS.length && c.dentDamage[zone] >= DENT_THRESHOLDS[level]) level++;
  c.dents = (c.dents & ~(3 << (2 * zone))) | (level << (2 * zone));
}
function damageCar(c, dmg, angle, chain = 0) {
  dmg *= TUNING.carDamageScale;
  addDent(c, dmg, angle);
  c.health -= dmg;
  if (c.driver === 'player') gameEvents.emit('vehicle:damage', { amount: dmg, vehicleKind: vehicleKindOf(c) });
  if (c.health <= 30 && !c.smoking) c.smoking = true;
  if (c.smoking && frame % 4 === 0) parts.push({ x: c.x + fxRnd(-10, 10), y: c.y + fxRnd(-8, 8), vx: fxRnd(-0.4, 0.4), vy: fxRnd(-1.4, -0.5), life: fxRndi(20, 40), color: '#555', size: fxRnd(4, 8), kind: 'smoke' });
  if (!c.burning && c.health > 0 && c.health <= 25 && (c.health <= 12 || random() < 0.35)) igniteCar(c);
  if (c.health <= 0) explodeCar(c, chain);
}
function igniteCar(c) {
  c.burning = true; c.burnSeed = fxRnd(0, TAU); c.burnWet = 0;
  if (c.driver === 'player') toast(t(inVehicleLockedRun() ? 'run.burning' : 'veh.burning'));
}
function updateBurningCars() {
  for (let i = cars.length - 1; i >= 0; i--) {
    const c = cars[i];
    if (c.smoking && !c.burning && frame % 10 === 0)
      parts.push({ x: c.x + fxRnd(-8, 8), y: c.y + fxRnd(-6, 6), vx: fxRnd(-0.3, 0.3), vy: fxRnd(-1.1, -0.4), life: fxRndi(16, 30), color: '#666', size: fxRnd(3, 6), kind: 'smoke' });
    if (!c.burning) continue;
    if (frame % 3 === 0) parts.push({ x: c.x + fxRnd(-c.w / 3, c.w / 3), y: c.y + fxRnd(-c.h / 3, c.h / 3),
      vx: fxRnd(-0.3, 0.3), vy: fxRnd(-1.7, -0.7), life: fxRndi(12, 26),
      color: fxPick(['#ff5a2a', '#ff8a2a', '#ffd23a']), size: fxRnd(3, 7), kind: 'smoke' });
    if (frame % 8 === 0) parts.push({ x: c.x + fxRnd(-10, 10), y: c.y - 6,
      vx: fxRnd(-0.3, 0.3), vy: fxRnd(-1.6, -0.9), life: fxRndi(24, 44), color: '#444', size: fxRnd(5, 9), kind: 'smoke' });
    if (frame % 6 === 0) for (const p of peds) {
      if (p.ko || dist(p.x, p.y, c.x, c.y) >= 90) continue;
      if (p.panic === 0) { sfx.yell(hear(p.x, p.y, 700)); pedSay(p, SAY_PANIC, '#c22822', true); }
      const a = datan2(p.y - c.y, p.x - c.x);
      p.dir = { x: dcos(a), y: dsin(a) }; p.speed = 2.4; p.panic = 40; p.thinkCd = 20;
    }
    c.health -= 0.09;
    if (c.health <= 0) explodeCar(c);
  }
}
function explodeCar(c, chain = 0) {
  if (c.exploded) return; c.exploded = true;
  netDestroyCar(c);
  const i = cars.indexOf(c); if (i >= 0) cars.splice(i, 1);
  spawnExplosion(c.x, c.y);
  shake(9, 12); sfx.boom();
  const scoring = chain < SCORE.chainMax;
  if (scoring && c.driver !== 'player') addScore(carScore(c), c.x, c.y);
  for (const p of peds) if (!p.ko && dist(p.x, p.y, c.x, c.y) < 90) {
    knockPed(p, datan2(p.y - c.y, p.x - c.x), 7);
    if (scoring) { addScore(pedScore(p), p.x, p.y); gameEvents.emit('kill', { victimKind: victimKindOf(p) }); }
  }
  eachActivePlayer(v => {
    if (v.car && v.car.isTank && v.car !== c) return;
    if (dist(v.x, v.y, c.x, c.y) < 90) asPlayer(v, () => hurtPlayer(28, datan2(v.y - c.y, v.x - c.x)));
  });
  for (const o of [...cars]) if (dist(o.x, o.y, c.x, c.y) < 95) damageCar(o, 26, datan2(o.y - c.y, o.x - c.x), chain + 1);
  if (player.car === c) engineGain(0);
  eachActivePlayer(v => { if (v.car === c) v.car = null; });
}
