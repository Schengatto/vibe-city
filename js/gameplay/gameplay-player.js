let healMsgCd = 0;
function updateHealPads() {
  if (healMsgCd > 0) healMsgCd--;
  if (player.car) return;
  for (const lm of landmarks) {
    if (lm.type !== 'hospital' || dist(player.x, player.y, lm.door.x, lm.door.y) >= 26) continue;
    if (player.health >= 100) return;
    if (cash >= 25) { cash -= 25; player.health = 100; updateHealth(); updateCash(); toast(t('heal.done')); sfx.coin(); }
    else if (healMsgCd === 0) { toast(t('heal.need')); healMsgCd = 150; }
    return;
  }
}

function nearGunshop() {
  if (player.car) return null;
  for (const lm of landmarks)
    if (lm.type === 'gunshop' && dist(player.x, player.y, lm.door.x, lm.door.y) < 46) return lm;
  return null;
}
function weaponKey(i) {
  if (!started) return;
  if (peaceMode()) return;
  if (atGarage()) return buyGarageService(i);
  if (authClient()) { net.weaponReq = i; return; }
  const w = WEAPONS[i];
  if (player.owned[i]) {
    if (player.weaponIdx !== i) { player.weaponIdx = i; updateWeapon(); pushEvent(player, 'shop.equipped', { icon: w.icon, weapon: w.k }); sfx.door(); }
    return;
  }
  if (nearGunshop()) {
    if (cash >= w.price) {
      cash -= w.price; player.owned[i] = true; player.weaponIdx = i; grantWeaponAmmo(player, i);
      updateCash(); updateWeapon();
      pushEvent(player, 'shop.bought', { weapon: w.k, price: w.price }); sfx.coin();
    } else { pushEvent(player, 'shop.tooPoor', { weapon: w.k, price: w.price }); sfx.err(); }
  } else { pushEvent(player, 'shop.locked', { weapon: w.k }); sfx.err(); }
}
function vestKey() {
  if (!started || peaceMode()) return;
  if (authClient()) { net.vestReq = true; return; }
  if (!MP) return;
  if (!nearGunshop()) { pushEvent(player, 'shop.vestLocked'); return; }
  if ((player.armor | 0) >= ARMOR_MAX) { pushEvent(player, 'shop.vestFull'); return; }
  if (cash < VEST_PRICE) { pushEvent(player, 'shop.vestTooPoor', { price: VEST_PRICE }); return; }
  cash -= VEST_PRICE; player.armor = ARMOR_MAX;
  pushEvent(player, 'shop.vestBought', { price: VEST_PRICE });
}

function commitCrime(amount, key) {
  if (!policeOn || downT > 0) return;
  const before = wanted;
  wantedHeat = clamp(wantedHeat + amount * TUNING.crimeHeatScale, 0, 5.99);
  crimeCd = 60 * 9;
  wanted = Math.floor(wantedHeat);
  updateStars();
  if (wanted !== before) gameEvents.emit('wanted:change', { from: before, to: wanted });
  if (wanted > before) { toast(key ? t(key) : t('wanted.level', { n: wanted })); flashSiren(); }
}
function flashSiren() { shake(6, 8); }

function updatePlayerFoot() {
  unstick(player, player.r, player.r);
  if (updateFallenPlayer()) return;
  const dx = (held('KeyD','ArrowRight') ? 1 : 0) - (held('KeyA','ArrowLeft') ? 1 : 0);
  const dy = (held('KeyS','ArrowDown')  ? 1 : 0) - (held('KeyW','ArrowUp')   ? 1 : 0);
  const sp = 2.6;
  let mvx = dx, mvy = dy;
  if (mvx && mvy) { mvx *= 0.707; mvy *= 0.707; }
  moveBox(player, mvx * sp, mvy * sp, player.r, player.r);
  player.moving = dx !== 0 || dy !== 0;
  if (player.moving) player.walk += 0.3; else player.walk = 0;
  player.aim = datan2(mouseWY() - player.y, mouseWX() - player.x);
  if (player.shootCd > 0) player.shootCd--;
  if (player.punchT > 0) player.punchT--;
  const w = WEAPONS[player.weaponIdx];
  if (!authClient() && !peaceMode() && (w.auto ? mDownL : mClicked) && player.shootCd === 0) pullTrigger(w);
  mClicked = false;
}
function pullTrigger(w) {
  (w.melee ? playerPunch : playerShoot)(w);
  player.shootCd = w.cd;
  if (MP) player.spawnProtT = 0;
  spendWeaponAmmo();
}
function playerShoot(w) {
  if (w.rocket) { playerFireRocket(w); return; }
  if (w.grenade) { playerThrowGrenade(w); return; }
  const lagTicks = lagMsToTicks(player.input && player.input.lagMs);
  for (let i = 0; i < (w.pellets || 1); i++) {
    const a = player.aim + rnd(-w.spread, w.spread);
    const bx = player.x + dcos(a) * 14, by = player.y + dsin(a) * 14;
    bullets.push({ x: bx, y: by, vx: dcos(a) * w.spd, vy: dsin(a) * w.spd,
                   life: w.life, fromPlayer: true, dmg: w.dmgCar, knock: w.knock, owner: player, pvp: w.pvp || 8, flame: w.fire, lagTicks });
  }
  spawnMuzzle(player.x + dcos(player.aim) * 14, player.y + dsin(player.aim) * 14, player.aim);
  shake(w.shake || 2, 3);
  (sfx[w.sfx] || sfx.shoot)();
  netShotFired(w);
}
function playerFireRocket(w) {
  const a = player.aim;
  const bx = player.x + dcos(a) * 16, by = player.y + dsin(a) * 16;
  rockets.push({ x: bx, y: by, vx: dcos(a) * (w.spd || 7), vy: dsin(a) * (w.spd || 7),
                 life: w.life || 120, src: player.car || player, owner: player });
  spawnMuzzle(bx, by, a);
  shake(w.shake || 6, 6);
  (sfx[w.sfx] || sfx.rocket)();
  netRocketFired({ x: player.x, y: player.y, turretA: a });
}
function playerThrowGrenade(w) {
  const a = player.aim, spd = w.spd || 7.5, life = w.life || 26, pw = w.pw || 0.72;
  const bx = player.x + dcos(a) * 16, by = player.y + dsin(a) * 16;
  rockets.push({ x: bx, y: by, vx: dcos(a) * spd, vy: dsin(a) * spd,
                 life, pw, grenade: true, src: player.car || player, owner: player });
  shake(w.shake || 4, 5);
  (sfx[w.sfx] || sfx.whoosh)();
  netRocketFired({ x: player.x, y: player.y, turretA: a, spd, life, pw, grenade: true });
}

const PUNCH_KILL = 3;
function playerPunch(w) {
  player.punchT = 10;
  netPunched();
  if (MP) { const puncher = player;
    for (const v of MP) {
      if (v === puncher || v.downT > 0 || v.car) continue;
      if (dist(puncher.x, puncher.y, v.x, v.y) < w.range &&
          Math.abs(angDiff(puncher.aim, datan2(v.y - puncher.y, v.x - puncher.x))) < 1.0) {
        const wasDown = v.downT > 0, vb = v.bounty | 0;
        asPlayer(v, () => hurtPlayer(12, puncher.aim));
        if (!wasDown && v.downT > 0) creditKill(puncher, v, vb);
        return;
      }
    }
  }
  let best = null, bd = w.range;
  for (const p of peds) {
    if (p.ko || p.dead) continue;
    const d = dist(player.x, player.y, p.x, p.y);
    if (d < bd && Math.abs(angDiff(player.aim, datan2(p.y - player.y, p.x - player.x))) < 1.0) { bd = d; best = p; }
  }
  if (best) { punchPed(best, w); return; }
  const fx = player.x + dcos(player.aim) * 18, fy = player.y + dsin(player.aim) * 18;
  for (const c of cars) {
    if (Math.abs(fx - c.x) < c.w / 2 + 4 && Math.abs(fy - c.y) < c.h / 2 + 6) {
      damageCar(c, w.dmgCar, player.aim); spawnSparks(fx, fy, 2); sfx.clank(hear(fx, fy, 700));
      return;
    }
  }
  sfx.whoosh();
}
function punchPed(p, w) {
  p.punches = (p.punches || 0) + 1;
  spawnBlood(p.x, p.y);
  sfx.punch();
  if (p.punches >= PUNCH_KILL) {
    knockPed(p, player.aim, w.knock);
    addScore(pedScore(p), p.x, p.y);
    gameEvents.emit('kill', { victimKind: victimKindOf(p) });
    if (p.role === 'cop') commitCrime(1.2, 'crime.punchCop');
    else if (p.role === 'soldier') markArmyHostile(player);
    else if (p.role !== 'robber') { cash += 3; commitCrime(0.6, 'crime.punchPed'); }
    return;
  }
  const a = datan2(p.y - player.y, p.x - player.x);
  p.dir = { x: dcos(a), y: dsin(a) };
  p.speed = 2.4; p.panic = 60; p.thinkCd = 20;
  pedSay(p, SAY_PANIC, '#c22822', true);
  if (p.role === 'cop') commitCrime(0.6, 'crime.hitCop');
  else if (p.role === 'soldier') markArmyHostile(player);
}
