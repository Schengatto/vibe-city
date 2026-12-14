function drawBullets() {
  for (const b of bullets) {
    const x = b.x - camX, y = b.y - camY;
    if (b.flame) {
      const k = clamp((b.life || 0) / 8, 0, 1), r = 4 + (1 - k) * 7;
      ctx.globalAlpha = 0.35 + 0.45 * k;
      ctx.fillStyle = k > 0.6 ? '#fff0a0' : (k > 0.3 ? '#ff8a2a' : '#c22822');
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
      continue;
    }
    ctx.strokeStyle = b.fromPlayer ? '#fff2a0' : '#ff7a5a'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - b.vx * 1.4, y - b.vy * 1.4); ctx.stroke();
  }
  ctx.lineCap = 'butt';
}
function drawRockets() {
  for (const r of rockets) {
    const x = r.x - camX, y = r.y - camY;
    if (x < -30 || y < -30 || x > vw + 30 || y > vh + 30) continue;
    if (r.grenade) {
      ctx.fillStyle = '#2b2f36'; ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#5a6068'; ctx.beginPath(); ctx.arc(x - 1.2, y - 1.2, 1.4, 0, TAU); ctx.fill();
      ctx.fillStyle = frame % 4 < 2 ? '#ffd23a' : '#ff5a2a';
      ctx.beginPath(); ctx.arc(x + 3, y - 3.5, 1.6, 0, TAU); ctx.fill();
      continue;
    }
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(r.vy, r.vx));
    ctx.fillStyle = frame % 4 < 2 ? '#ffd23a' : '#ff8a2a';
    ctx.beginPath(); ctx.arc(-8, 0, 3.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#39452c'; roundRect(-7, -2.5, 13, 5, 2.5); ctx.fill();
    ctx.fillStyle = '#c22822';
    ctx.beginPath(); ctx.moveTo(6, -2.5); ctx.lineTo(10.5, 0); ctx.lineTo(6, 2.5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}
function drawParts() {
  for (const p of parts) {
    const x = p.x - camX, y = p.y - camY;
    ctx.globalAlpha = clamp(p.life / 22, 0, 1);
    ctx.fillStyle = p.color;
    if (p.kind === 'smoke') { ctx.beginPath(); ctx.arc(x, y, p.size, 0, TAU); ctx.fill(); }
    else ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}
function drawDockCarRing() {
  if (!dockCarTarget || player.car) return;
  ctx.save();
  ctx.strokeStyle = '#ffd23a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(dockCarTarget.x - camX, dockCarTarget.y - camY, 30, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
function drawPops() {
  if (!pops.length) return;
  ctx.save();
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const q of pops) {
    const x = q.x - camX, y = q.y - camY;
    ctx.globalAlpha = clamp(q.life / 55, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(q.text, x + 1, y + 1);
    ctx.fillStyle = '#ffd23a'; ctx.fillText(q.text, x, y);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}
let systemCursorShown = false;
function showSystemCursor(shown) {
  if (shown === systemCursorShown) return;
  systemCursorShown = shown;
  canvas.classList.toggle('system-cursor', shown);
}
function drawAim() {
  const inTank = !!(player.car && player.car.isTank);
  const drivingWithoutAim = !!player.car && !inTank;
  showSystemCursor(drivingWithoutAim);
  if (drivingWithoutAim) return;
  if (usingTouch && rStick.id === null) return;
  const x = mouseX, y = mouseY;
  if (inTank) { drawTankAim(x, y, player.car); return; }
  ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.moveTo(x - 14, y); ctx.lineTo(x - 4, y);
  ctx.moveTo(x + 4, y); ctx.lineTo(x + 14, y); ctx.moveTo(x, y - 14); ctx.lineTo(x, y - 4);
  ctx.moveTo(x, y + 4); ctx.lineTo(x, y + 14); ctx.stroke();
}
function drawTankAim(x, y, c) {
  const ready = (c.gunCd || 0) === 0;
  const col = ready ? 'rgba(140,220,90,.9)' : 'rgba(230,230,230,.5)';
  ctx.strokeStyle = col; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 14, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 22, y); ctx.lineTo(x - 9, y);
  ctx.moveTo(x + 9, y); ctx.lineTo(x + 22, y);
  ctx.moveTo(x, y - 22); ctx.lineTo(x, y - 9);
  ctx.moveTo(x, y + 9); ctx.lineTo(x, y + 22);
  ctx.stroke();
  if (ready) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, TAU); ctx.fill();
  } else {
    const k = 1 - c.gunCd / 100;
    ctx.strokeStyle = 'rgba(255,210,58,.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 9, -Math.PI / 2, -Math.PI / 2 + k * TAU); ctx.stroke();
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
