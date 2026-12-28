function updatePoliceCar(c) {
  c.lightPhase += 0.2;
  if (coastSkidding(c)) return;
  const tp = nearestWantedPlayer(c.x, c.y);
  const aim = (typeof storyTrailPoint === 'function' && storyTrailPoint(c)) || tp;
  const target = datan2(aim.y - c.y, aim.x - c.x);
  c.angle = steerToward(c.angle, target, 0.07);
  const d = dist(c.x, c.y, tp.x, tp.y);
  const playerStopped = !tp.car || Math.abs(tp.car.speed) < 1.2;
  if (d < 150 && playerStopped && wanted > 0) { copStepsOut(c); return; }
  c.speed = d > 90 ? c.maxSpeed : c.maxSpeed * 0.4;
  moveBox(c, dcos(c.angle) * c.speed, dsin(c.angle) * c.speed, c.colH, c.colH);
  if (c.hitX || c.hitY) c.angle += rnd(-0.7, 0.7);
  applyKnockback(c);
  c.dir = { x: dcos(c.angle), y: dsin(c.angle) };
  runOverPlayer(c, true);
  runOver(c, false);
}
function copStepsOut(c) {
  const nx = dcos(c.angle + Math.PI / 2), ny = dsin(c.angle + Math.PI / 2);
  let ex = c.x + nx * (c.h / 2 + 14), ey = c.y + ny * (c.h / 2 + 14);
  if (boxHits(ex, ey, 7, 7)) { ex = c.x - nx * (c.h / 2 + 14); ey = c.y - ny * (c.h / 2 + 14); }
  if (boxHits(ex, ey, 7, 7)) { ex = c.x; ey = c.y; }
  const p = makePed(ex, ey, 'cop');
  p.shootCd = rndi(30, 55);
  peds.push(p);
  pedSay(p, SAY_COP, '#20407a', true);
  c.role = 'parked'; c.wasPolice = true; c.speed = 0;
  sfx.door();
}
function runOverPlayer(c, strong, by) {
  const sp = Math.abs(c.speed);
  if (sp < (by ? 2.2 : strong ? 2.4 : 3)) return;
  const ca = dcos(c.angle), sa = dsin(c.angle);
  eachActivePlayer(v => {
    if (v === by || v.car || v.downT > 0) return;
    const dx = v.x - c.x, dy = v.y - c.y;
    const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
    if (Math.abs(lx) >= c.w / 2 + v.r || Math.abs(ly) >= c.h / 2 + v.r) return;
    const vb = v.bounty | 0;
    asPlayer(v, () => {
      if (by) hurtPlayer(12 + sp * 2.5, c.angle);
      else if (strong) {
        hurtPlayer(18 + sp * 3, c.angle);
        moveBox(player, ca * sp * 1.4, sa * sp * 1.4, player.r, player.r);
        shake(6, 7);
      } else hurtPlayer(6, c.angle);
    });
    if (by && v.downT > 0) creditKill(by, v, vb);
  });
}
