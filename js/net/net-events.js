function netSend(m) {
  if (net.sock && net.sock.readyState === 1) { try { net.sock.send(JSON.stringify(m)); } catch (e) {} }
}
function netSendEvt(m) { if (netActive()) netSend(m); }
function carNetPayload(c) {
  return {
    cid: c.netId || null, x: c.x, y: c.y, an: c.angle, sp: c.speed, w: c.w, h: c.h, col: c.color,
    bike: !!c.isBike, tank: !!c.isTank, taxi: !!c.isTaxi, del: !!c.isDelivery,
    liv: c.livery || null, pol: !!c.wasPolice, hel: c.helmet || null,
    tur: c.isTank ? c.turretA : null, dn: c.dents || undefined,
  };
}
function netMyState() {
  const c = player.car;
  return {
    t: 's', x: player.x, y: player.y, a: player.aim, w: player.walk, m: player.moving,
    g: !WEAPONS[player.weaponIdx].melee, hp: player.health, dn: downT > 0,
    fa: playerIsFallen(player) ? player.fallAngle : undefined,
    st: { k: net.kills, d: net.deaths, c: cash, s: net.score, b: net.bounty },
    c: c ? carNetPayload(c) : null,
    pol: netCopPayloads(),
  };
}
function netCopPayloads() {
  let out = null;
  for (const c of cars) {
    if (c.role !== 'police') continue;
    if (!c.netId) c.netId = net.myId + '#c' + (net.copSeq++);
    (out || (out = [])).push({ cid: c.netId, x: Math.round(c.x), y: Math.round(c.y),
      an: c.angle, sp: c.speed, w: c.w, h: c.h, col: c.color, lp: c.lightPhase || 0, dn: c.dents || undefined });
  }
  return out;
}
function netAssignCarId(c) { if (netActive() && c && !c.netId) c.netId = net.myId + '#' + (net.carSeq++); }
function netAbandonCar(c) { if (netActive() && c && c.netId) netSendEvt({ t: 'park', car: carNetPayload(c) }); }
function netDestroyCar(c) { if (netActive() && c && c.netId) netSendEvt({ t: 'gone', cid: c.netId }); }
function netShotFired(w) {
  netSendEvt({ t: 'shot', x: player.x, y: player.y, a: player.aim, n: w.pellets || 1,
               sp: w.spread, spd: w.spd, life: w.life, dmg: w.dmgCar, pdmg: w.pvp || 8, fk: w.fire ? 1 : 0 });
}
function netPunched() { netSendEvt({ t: 'punch', x: player.x, y: player.y, a: player.aim }); }
function netRocketFired(c) { netSendEvt({ t: 'rocket', x: c.x, y: c.y, a: c.turretA, spd: c.spd, life: c.life, pw: c.pw, gr: c.grenade ? 1 : 0 }); }

function netApplyRemote(id, m) {
  const g = net.players.get(id);
  if (!g) return;
  if (m.t === 's') {
    g.tx = m.x; g.ty = m.y; g.aim = m.a; g.walk = m.w || 0; g.moving = !!m.m;
    g.gun = !!m.g; g.hp = m.hp; g.down = !!m.dn; g.fallAngle = m.fa;
    if (m.st) g.stats = m.st;
    if (m.c) {
      if (!g.car) g.car = { role: 'traffic', driver: 'net', speed: 0, gear: 1,
                            kvx: 0, kvy: 0, lightPhase: 0, x: m.c.x, y: m.c.y, angle: m.c.an, tx: null };
      const c = g.car;
      if (c.tx == null || dist(c.x, c.y, m.c.x, m.c.y) > 280) { c.x = m.c.x; c.y = m.c.y; c.angle = m.c.an; }
      c.tx = m.c.x; c.ty = m.c.y; c.ta = m.c.an; c.speed = m.c.sp;
      c.w = m.c.w; c.h = m.c.h; c.colH = vehicleColH(m.c.bike, m.c.h); c.color = m.c.col;
      c.isBike = m.c.bike; c.isTank = m.c.tank; c.isTaxi = m.c.taxi; c.isDelivery = m.c.del;
      c.livery = m.c.liv || null; c.wasPolice = m.c.pol; c.dents = m.c.dn || 0;
      c.helmet = m.c.hel || '#2a2a2e'; c.riderShirt = g.shirt;
      if (m.c.tur != null) c.turretA = m.c.tur;
      if (m.c.cid != null) { c.netId = m.c.cid; net.looseCars.delete(m.c.cid); }
    } else g.car = null;
    netApplyCops(id, m.pol);
  }
  else if (m.t === 'park') netParkCar(id, m.car);
  else if (m.t === 'gone') net.looseCars.delete(m.cid);
  else if (m.t === 'shot') netSpawnShot(id, m);
  else if (m.t === 'punch') netPunchAt(id, m);
  else if (m.t === 'rocket') netSpawnRocket(id, m);
}
function netParkCar(owner, p) {
  if (!p || p.cid == null) return;
  let c = net.looseCars.get(p.cid);
  if (!c) { c = { netId: p.cid, role: 'parked', driver: null, speed: 0, gear: 1, lightPhase: 0, kvx: 0, kvy: 0 }; net.looseCars.set(p.cid, c); }
  c.owner = owner;
  c.x = p.x; c.y = p.y; c.angle = p.an; c.speed = p.sp || 0;
  c.w = p.w; c.h = p.h; c.colH = vehicleColH(p.bike, p.h); c.color = p.col;
  c.isBike = p.bike; c.isTank = p.tank; c.isTaxi = p.taxi; c.isDelivery = p.del;
  c.livery = p.liv || null; c.wasPolice = p.pol; c.dents = p.dn || 0;
  c.helmet = p.hel || '#2a2a2e';
  if (p.tur != null) c.turretA = p.tur;
}
function netApplyCops(owner, list) {
  const seen = list ? new Set(list.map(p => p.cid)) : null;
  if (list) for (const p of list) {
    let c = net.remoteCops.get(p.cid);
    if (!c) {
      c = { netId: p.cid, owner, role: 'police', driver: 'net', wasPolice: true, mass: 1.6,
            colH: 13, gear: 1, kvx: 0, kvy: 0, lightPhase: p.lp || 0,
            x: p.x, y: p.y, angle: p.an, tx: p.x, ty: p.y, ta: p.an };
      net.remoteCops.set(p.cid, c);
    } else if (dist(c.x, c.y, p.x, p.y) > 280) { c.x = p.x; c.y = p.y; c.angle = p.an; }
    c.tx = p.x; c.ty = p.y; c.ta = p.an; c.speed = p.sp;
    c.w = p.w; c.h = p.h; c.color = p.col; c.dents = p.dn || 0;
  }
  for (const [cid, c] of net.remoteCops) if (c.owner === owner && (!seen || !seen.has(cid))) net.remoteCops.delete(cid);
}
function netNearestRivalCar(x, y) {
  if (!net.authoritative) return null;
  const rivalCars = [];
  for (const g of net.players.values()) if (g.car && !g.down) rivalCars.push(g.car);
  return nearestEnterableCar(rivalCars, x, y, CAR_ENTER_RADIUS);
}
function netSolidCars(out) {
  for (const g of net.players.values()) if (g.car && !g.down) out.push(g.car);
  for (const c of net.looseCars.values()) out.push(c);
  for (const c of net.remoteCops.values()) out.push(c);
  if (net.authoritative) {
    const leadFrames = netTrafficLeadFrames(net.stats);
    for (const c of net.wcars.values()) out.push(netTrafficCollider(c, leadFrames));
  }
  return out;
}
function netDropCarsOf(id) {
  for (const [cid, c] of net.looseCars) if (c.owner === id) net.looseCars.delete(cid);
  for (const [cid, c] of net.remoteCops) if (c.owner === id) net.remoteCops.delete(cid);
}
function netSpawnShot(id, m) {
  if (!started) return;
  for (let i = 0; i < (m.n || 1); i++) {
    const a = m.a + rnd(-(m.sp || 0), m.sp || 0);
    bullets.push({ x: m.x + Math.cos(a) * 14, y: m.y + Math.sin(a) * 14,
                   vx: Math.cos(a) * (m.spd || 12), vy: Math.sin(a) * (m.spd || 12),
                   life: m.life || 50, fromPlayer: false, fromNet: id, dmg: m.dmg, pdmg: m.pdmg, flame: !!m.fk });
  }
  spawnMuzzle(m.x + Math.cos(m.a) * 14, m.y + Math.sin(m.a) * 14, m.a);
  const h = hear(m.x, m.y, 850); if (h) { if (m.fk) sfx.whoosh(); else sfx.copShoot(h); }
}
function netPunchAt(id, m) {
  const g = net.players.get(id);
  if (g) g.punchT = 10;
  if (!started || player.car || downT > 0) return;
  if (dist(m.x, m.y, player.x, player.y) < 40 &&
      Math.abs(angDiff(m.a, Math.atan2(player.y - m.y, player.x - m.x))) < 1.1) {
    netRegisterHit(id);
    hurtPlayer(12, m.a);
    sfx.punch();
  }
}
function netSpawnRocket(id, m) {
  if (!started) return;
  const spd = m.spd || 6.5, life = m.life || 120;
  rockets.push({ x: m.x + Math.cos(m.a) * 44, y: m.y + Math.sin(m.a) * 44,
                 vx: Math.cos(m.a) * spd, vy: Math.sin(m.a) * spd, life, pw: m.pw, grenade: !!m.gr, src: null, fromNet: id });
  const h = hear(m.x, m.y, 1000); if (h) { if (m.gr) sfx.whoosh(); else sfx.rocket(); }
}

function netRegisterHit(id) { net.lastHitBy = id; net.lastHitT = frame; }
function netReportDown(kind) {
  if (!netActive()) return;
  if (kind === 'dead' || kind === 'busted') { net.streak = 0; net.bounty = 0; updateBountyHud(0); }
  if (kind !== 'dead') return;
  net.deaths++;
  if (net.lastHitBy != null && frame - net.lastHitT < 60 * 6) {
    netSend({ t: 'kill', to: net.lastHitBy });
    const g = net.players.get(net.lastHitBy);
    if (g) toast(t('pvp.down', { name: g.name }));
  }
  net.lastHitBy = null;
}
function netScoreKill(victimId) {
  net.kills++;
  net.streak++;
  net.score += KILL_POINTS;
  const nb = bountyForStreak(net.streak);
  if (nb > net.bounty) toast(t('pvp.onYou', { n: nb }));
  net.bounty = nb; updateBountyHud(nb);
  const g = net.players.get(victimId);
  cash += 25; updateCash();
  toast(t('pvp.killedCash', { name: g ? g.name : t('pvp.rival') }));
  sfx.coin();
}
