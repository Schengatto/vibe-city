const SAY_GREET   = 'say.greet';
const SAY_WANTED  = 'say.wanted';
const SAY_PANIC   = 'say.panic';
const SAY_COP     = 'say.cop';
const SAY_FARE    = 'say.fare';
const SAY_HUNGRY  = 'say.hungry';
const SAY_INJURED = 'say.injured';
const SAY_ROBBER  = 'say.robber';
const SAY_CARJACK = 'say.carjack';
function pedSay(p, key, col, force) {
  if (!force && p.sayCd > 0) return;
  p.say = fxPick(tList(key)).split('{name}').join(playerName || t('pvp.rival')); p.sayCol = col || '#20242e';
  p.sayT = 110; p.sayCd = fxRndi(300, 600);
}
function calmWalkDir(p) {
  const soft = [], road = [];
  for (const d of DIRS) {
    const t = tileAt(Math.floor((p.x + d.x * T) / T), Math.floor((p.y + d.y * T) / T));
    if (t === BUILDING || t === TREE || t === WATER || t === PROP) continue;
    (t === ROAD ? road : soft).push(d);
  }
  if (soft.length && !(road.length && random() < 0.12)) return pick(soft);
  if (road.length) return pick(road);
  return pick(DIRS);
}
function offRoadDir(wx, wy) {
  const cx = Math.floor(wx / T), cy = Math.floor(wy / T);
  let best = null, bestK = 99;
  for (const d of DIRS) {
    for (let k = 1; k <= 5; k++) {
      const t = tileAt(cx + d.x * k, cy + d.y * k);
      if (t === BUILDING || t === TREE || t === WATER || t === PROP) break;
      if (t === SIDEWALK || t === GRASS || t === ALLEY) { if (k < bestK) { bestK = k; best = d; } break; }
    }
  }
  return best;
}
function updatePed(p) {
  if (p.sayT > 0) p.sayT--;
  if (p.sayCd > 0) p.sayCd--;
  if (p.ko) {
    p.koT--;
    moveBox(p, p.kx || 0, p.ky || 0, p.r, p.r);
    if (p.hitX) p.kx *= -0.35;
    if (p.hitY) p.ky *= -0.35;
    p.kx *= 0.86; p.ky *= 0.86;
    p.spin *= 0.96;
    if (p.koT <= 0) {
      if (p.getsUp) {
        p.ko = false; p.getsUp = false; p.panic = 0;
        p.angryT = 60 * 6;
        pedSay(p, p.copDress ? 'say.stolenPolice' : p.stolenBike ? 'say.stolenBike' : 'say.stolenCar', '#c22822', true);
        sfx.yell(hear(p.x, p.y, 700));
      } else p.dead = true;
    }
    return;
  }
  if (p.angryT > 0) { updateAngryDriver(p); return; }
  if (p.role === 'fare' || p.role === 'hungry') {
    p.walk = 0; p.speed = 0;
    p.facing = datan2(player.y - p.y, player.x - p.x);
    if (dist(p.x, p.y, player.x, player.y) < 220 && fxRandom() < 0.02)
      pedSay(p, p.role === 'fare' ? SAY_FARE : SAY_HUNGRY, p.role === 'fare' ? '#8a6410' : '#b04a1e');
    return;
  }
  if (p.role === 'injured') {
    p.walk = 0; p.speed = 0;
    if (fxRandom() < 0.012) pedSay(p, SAY_INJURED, '#c22822');
    return;
  }
  if (p.role === 'robber' && p.armed && typeof updateArmedRobber === 'function') { updateArmedRobber(p); return; }
  if (p.role === 'robber') { updateRobber(p); return; }
  if (p.role === 'cop') { updateCop(p); return; }
  if (p.role === 'soldier') { updateSoldier(p); return; }
  const threat = nearestThreatCar(p.x, p.y, 150);
  if (threat) { if (p.panic === 0) { sfx.yell(hear(p.x, p.y, 700)); pedSay(p, SAY_PANIC, '#c22822', true); } const a = datan2(p.y - threat.y, p.x - threat.x); p.dir = { x: dcos(a), y: dsin(a) }; p.speed = 2.4; p.panic = 40; p.thinkCd = 20; }
  else if (p.panic > 0) { p.panic--; p.speed = 2.0; }
  else {
    if (tileTypeAt(p.x, p.y) === ROAD) {
      const back = toNearestSidewalk(p.x, p.y);
      if (back) { p.dir = back; p.speed = 1.3; p.thinkCd = rndi(20, 40); }
    }
    p.thinkCd--;
    if (p.thinkCd <= 0) {
      if (random() < 0.18) { p.dir = { x: 0, y: 0 }; p.speed = 0; }
      else { p.dir = pickWalkDir(p); p.speed = rnd(0.8, 1.5); }
      if (fxRandom() < 0.15) sfx.chat(hear(p.x, p.y, 420));
      p.thinkCd = rndi(40, 150);
    }
    if (dist(p.x, p.y, player.x, player.y) < 90 && fxRandom() < 0.02)
      pedSay(p, wanted > 0 ? SAY_WANTED : SAY_GREET, wanted > 0 ? '#c22822' : '#20242e');
  }
  if (walkEntersArmyIsland(p, p.dir)) p.dir = pickWalkDir(p);
  moveBox(p, p.dir.x * p.speed, p.dir.y * p.speed, p.r, p.r);
  if (p.hitX || p.hitY) p.dir = { x: p.hitX ? -p.dir.x : p.dir.x, y: p.hitY ? -p.dir.y : p.dir.y };
  const mv = Math.abs(p.dir.x) + Math.abs(p.dir.y);
  if (mv > 0.01 && p.speed > 0.1) { p.walk += 0.25; p.facing = datan2(p.dir.y, p.dir.x); } else p.walk = 0;
}
function updateAngryDriver(p) {
  p.angryT--;
  const tp = nearestPlayer(p.x, p.y);
  const tx = tp.car ? tp.car.x : tp.x;
  const ty = tp.car ? tp.car.y : tp.y;
  const d = dist(p.x, p.y, tx, ty);
  if (p.angryT <= 0 || d > 620) { p.angryT = 0; p.speed = 0; p.thinkCd = 0; return; }
  const a = datan2(ty - p.y, tx - p.x);
  p.facing = a;
  if (d > 40) {
    p.dir = { x: dcos(a), y: dsin(a) }; p.speed = 2.1;
    moveBox(p, p.dir.x * p.speed, p.dir.y * p.speed, p.r, p.r);
    p.walk += 0.3;
  } else { p.speed = 0; p.walk += 0.45; }
  if (p.sayT === 0 && fxRandom() < 0.03) pedSay(p, SAY_CARJACK, '#c22822', true);
}
function nearestThreatCar(x, y, range) {
  let best = null, bestDistSq = range * range;
  for (const c of cars) {
    if (Math.abs(c.speed) < 3) continue;
    const dx = c.x - x;
    if (dx >= range || dx <= -range) continue;
    const dy = c.y - y;
    if (dy >= range || dy <= -range) continue;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) { bestDistSq = distSq; best = c; }
  }
  return best;
}
