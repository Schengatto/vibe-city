function updateRobber(p) {
  p.thinkCd--;
  if (p.thinkCd <= 0) {
    const tp = nearestPlayer(p.x, p.y);
    const away = datan2(p.y - tp.y, p.x - tp.x) + rnd(-0.7, 0.7);
    p.dir = { x: dcos(away), y: dsin(away) };
    p.thinkCd = rndi(18, 42);
  }
  p.speed = 2.15;
  p.dir = dirOffArmyIsland(p, p.dir);
  moveBox(p, p.dir.x * p.speed, p.dir.y * p.speed, p.r, p.r);
  if (p.hitX || p.hitY) {
    p.dir = { x: p.hitX ? -p.dir.x : p.dir.x, y: p.hitY ? -p.dir.y : p.dir.y };
    p.thinkCd = Math.min(p.thinkCd, 10);
  }
  p.walk += 0.3; p.facing = datan2(p.dir.y, p.dir.x);
  if (fxRandom() < 0.006) pedSay(p, SAY_ROBBER, '#c22822');
}

function updateCop(p) {
  const tp = nearestWantedPlayer(p.x, p.y);
  const tx = tp.x - p.x, ty = tp.y - p.y, d = dhypot(tx, ty) || 1;
  p.dir = { x: tx / d, y: ty / d }; p.speed = 2.0;
  p.facing = datan2(ty, tx);
  if (frame % 120 === 0 && fxRandom() < 0.5) sfx.whistle(hear(p.x, p.y, 900));
  if (d < 420 && fxRandom() < 0.02) pedSay(p, SAY_COP, '#20407a');

  const canBust = tp.car && Math.abs(tp.car.speed) < 1.0;
  if (canBust && d < 42) {
    sfx.door();
    asPlayer(tp, arrestPlayer);
    return;
  }
  const advance = (d > 90 || canBust) ? p.speed : 0.3;
  moveBox(p, p.dir.x * advance, p.dir.y * advance, p.r, p.r);
  p.walk += advance > 0.5 ? 0.25 : 0;
  if (p.shootCd > 0) p.shootCd--;
  if (d < TUNING.copRange && p.shootCd === 0 && lineClear(p.x, p.y, tp.x, tp.y)) {
    copShoot(p, tp); p.shootCd = survivalCooldown(rndi(TUNING.copFireCdMin, TUNING.copFireCdMax));
  }
}
function copShoot(p, tp) {
  if (peaceMode()) return;
  tp = tp || nearestPlayer(p.x, p.y);
  const a = datan2(tp.y - p.y, tp.x - p.x) + rnd(-0.13, 0.13);
  const bx = p.x + dcos(a) * 12, by = p.y + dsin(a) * 12;
  bullets.push({ x: bx, y: by, vx: dcos(a) * 11, vy: dsin(a) * 11, life: 60, fromPlayer: false });
  spawnMuzzle(bx, by, a);
  sfx.copShoot(hear(p.x, p.y, 700));
}
function lineClear(x0, y0, x1, y1) {
  const steps = Math.ceil(dist(x0, y0, x1, y1) / T);
  for (let i = 1; i < steps; i++) {
    const t = i / steps, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    if (solidTile(Math.floor(x / T), Math.floor(y / T))) return false;
  }
  return true;
}
