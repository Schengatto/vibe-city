function drawHealPads() {
  for (const lm of landmarks) {
    if (lm.type !== 'hospital') continue;
    const x = lm.door.x - camX, y = lm.door.y - camY;
    if (x < -40 || y < -40 || x > vw + 40 || y > vh + 40) continue;
    const pr = 14 + Math.sin(frame * 0.1) * 2;
    ctx.fillStyle = 'rgba(240,244,248,.85)'; ctx.beginPath(); ctx.arc(x, y, pr, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(210,52,52,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, pr + 4, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#d23434'; ctx.fillRect(x - 2.5, y - 8, 5, 16); ctx.fillRect(x - 8, y - 2.5, 16, 5);
  }
}
function drawGunPads() {
  for (const lm of landmarks) {
    if (lm.type !== 'gunshop') continue;
    const x = lm.door.x - camX, y = lm.door.y - camY;
    if (x < -40 || y < -40 || x > vw + 40 || y > vh + 40) continue;
    const pr = 14 + Math.sin(frame * 0.1) * 2;
    ctx.fillStyle = 'rgba(30,32,40,.85)'; ctx.beginPath(); ctx.arc(x, y, pr, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,58,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, pr + 4, 0, TAU); ctx.stroke();
    ctx.font = '14px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🔫', x, y + 1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
}
function drawGunshopMenu() {
  if (peaceMode()) return;
  if (!nearGunshop()) return;
  ctx.font = 'bold 14px Trebuchet MS';
  const title = t(usingTouch ? 'shop.titleTouch' : 'shop.titleKb');
  const rows = WEAPONS.map((w, i) => `${i + 1} · ${w.icon} ${wName(w)} — ` +
    (player.owned[i] ? t(i === player.weaponIdx ? 'shop.inUse' : 'shop.owned') : `$${w.price}`));
  const vestWorn = (player.armor || 0) >= ARMOR_MAX;
  if (netActive()) rows.push(`${WEAPONS.length + 1} · 🦺 ${t('shop.vest')} — ` + (vestWorn ? t('shop.vestWorn') : `$${VEST_PRICE}`));
  let wmax = ctx.measureText(title).width;
  for (const r of rows) wmax = Math.max(wmax, ctx.measureText(r).width);
  const bw = wmax + 36, bh = 40 + rows.length * 22 + 8, bx = vw / 2 - bw / 2;
  const by = Math.min(Math.max(96, hudBandBottom() + 8), Math.max(8, vh - bh - 8));
  ctx.fillStyle = 'rgba(10,12,18,.82)'; roundRect(bx, by, bw, bh, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,58,.55)'; ctx.lineWidth = 2; roundRect(bx, by, bw, bh, 12); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23a'; ctx.fillText(title, vw / 2, by + 24);
  ctx.textAlign = 'left';
  for (let i = 0; i < rows.length; i++) {
    if (i === WEAPONS.length) ctx.fillStyle = vestWorn ? '#5ee06a' : (cash >= VEST_PRICE ? '#ffd23a' : '#8a8f9a');
    else ctx.fillStyle = player.owned[i] ? (i === player.weaponIdx ? '#5ee06a' : '#dfe4ec')
                       : (cash >= WEAPONS[i].price ? '#ffd23a' : '#8a8f9a');
    ctx.fillText(rows[i], bx + 18, by + 48 + i * 22);
  }
}
function drawTaxiGuide() {
  if (!taxiActive()) return;
  const msg = taxi.phase !== 'ride' ? null
            : taxi.timer > 0 ? t('taxi.boxTip', { pay: taxi.pay, s: Math.ceil(taxi.timer / 60) })
                             : t('taxi.boxNoTip', { pay: taxi.pay });
  drawGuide(taxiTarget(), taxi.phase === 'pickup' ? '#ffd23a' : '#5ee06a', msg);
}
function drawPizzaGuide() {
  if (!pizzaActive()) return;
  const msg = pizza.phase !== 'deliver' ? null
            : pizza.timer > 0 ? t('pizza.boxTip', { pay: pizza.pay, s: Math.ceil(pizza.timer / 60) })
                              : t('pizza.boxNoTip', { pay: pizza.pay });
  drawGuide(pizzaTarget(), pizza.phase === 'pickup' ? '#ff8a3a' : '#ff5a5a', msg);
}
function drawFires() {
  for (const f of fires) {
    const x = f.x - camX, y = f.y - camY;
    if (x < -80 || y < -80 || x > vw + 80 || y > vh + 80) continue;
    const k = clamp(f.hp / (f.hp0 || 140), 0.3, 1);
    ctx.fillStyle = 'rgba(20,16,14,.55)'; ctx.beginPath(); ctx.arc(x, y, f.r + 6, 0, TAU); ctx.fill();
    for (let i = 0; i < 4; i++) {
      const fx = x + Math.cos(f.seed + i * 1.7) * 11, fy = y + Math.sin(f.seed + i * 2.3) * 8;
      const fl = (Math.sin(frame * 0.31 + i * 1.9) + 1.6) * 3 * k;
      ctx.fillStyle = 'rgba(255,90,42,.85)';  ctx.beginPath(); ctx.arc(fx, fy, 8 * k + fl, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,138,42,.9)';  ctx.beginPath(); ctx.arc(fx, fy + 1, 5.5 * k + fl * 0.6, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,210,58,.95)'; ctx.beginPath(); ctx.arc(fx, fy + 2, 3 * k + fl * 0.35, 0, TAU); ctx.fill();
    }
    if (firejob.site === f) {
      const bw = 44, bx = x - bw / 2, by = y - f.r - 18;
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
      ctx.fillStyle = '#ff8a2a'; ctx.fillRect(bx, by, bw * clamp(f.hp / (f.hp0 || 140), 0, 1), 5);
    }
  }
}
function drawWater() {
  for (const w of water) {
    ctx.globalAlpha = clamp(w.life / 18, 0.25, 0.85);
    ctx.fillStyle = '#5ab8ff'; ctx.beginPath(); ctx.arc(w.x - camX, w.y - camY, 2.6, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawFireGuide() {
  if (!firejobActive()) return;
  drawGuide(firejob.site, '#ff8a2a', t('fire.box', { pay: firejob.pay, s: Math.ceil(firejob.timer / 60) }));
}
function drawRescueGuide() {
  if (!rescueActive()) return;
  const msg = rescue.phase !== 'deliver' ? null
            : rescue.timer > 0 ? t('rescue.boxTip', { pay: rescue.pay, s: Math.ceil(rescue.timer / 60) })
                               : t('rescue.boxNoTip', { pay: rescue.pay });
  const condition = msg && rescue.fragility > 0 ? ' · ' + t('rescue.condition', { hp: Math.max(0, Math.ceil(rescue.condition)) }) : '';
  drawGuide(rescueTarget(), rescue.phase === 'pickup' ? '#ff6a6a' : '#6ad0ff', msg && msg + condition);
}
function drawPatrolGuide() {
  if (needsPatrolCar(player.car, inPatrolShiftRun())) { drawGuide(patrolCarGuideTarget(cars, landmarks, player.x, player.y), '#4a8aff', t('patrol.findCar')); return; }
  if (!patrolActive()) return;
  const msg = patrol.timer > 0 ? t('patrol.box', { pay: patrol.pay, s: Math.ceil(patrol.timer / 60) }) : t('patrol.boxLate', { pay: patrol.pay });
  drawGuide(nearestPatrolTarget(), '#4a8aff', msg);
}
let missionLineFrameText = '';
function queueMissionLine(text) { missionLineFrameText = text || ''; }
function drawGuide(tgt, col, msg) {
  if (!tgt) return;
  const pxs = player.x - camX, pys = player.y - camY;
  const a = Math.atan2(tgt.y - player.y, tgt.x - player.x);
  const d = dist(player.x, player.y, tgt.x, tgt.y);
  const or = 46 + Math.sin(frame * 0.15) * 3;
  const ax = pxs + Math.cos(a) * or, ay = pys + Math.sin(a) * or;
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
  ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, -8); ctx.lineTo(-3, 0); ctx.lineTo(-7, 8); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.font = 'bold 11px Trebuchet MS'; ctx.textAlign = 'center';
  const txt = t('hud.meters', { d: Math.round(d / 10) });
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(txt, ax + 1, ay + 21);
  ctx.fillStyle = '#fff'; ctx.fillText(txt, ax, ay + 20);
  ctx.textAlign = 'left';
  const bx = tgt.x - camX, by = tgt.y - camY;
  if (bx > -60 && by > -60 && bx < vw + 60 && by < vh + 60) {
    const pr = 26 + Math.sin(frame * 0.12) * 6;
    ctx.strokeStyle = col; ctx.globalAlpha = 0.8; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(bx, by, pr, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.15; ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(bx, by, pr, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
  queueMissionLine(msg);
}
function drawPlayerArrows() {
  if (!netActive()) return;
  const pxs = player.x - camX, pys = player.y - camY;
  for (const g of net.players.values()) {
    if (g.down) continue;
    const d = dist(player.x, player.y, g.x, g.y);
    if (d < 30) continue;
    const a = Math.atan2(g.y - player.y, g.x - player.x);
    const or = 46 + Math.sin(frame * 0.15) * 3;
    const ax = pxs + Math.cos(a) * or, ay = pys + Math.sin(a) * or;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
    ctx.fillStyle = g.shirt; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, -8); ctx.lineTo(-3, 0); ctx.lineTo(-7, 8); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.font = 'bold 11px Trebuchet MS'; ctx.textAlign = 'center';
    const txt = t('hud.meters', { d: Math.round(d / 10) });
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(txt, ax + 1, ay + 21);
    ctx.fillStyle = '#fff'; ctx.fillText(txt, ax, ay + 20);
    ctx.textAlign = 'left';
  }
}
