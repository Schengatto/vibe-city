function netGhostPunchEdge(ghost, punching) {
  if (punching && !ghost.punching) ghost.punchT = 10;
  ghost.punching = !!punching;
}
function netWorldBulletsFrom(bul, myId) {
  const worldBullets = [];
  for (const b of bul) {
    if (b.o != null && b.o === myId && !b.cg) continue;
    const bullet = { x: b.x, y: b.y, vx: Math.cos(b.a) * 12, vy: Math.sin(b.a) * 12, hostile: b.hostile, flame: !!b.fl };
    if (b.o != null) bullet.fromPlayer = true;
    worldBullets.push(bullet);
  }
  return worldBullets;
}
function netPredictFire() {
  if (!net.authoritative || downT > 0 || playerIsFallen(player) || peaceMode()) return;
  const w = WEAPONS[player.weaponIdx];
  if (!w || !riderCanShoot(player.car, w) || w.rocket || w.grenade || player.shootCd > 0) return;
  if (!(w.auto ? mDownL : mClicked)) return;
  player.shootCd = w.cd;
  if (w.melee) { player.punchT = 10; return; }
  const aim = Math.atan2(mouseWY() - player.y, mouseWX() - player.x);
  for (let i = 0; i < (w.pellets || 1); i++) {
    const a = aim + fxRnd(-w.spread, w.spread);
    net.predBullets.push({ x: player.x + Math.cos(a) * 14, y: player.y + Math.sin(a) * 14,
                           vx: Math.cos(a) * w.spd, vy: Math.sin(a) * w.spd, life: w.life, fromPlayer: true, flame: w.fire });
  }
  spawnMuzzle(player.x + Math.cos(aim) * 14, player.y + Math.sin(aim) * 14, aim);
  (sfx[w.sfx] || sfx.shoot)();
  netPredictedShotPush(net.predictedShots, performance.now());
}
function netStepPredictedBullets() {
  const predicted = net.predBullets;
  for (let i = predicted.length - 1; i >= 0; i--) {
    const b = predicted[i];
    b.x += b.vx; b.y += b.vy; b.life--;
    if (b.life <= 0 || solidTile(Math.floor(b.x / T), Math.floor(b.y / T))) predicted.splice(i, 1);
  }
}
function netApplyFx(e) {
  if (e.k === 0) {
    if (e.o != null && e.o === net.myId && netPredictedShotConsume(net.predictedShots, performance.now())) return;
    spawnMuzzle(e.x, e.y, e.a); const h = hear(e.x, e.y, 850); if (h) sfx.copShoot(h);
  }
  else if (e.k === 1) spawnBlood(e.x, e.y);
  else if (e.k === 2) spawnSparks(e.x, e.y, e.n || 3);
  else if (e.k === 3) { spawnExplosion(e.x, e.y); const h = hear(e.x, e.y, 1100); if (h) sfx.boom(); }
  else if (e.k === 4) sfx.horn(hear(e.x, e.y, 850), { hornF: e.f, hornKind: e.h });
}

function netInterpWorld() {
  const stats = net.stats;
  stats.interpDelay = netInterpDelayStep(stats.interpDelay, netInterpDelayTarget(stats.snapshotWindow));
  const renderT = performance.now() - stats.interpDelay;
  for (const c of net.wcars.values()) interpSample(c, renderT);
  if (net.authoritative) netLeadNearbyTraffic(net.wcars.values(), netTrafficLeadFrames(stats), player);
  for (const p of net.wpeds.values()) interpSample(p, renderT);
  for (const g of net.players.values()) {
    if (g.punchT > 0) g.punchT--;
    if (g.car) { interpSample(g.car, renderT); g.x = g.car.x; g.y = g.car.y; }
    else { interpSample(g, renderT); if (g.moving) g.walk += 0.3; }
  }
  for (const k of coins) { k.spin += 0.13; k.bob += 0.08; }
  for (const b of net.wbullets) { b.x += b.vx; b.y += b.vy; }
  for (const r of net.wrockets) { r.x += r.vx; r.y += r.vy; }
}

function netRebuildArrays() {
  cars.length = 0;
  for (const c of net.wcars.values()) cars.push(c);
  if (player.car) cars.push(player.car);
  peds.length = 0;
  for (const p of net.wpeds.values()) peds.push(p);
  bullets.length = 0; for (const b of net.wbullets) bullets.push(b);
  for (const b of net.predBullets) bullets.push(b);
  rockets.length = 0; for (const r of net.wrockets) rockets.push(r);
}

function netReconcileMe() {
  const me = net.snap && net.snap.me;
  if (!me) return;
  if (player.health !== me.hp) { player.health = me.hp; updateHealth(); }
  if (cash !== me.cash) { cash = me.cash; updateCash(); }
  if (me.wp != null && player.weaponIdx !== me.wp) { player.weaponIdx = me.wp; updateWeapon(); }
  if (Array.isArray(me.own)) player.owned = me.own.slice();
  if (Array.isArray(me.am)) { const ammoChanged = me.am[player.weaponIdx] !== player.ammo[player.weaponIdx]; player.ammo = me.am.slice(); if (ammoChanged) updateWeapon(); }
  if (me.ar != null && player.armor !== me.ar) { player.armor = me.ar; updateHealth(); }
  if (me.sp != null) player.spawnProtT = me.sp;
  if (me.wanted != null && me.wanted !== wanted) { wanted = me.wanted; updateStars(); }
  if (me.k != null) net.kills = me.k;
  if (me.d != null) net.deaths = me.d;
  if (me.sco != null) net.score = me.sco;
  if (me.stk != null) net.streak = me.stk;
  if (me.bty != null) { net.bounty = me.bty | 0; updateBountyHud(net.bounty); }
  if (me.car && !player.car) { player.car = netMakePlayerCar(me.car); }
  else if (!me.car && player.car) { player.car = null; engineGain(0); }
  else if (me.car && player.car) { player.car.sirenOn = me.car.siren; player.car.dents = me.car.dn || 0; netApplyCarEquipment(player.car, me.car); if (me.car.tur != null) player.car.turretA = me.car.tur; }
  const bm = $('#bigMsg');
  if (me.down) {
    downT = me.dt || 1;
    if (bm) {
      bm.classList.remove('hidden'); bm.classList.toggle('busted', me.dk === 'busted');
      const bt = $('#bigTitle'); if (bt) bt.textContent = t(me.dk === 'busted' ? 'big.busted' : 'big.dead');
      const c = $('#bigCount'); if (c) c.textContent = Math.max(1, Math.ceil(downT / 60));
    }
  } else {
    if (downT > 0 && bm) bm.classList.add('hidden');
    downT = 0;
  }
  netReconcileFall(me);
  const tx = me.car ? me.car.x : me.x, ty = me.car ? me.car.y : me.y;
  if (dist(player.x, player.y, tx, ty) > 300) {
    player.x = tx; player.y = ty;
    if (player.car) { player.car.x = tx; player.car.y = ty; }
  }
}

function netReconcileFall(me) {
  const fallT = me.fl | 0;
  if (fallT > 0 && !playerIsFallen(player)) { player.x = me.x; player.y = me.y; }
  player.fallT = fallT; player.fallAngle = me.fa || 0;
}

function netSendInput() {
  const ax = (held('KeyD', 'ArrowRight') ? 1 : 0) - (held('KeyA', 'ArrowLeft') ? 1 : 0);
  const ay = (held('KeyS', 'ArrowDown') ? 1 : 0) - (held('KeyW', 'ArrowUp') ? 1 : 0);
  const aim = Math.atan2(mouseWY() - player.y, mouseWX() - player.x);
  let b = 0;
  if (mDownL) b |= 1;
  if (net.firePending) { b |= 2; net.firePending = false; }
  if (net.enterEdge) { b |= 4; net.enterEdge = false; }
  if (net.hornEdge) { b |= 8; net.hornEdge = false; }
  if (net.bikeFallReq) { b |= 16; net.bikeFallReq = false; }
  const cmd = { t: 'i', seq: ++net.inSeq, ax, ay, aim: Math.round(aim * 256) / 256, b,
                px: Math.round(player.x), py: Math.round(player.y),
                lg: netLagCompMs(net.stats) };
  const c = player.car;
  if (c) { cmd.cx = Math.round(c.x); cmd.cy = Math.round(c.y);
           cmd.ca = Math.round(c.angle * 256) / 256; cmd.csp = Math.round(c.speed * 100) / 100; }
  if (typeof touchDrive !== 'undefined' && touchDrive.active) cmd.drive = { active: true, angle: touchDrive.angle };
  if (net.weaponReq != null) { cmd.w = net.weaponReq; net.weaponReq = null; }
  if (net.vestReq) { cmd.v = 1; net.vestReq = false; }
  if (net.oilReq) { cmd.oil = 1; net.oilReq = false; }
  if (Number.isFinite(net.snapshotAckTick)) cmd.sa = net.snapshotAckTick;
  const vr = Math.round(Math.max(vw, vh) * 0.5 + 250);
  if (vr !== net.lastVR) { cmd.vr = vr; net.lastVR = vr; }
  netStatsOnInputSent(net.stats, cmd.seq, performance.now());
  if (simHostActive()) simHostSendInput(cmd);
  else if (!rtcGuestSendInput(cmd)) netSend(cmd);
}

function updateNetClient() {
  applyTouchInput();
  if (mClicked) net.firePending = true;
  netPredictFire();
  updateTrainKinematics(netTrainClock());
  netInterpWorld();
  netStepPredictedBullets();
  netRebuildArrays();
  netReconcileMe();
  if (downT === 0) {
    player.aim = Math.atan2(mouseWY() - player.y, mouseWX() - player.x);
    skidLocalCarOnSlicks();
    if (player.car) updateDrive(player.car); else updatePlayerFoot();
    resolveRemoteCarCollisions();
  }
  if (frame % 2 === 0) netSendInput();
  netUpdateWater();
  updateParts();
  if (wanted > 0 && frame % 26 === 0) sfx.siren((frame / 26) % 2 < 1);
  if (playerSirenOn(player.car) && frame % 24 === 0) sfx.emergency(player.car.livery === 'ambulance', (frame / 24) % 2 < 1);
  updateCamera();
  frame++;
  if (frame % 30 === 0 && ladderEl && !ladderEl.classList.contains('hidden')) renderLadder();
}
