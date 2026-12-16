function netApplyCar(c, cp) {
  c.speed = cp.sp;
  c.w = cp.w; c.h = cp.h; c.color = cp.col; c.role = cp.role;
  c.isBike = cp.bike; c.isTank = cp.tank; c.isTaxi = cp.taxi; c.isDelivery = cp.del;
  c.livery = cp.liv || null; c.wasPolice = cp.pol; c.helmet = cp.hel || '#2a2a2e'; c.dents = cp.dn || 0;
  if (cp.tur != null) c.turretA = cp.tur;
  c.sirenOn = cp.siren; c.lightPhase = cp.lp || 0; c.burning = cp.burn; c.smoking = cp.smk;
}
function netMakeWorldCar(cp) {
  const c = { netId: cp.id, driver: 'net', colH: vehicleColH(cp.bike, cp.h), gear: 1,
              kvx: 0, kvy: 0, x: cp.x, y: cp.y, angle: cp.an };
  netApplyCar(c, cp); interpFeed(c, cp.x, cp.y, cp.an);
  return c;
}
function netMakePlayerCar(cp) {
  const c = netMakeWorldCar(cp);
  c.driver = 'player'; c.speed = 0; c.gear = 1;
  c.top = cp.top || 4; c.accel = cp.acc || 0.08; c.mass = cp.mass || 1; c.gears = cp.gears || 4;
  netApplyCarEquipment(c, cp);
  return c;
}
function netApplyCarEquipment(car, payload) {
  car.oil = payload.oil | 0;
  car.gunAmmo = payload.ga | 0;
}

const TRAIN_CLOCK_SNAP = 30, TRAIN_CLOCK_DEADBAND = 2;
function netSlewTrainOffset() {
  const gap = net.trainOffsetTarget - net.trainOffset;
  const step = Math.min(Math.abs(gap), Math.max(0, frame - net.trainSlewFrame));
  net.trainOffset += Math.sign(gap) * step;
  net.trainSlewFrame = frame;
}
function netNoteTrainTick(m) {
  if (!Number.isFinite(m.tick)) return;
  const target = m.tick - frame;
  if (net.trainOffset !== null) netSlewTrainOffset();
  const error = net.trainOffset === null ? Infinity : Math.abs(target - net.trainOffset);
  if (error > TRAIN_CLOCK_SNAP) { net.trainOffset = target; net.trainSlewFrame = frame; }
  net.trainOffsetTarget = error > TRAIN_CLOCK_DEADBAND ? target : net.trainOffset;
}
function netTrainClock() {
  if (net.trainOffset === null) return frame;
  netSlewTrainOffset();
  return frame + net.trainOffset;
}
function netApplyWorldEvents(fx, ev) {
  if (fx) for (const e of fx) netApplyFx(e);
  if (Array.isArray(ev)) for (const event of ev) {
    const txt = evText(event); toast(txt);
    if (txt[0] === '💀' || txt[0] === '🎯') sfx.coin();
  }
}
function netResetSnapshotBaseline() {
  net.lastSnapTick = -1;
  net.snapshotRing.clear();
  net.snapshotAckTick = null;
}
function netResolveSnapshot(m) {
  const { state, fx, ev } = snapshotDeltaSplitEvents(m);
  if (m.base === undefined) {
    snapshotDeltaRemember(net.snapshotRing, state);
    if (Number.isFinite(m.tick)) net.snapshotAckTick = m.tick;
    return m;
  }
  const result = snapshotDeltaApply(net.snapshotRing.get(m.base), state);
  if (!result) {
    net.snapshotRing.clear();
    net.snapshotAckTick = null;
    return null;
  }
  snapshotDeltaRemember(net.snapshotRing, result);
  net.snapshotAckTick = result.tick;
  return snapshotDeltaWithEvents(result, fx, ev);
}
function netOnSnapshot(m) {
  if (!rtcFreshSnapshot(net.lastSnapTick, m.tick)) { netApplyWorldEvents(m.fx, m.me && m.me.ev); return; }
  if (Number.isFinite(m.tick)) net.lastSnapTick = m.tick;
  const resolved = netResolveSnapshot(m);
  if (!resolved) { netApplyWorldEvents(m.fx, m.me && m.me.ev); return; }
  m = resolved;
  net.snap = m;
  netNoteTrainTick(m);
  netStatsOnSnapshot(net.stats, m, performance.now());
  const seen = new Set();
  for (const cp of m.cars) {
    seen.add(cp.id);
    let c = net.wcars.get(cp.id);
    if (!c) { c = netMakeWorldCar(cp); net.wcars.set(cp.id, c); }
    else { netApplyCar(c, cp); interpFeed(c, cp.x, cp.y, cp.an); }
  }
  for (const id of net.wcars.keys()) if (!seen.has(id)) net.wcars.delete(id);
  const seenP = new Set();
  for (const pp of m.peds) {
    seenP.add(pp.id);
    let p = net.wpeds.get(pp.id);
    if (!p) { p = { netId: pp.id }; net.wpeds.set(pp.id, p); }
    p.facing = pp.f; p.walk = pp.wk; p.role = pp.role; p.ko = pp.ko;
    p.shirt = pp.sh; p.skin = pp.sk; p.hair = pp.ha;
    p.copDress = pp.dr === 1; p.soldierDress = pp.dr === 2; p.armed = !!pp.ar;
    interpFeed(p, pp.x, pp.y, pp.f);
  }
  for (const id of net.wpeds.keys()) if (!seenP.has(id)) net.wpeds.delete(id);
  net.wbullets = netWorldBulletsFrom(m.bul, net.myId);
  net.wrockets = m.rkt.map(r => ({ x: r.x, y: r.y, vx: Math.cos(r.a) * 6.5, vy: Math.sin(r.a) * 6.5, grenade: !!r.gr }));
  coins.length = 0; for (const k of m.coins) coins.push({ x: k.x, y: k.y, val: k.v, spin: fxRnd(0, TAU), bob: fxRnd(0, TAU) });
  crates.length = 0; for (const c of m.crates || []) crates.push({ x: c.x, y: c.y, k: c.k });
  oilSlicks.length = 0; for (const o of m.oils || []) oilSlicks.push({ id: o.id, x: o.x, y: o.y, life: OIL_SLICK.life, ownerCar: null, graceT: o.g | 0 });
  fires.length = 0; for (const f of m.fires) fires.push({ x: f.x, y: f.y, r: 20, hp: 100 });
  netApplyWorldEvents(m.fx, m.me && m.me.ev);
  for (const pv of m.players) {
    let g = net.players.get(pv.id);
    if (!g) { g = makeGhost(pv.id, pv.name, pv.sh); net.players.set(pv.id, g); }
    g.seen = true; g.name = pv.name; g.shirtIdx = pv.sh; g.shirt = NET_SHIRTS[pv.sh % NET_SHIRTS.length];
    g.aim = pv.aim; g.walk = pv.wk; g.moving = pv.mov; g.sprayAngle = pv.spr;
    g.gun = pv.gun; g.hp = pv.hp; g.down = pv.down; g.spawnProt = !!pv.sp; g.fallAngle = pv.fa; netGhostPunchEdge(g, pv.punch);
    if (pv.car) {
      if (!g.car) g.car = netMakeWorldCar(pv.car);
      else { netApplyCar(g.car, pv.car); interpFeed(g.car, pv.car.x, pv.car.y, pv.car.an); }
      g.car.riderShirt = g.shirt;
    } else { g.car = null; interpFeed(g, pv.x, pv.y, pv.aim); }
  }
  if (Array.isArray(m.sc)) for (const s of m.sc) {
    if (s.id === net.myId) { net.kills = s.k; net.deaths = s.d; }
    else { const g = net.players.get(s.id); if (g) g.stats = { k: s.k, d: s.d, c: s.c, s: s.s | 0, b: s.b | 0 }; }
  }
}
