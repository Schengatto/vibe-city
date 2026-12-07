function carHit(a, b) {
  const ca = dcos(a.angle), sa = dsin(a.angle);
  const cb = dcos(b.angle), sb = dsin(b.angle);
  const ahw = (a.w || 46) / 2, ahh = (a.h || 24) / 2;
  const bhw = (b.w || 46) / 2, bhh = (b.h || 24) / 2;
  const dx = b.x - a.x, dy = b.y - a.y;
  const axes = [ca, sa, -sa, ca, cb, sb, -sb, cb];
  let pen = Infinity, nx = 0, ny = 0, reachA = 0;
  for (let k = 0; k < 8; k += 2) {
    const ux = axes[k], uy = axes[k + 1];
    const pa = ahw * Math.abs(ux * ca + uy * sa) + ahh * Math.abs(uy * ca - ux * sa);
    const pb = bhw * Math.abs(ux * cb + uy * sb) + bhh * Math.abs(uy * cb - ux * sb);
    const d = dx * ux + dy * uy;
    const p = pa + pb - Math.abs(d);
    if (p <= 0) return null;
    if (p < pen) { pen = p; reachA = pa; const s = d < 0 ? -1 : 1; nx = ux * s; ny = uy * s; }
  }
  return { pen, nx, ny, px: a.x + nx * (reachA - pen / 2), py: a.y + ny * (reachA - pen / 2) };
}
const CAR_REACH = Math.ceil(dhypot(VEHICLE_MAX_W, VEHICLE_MAX_H));
const railBound = c => (c.role === 'traffic' || c.role === 'getaway') && c.edge != null;
function shoveCar(c, dx, dy) {
  if (railBound(c)) {
    const along = dx * c.dir.x + dy * c.dir.y;
    c.t = clamp(c.t + (along / Math.max(1, edges[c.edge].len)) * c.ed, 0, 1);
    moveBox(c, dx, dy, c.colH, c.colH);
  } else {
    moveBox(c, dx, dy, c.colH, c.colH);
  }
}
const carVel = c => ({ x: dcos(c.angle) * c.speed + c.kvx, y: dsin(c.angle) * c.speed + c.kvy });
function applyImpulse(c, dvx, dvy) {
  if (c.role === 'parked' || c.role === 'police' || c.role === 'armycar') { c.kvx += dvx; c.kvy += dvy; return; }
  const ca = dcos(c.angle), sa = dsin(c.angle);
  const pushBack = railBound(c) ? Math.min(0, c.speed + dvx * ca + dvy * sa) : 0;
  const along = dvx * ca + dvy * sa - pushBack;
  c.speed += along;
  c.kvx += dvx - ca * along;
  c.kvy += dvy - sa * along;
}
function applyKnockback(c) {
  if (!c.kvx && !c.kvy) return;
  moveBox(c, c.kvx, c.kvy, c.colH, c.colH);
  if (c.hitX) { if (Math.abs(c.kvx) > 2.2) spawnSparks(c.x, c.y, 3); c.kvx *= -0.35; }
  if (c.hitY) { if (Math.abs(c.kvy) > 2.2) spawnSparks(c.x, c.y, 3); c.kvy *= -0.35; }
  c.kvx *= 0.86; c.kvy *= 0.86;
  if (Math.abs(c.kvx) < 0.05) c.kvx = 0;
  if (Math.abs(c.kvy) < 0.05) c.kvy = 0;
}
function resolveCarCollisions() {
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      const ddx = b.x - a.x, ddy = b.y - a.y;
      if (ddx * ddx + ddy * ddy > CAR_REACH * CAR_REACH) continue;
      if ((a.isTank && Math.abs(a.speed) >= 1.2) || (b.isTank && Math.abs(b.speed) >= 1.2)) continue;
      const hit = carHit(a, b);
      if (!hit) continue;
      const { pen, nx, ny } = hit;
      const wa = (a.role === 'parked' ? 0.18 : 1) / (a.mass || 1);
      const wb = (b.role === 'parked' ? 0.18 : 1) / (b.mass || 1);
      const tot = wa + wb;
      shoveCar(a, -nx * pen * (wb / tot), -ny * pen * (wb / tot));
      shoveCar(b,  nx * pen * (wa / tot),  ny * pen * (wa / tot));
      const va = carVel(a), vb = carVel(b);
      const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
      if (vn < 0) {
        const ma = a.mass || 1, mb = b.mass || 1;
        const jn = -(1 + 0.45) * vn / (1 / ma + 1 / mb);
        applyImpulse(a, -nx * jn / ma, -ny * jn / ma);
        applyImpulse(b,  nx * jn / mb,  ny * jn / mb);
        const imp = -vn;
        if (imp > 1.6) {
          spawnSparks(hit.px, hit.py, Math.min(10, Math.round(2 + imp * 1.4)));
          if (a.driver === 'player' || b.driver === 'player') {
            shake(Math.min(8, 2 + imp * 0.8), Math.min(9, 3 + imp * 0.7)); sfx.crash();
            const other = a.driver === 'player' ? b : a;
            if (other.role !== 'parked') damageCar(other, Math.min(16, 2 + imp * 2.2), other === b ? datan2(ny, nx) : datan2(-ny, -nx));
          }
        }
        crashBikeRider(a, imp); crashBikeRider(b, imp);
      }
    }
  }
  if (player.car) { player.x = player.car.x; player.y = player.car.y; }
}
function resolveRemoteCarCollisions() {
  if (!netActive() || !player.car) return;
  const a = player.car;
  if (a.isTank && Math.abs(a.speed) >= 1.2) return;
  const remotes = netSolidCars([]);
  for (const b of remotes) {
    const ddx = b.x - a.x, ddy = b.y - a.y;
    if (ddx * ddx + ddy * ddy > CAR_REACH * CAR_REACH) continue;
    const hit = carHit(a, b);
    if (!hit) continue;
    const { pen, nx, ny } = hit;
    shoveCar(a, -nx * pen, -ny * pen);
    const va = carVel(a), vb = carVel(b);
    const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
    if (vn < 0) {
      const ma = a.mass || 1, mb = (b.mass || 1) * 8;
      const jn = -(1 + 0.4) * vn / (1 / ma + 1 / mb);
      applyImpulse(a, -nx * jn / ma, -ny * jn / ma);
      const imp = -vn;
      if (imp > 1.6) {
        spawnSparks(hit.px, hit.py, Math.min(10, Math.round(2 + imp * 1.4)));
        shake(Math.min(8, 2 + imp * 0.8), Math.min(9, 3 + imp * 0.7)); sfx.crash();
        damageCar(a, Math.min(16, 2 + imp * 2.2), datan2(-ny, -nx));
      }
      crashBikeRider(a, imp);
      if (player.car !== a) return;
    }
  }
  player.x = a.x; player.y = a.y;
}
