function netTick() {
  if (!netActive()) return;
  for (const g of net.players.values()) {
    if (g.punchT > 0) g.punchT--;
    if (g.car) {
      const c = g.car;
      if (c.tx != null) {
        c.x += (c.tx - c.x) * 0.28; c.y += (c.ty - c.y) * 0.28;
        c.angle += angDiff(c.angle, c.ta != null ? c.ta : c.angle) * 0.35;
      }
      g.x = c.x; g.y = c.y;
      if (!g.down && !player.car && downT === 0 && started && Math.abs(c.speed) >= 2.2) {
        const ca = Math.cos(c.angle), sa = Math.sin(c.angle);
        const dx = player.x - c.x, dy = player.y - c.y;
        if (Math.abs(dx * ca + dy * sa) < c.w / 2 + player.r && Math.abs(-dx * sa + dy * ca) < c.h / 2 + player.r) {
          netRegisterHit(g.id);
          hurtPlayer(12 + Math.abs(c.speed) * 2.5, c.angle);
          moveBox(player, ca * c.speed * 1.3, sa * c.speed * 1.3, player.r, player.r);
        }
      }
    } else {
      g.x += (g.tx - g.x) * 0.3; g.y += (g.ty - g.y) * 0.3;
      if (dist(g.x, g.y, g.tx, g.ty) > 280) { g.x = g.tx; g.y = g.ty; }
      if (g.moving) g.walk += 0.3; else g.walk = 0;
    }
  }
  for (const c of net.remoteCops.values()) {
    if (c.tx != null) {
      c.x += (c.tx - c.x) * 0.28; c.y += (c.ty - c.y) * 0.28;
      c.angle += angDiff(c.angle, c.ta != null ? c.ta : c.angle) * 0.35;
    }
    c.lightPhase = (c.lightPhase || 0) + 0.5;
  }
  const far = Math.max(vw, vh) * 1.3 + 300;
  for (const [cid, c] of net.looseCars) if (dist(c.x, c.y, player.x, player.y) > far) net.looseCars.delete(cid);
  for (const [cid, c] of net.remoteCops) if (dist(c.x, c.y, player.x, player.y) > far) net.remoteCops.delete(cid);
  if (frame % 4 === 0) netSendEvt(netMyState());
  if (frame % 30 === 0 && ladderEl && !ladderEl.classList.contains('hidden')) renderLadder();
}

const INTERP_MS = 50;
const INTERP_KEEP = 8;
const INTERP_MIN_MS = 35;
const INTERP_MAX_MS = 150;
const INTERP_MARGIN_MS = 8;
const INTERP_MIN_INTERVALS = 10;
const INTERP_STEP_MS = 0.5;
function netInterpDelayTarget(snapshotWindow) {
  if (!snapshotWindow || snapshotWindow.intervalCount < INTERP_MIN_INTERVALS) return INTERP_MS;
  const target = snapshotWindow.meanInterval + 2 * snapshotWindow.jitter + INTERP_MARGIN_MS;
  return Math.min(INTERP_MAX_MS, Math.max(INTERP_MIN_MS, target));
}
function netInterpDelayStep(current, target) {
  return current + Math.max(-INTERP_STEP_MS, Math.min(INTERP_STEP_MS, target - current));
}
function interpFeed(e, x, y, a) {
  const t = performance.now();
  const buf = e.ib || (e.ib = []);
  const last = buf[buf.length - 1];
  if (last && (Math.abs(x - last.x) > 280 || Math.abs(y - last.y) > 280)) buf.length = 0;
  buf.push({ x, y, a, t });
  if (buf.length > INTERP_KEEP) buf.shift();
  if (buf.length === 1) { e.x = x; e.y = y; e.angle = a; }
}
function interpSample(e, renderT) {
  const buf = e.ib;
  if (!buf || !buf.length) return;
  if (buf.length === 1 || renderT <= buf[0].t) { const s = buf[0]; e.x = s.x; e.y = s.y; e.angle = s.a; return; }
  for (let i = buf.length - 1; i > 0; i--) {
    const a0 = buf[i - 1];
    if (renderT >= a0.t) {
      const a1 = buf[i], span = a1.t - a0.t;
      let f = span > 0 ? (renderT - a0.t) / span : 1;
      if (f > 1) f = 1;
      e.x = a0.x + (a1.x - a0.x) * f;
      e.y = a0.y + (a1.y - a0.y) * f;
      e.angle = a0.a + angDiff(a0.a, a1.a) * f;
      return;
    }
  }
}
const NET_SIM_FRAME_MS = 1000 / 60;
const NET_TRAFFIC_LEAD_MAX_MS = 200;
const NET_TRAFFIC_LEAD_EASE = 0.25;
const NET_TRAFFIC_STILL_SPEED = 0.05;
function netTrafficLeadFrames(stats) {
  const oneWayMs = stats.rtt === null ? 0 : stats.rtt / 2;
  return Math.min(NET_TRAFFIC_LEAD_MAX_MS, stats.interpDelay + oneWayMs) / NET_SIM_FRAME_MS;
}
function netTrafficCollider(car, leadFrames) {
  const velocityX = Math.cos(car.angle) * car.speed + car.kvx;
  const velocityY = Math.sin(car.angle) * car.speed + car.kvy;
  const collider = car.collider || (car.collider = { leadX: 0, leadY: 0 });
  const moving = Math.abs(velocityX) + Math.abs(velocityY) > NET_TRAFFIC_STILL_SPEED;
  collider.leadX += ((moving ? velocityX * leadFrames : 0) - collider.leadX) * NET_TRAFFIC_LEAD_EASE;
  collider.leadY += ((moving ? velocityY * leadFrames : 0) - collider.leadY) * NET_TRAFFIC_LEAD_EASE;
  collider.x = car.x + collider.leadX; collider.y = car.y + collider.leadY;
  collider.angle = car.angle; collider.speed = car.speed; collider.kvx = car.kvx; collider.kvy = car.kvy;
  collider.w = car.w; collider.h = car.h; collider.mass = car.mass || nominalVehicleMass(car);
  return collider;
}
const NET_TRAFFIC_DRAW_LEAD_NEAR = 220;
const NET_TRAFFIC_DRAW_LEAD_FAR = 420;
function netTrafficDrawLeadWeight(car, viewer) {
  const distance = Math.hypot(car.x - viewer.x, car.y - viewer.y);
  const fade = (NET_TRAFFIC_DRAW_LEAD_FAR - distance) / (NET_TRAFFIC_DRAW_LEAD_FAR - NET_TRAFFIC_DRAW_LEAD_NEAR);
  return Math.min(1, Math.max(0, fade));
}
function netLeadNearbyTraffic(trafficCars, leadFrames, viewer) {
  for (const car of trafficCars) {
    const collider = netTrafficCollider(car, leadFrames);
    const weight = netTrafficDrawLeadWeight(car, viewer);
    car.x += collider.leadX * weight;
    car.y += collider.leadY * weight;
  }
}
