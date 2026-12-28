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
function reportPlayerCrash(a, b, hit, impactSpeed) {
  const playerCar = a.driver === 'player' ? a : b;
  const other = playerCar === a ? b : a;
  const felt = vehicleImpactSeverity(playerCar, other);
  shake(Math.min(8, 2 + impactSpeed * 0.8 * felt), Math.min(9, 3 + impactSpeed * 0.7 * felt)); sfx.crash();
  other.playerHitFrame = frame;
  if (other.role === 'parked' && !other.storyWreckable) return;
  const damage = Math.min(16, 2 + impactSpeed * 2.2) * vehicleImpactSeverity(other, playerCar);
  damageCar(other, damage, other === b ? datan2(hit.ny, hit.nx) : datan2(-hit.ny, -hit.nx));
}
function resolveCarPair(a, b) {
  const hit = carHit(a, b);
  if (!hit) return;
  const { pen, nx, ny } = hit;
  const wa = (a.role === 'parked' ? 0.18 : 1) / (a.mass || 1);
  const wb = (b.role === 'parked' ? 0.18 : 1) / (b.mass || 1);
  const tot = wa + wb;
  shoveCar(a, -nx * pen * (wa / tot), -ny * pen * (wa / tot));
  shoveCar(b,  nx * pen * (wb / tot),  ny * pen * (wb / tot));
  const va = carVel(a), vb = carVel(b);
  const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  if (vn >= 0) return;
  const ma = a.mass || 1, mb = b.mass || 1;
  const jn = -(1 + IMPACT_RESTITUTION) * vn / (1 / ma + 1 / mb);
  kickVehicle(a, b, -nx * jn / ma, -ny * jn / ma, hit);
  kickVehicle(b, a,  nx * jn / mb,  ny * jn / mb, hit);
  const imp = -vn;
  if (imp > 1.6) {
    spawnSparks(hit.px, hit.py, Math.min(10, Math.round(2 + imp * 1.4)));
    if (a.driver === 'player' || b.driver === 'player') reportPlayerCrash(a, b, hit, imp);
    if (player.car === a || player.car === b) truckerCargoImpact(player.car, imp);
    if ((player.car === a || player.car === b) && typeof storyVehicleImpact === 'function') storyVehicleImpact(player.car, imp);
  }
  crashBikeRider(a, imp); crashBikeRider(b, imp);
}
function resolveCarCollisions() {
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      const ddx = b.x - a.x, ddy = b.y - a.y;
      if (ddx * ddx + ddy * ddy > CAR_REACH * CAR_REACH) continue;
      if ((a.isTank && Math.abs(a.speed) >= 1.2) || (b.isTank && Math.abs(b.speed) >= 1.2)) continue;
      resolveCarPair(a, b);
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
      const ma = a.mass || 1, mb = remoteContactMass(b);
      const jn = -(1 + 0.4) * vn / (1 / ma + 1 / mb);
      kickVehicle(a, b, -nx * jn / ma, -ny * jn / ma, hit);
      const imp = -vn;
      if (imp > 1.6) {
        const felt = vehicleImpactSeverity(a, b);
        spawnSparks(hit.px, hit.py, Math.min(10, Math.round(2 + imp * 1.4)));
        shake(Math.min(8, 2 + imp * 0.8 * felt), Math.min(9, 3 + imp * 0.7 * felt)); sfx.crash();
        damageCar(a, Math.min(16, 2 + imp * 2.2) * felt, datan2(-ny, -nx));
      }
      crashBikeRider(a, imp);
      if (player.car !== a) return;
    }
  }
  player.x = a.x; player.y = a.y;
}
