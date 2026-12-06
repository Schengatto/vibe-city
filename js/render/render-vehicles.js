function drawBike(c) {
  const x = c.x - camX, y = c.y - camY;
  drawVehicleShadow(x - 1, y - 1, c.angle, c.w / 2 - 3, 4, 4);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(c.angle);
  const hw = c.w / 2;
  ctx.fillStyle = '#1a1a1e';
  roundRect(hw - 8, -2.5, 8, 5, 2); ctx.fill();
  roundRect(-hw, -2.5, 8, 5, 2); ctx.fill();
  ctx.fillStyle = c.color; roundRect(-hw + 5, -3.5, c.w - 12, 7, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.2; roundRect(-hw + 5, -3.5, c.w - 12, 7, 3); ctx.stroke();
  ctx.strokeStyle = '#222'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(hw - 9, -7); ctx.lineTo(hw - 9, 7); ctx.stroke();
  ctx.fillStyle = '#ffe9a0'; ctx.fillRect(hw - 2, -2, 3, 4);
  if (c.isDelivery) {
    ctx.fillStyle = '#b02828'; roundRect(-hw + 1, -5.5, 11, 11, 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; roundRect(-hw + 1, -5.5, 11, 11, 2); ctx.stroke();
    ctx.fillStyle = '#ffe9a0';
    ctx.beginPath(); ctx.moveTo(-hw + 3.5, 3); ctx.lineTo(-hw + 9.5, 3); ctx.lineTo(-hw + 6.5, -3.5); ctx.closePath(); ctx.fill();
  }
  if (c.driver === 'player' || c.role === 'traffic' || c.role === 'police') {
    ctx.fillStyle = c.driver === 'player' ? playerOutfit(player).shirt : c.riderShirt; ctx.beginPath(); ctx.arc(-3, 0, 5.5, 0, TAU); ctx.fill();
    ctx.fillStyle = c.helmet; ctx.beginPath(); ctx.arc(0.5, 0, 4.2, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(150,210,255,.85)'; ctx.fillRect(3, -2.5, 2.5, 5);
  }
  ctx.restore();
  if (c.burning) drawCarFlames(c);
}
function drawCarFlames(c) {
  const x = c.x - camX, y = c.y - camY, ca = Math.cos(c.angle), sa = Math.sin(c.angle);
  for (let i = 0; i < 3; i++) {
    const t = (i - 1) * c.w * 0.28;
    const fx = x + ca * t, fy = y + sa * t;
    const h = 7 + Math.sin(frame * 0.31 + c.burnSeed + i * 2.1) * 3;
    ctx.fillStyle = '#ff8a2a';
    ctx.beginPath(); ctx.moveTo(fx - 5, fy + 2); ctx.quadraticCurveTo(fx, fy - h * 1.6, fx + 5, fy + 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd23a';
    ctx.beginPath(); ctx.moveTo(fx - 2.5, fy + 2); ctx.quadraticCurveTo(fx, fy - h, fx + 2.5, fy + 2); ctx.closePath(); ctx.fill();
  }
}
function drawTank(c) {
  const x = c.x - camX, y = c.y - camY;
  drawVehicleShadow(x, y, c.angle, c.w / 2, c.h / 2 - 1, 4);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(c.angle);
  const hw = c.w / 2, hh = c.h / 2;
  ctx.fillStyle = '#2e3326';
  roundRect(-hw, -hh, c.w, 9, 4); ctx.fill();
  roundRect(-hw, hh - 9, c.w, 9, 4); ctx.fill();
  c.treadRoll = ((c.treadRoll || 0) + c.speed + 9) % 9;
  ctx.fillStyle = 'rgba(0,0,0,.4)';
  for (let i = 0; i < 7; i++) {
    const tx = -hw + 3 + ((i * 9 + c.treadRoll) % (c.w - 6));
    ctx.fillRect(tx, -hh + 1.5, 2.5, 6); ctx.fillRect(tx, hh - 7.5, 2.5, 6);
  }
  ctx.fillStyle = c.color; roundRect(-hw + 3, -hh + 6, c.w - 6, c.h - 12, 4); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5; roundRect(-hw + 3, -hh + 6, c.w - 6, c.h - 12, 4); ctx.stroke();
  ctx.rotate((c.turretA != null ? c.turretA : c.angle) - c.angle);
  ctx.fillStyle = '#39452c'; ctx.fillRect(7, -2.5, hw + 9, 5);
  ctx.fillStyle = '#2c3622'; ctx.fillRect(hw + 12, -3.5, 5, 7);
  ctx.fillStyle = shade(c.color, -0.14); ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#e8e4c8'; ctx.font = 'bold 9px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('★', 0, 0.5); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.restore();
  if (c.burning) drawCarFlames(c);
}
const GLASS_COLOR = '#18202c';
const BRAKE_DECELERATION = 0.03;

function drawVehicleShadow(x, y, angle, halfLength, halfWidth, radius) {
  ctx.save();
  ctx.translate(x + 3, y + 4); ctx.rotate(angle);
  ctx.fillStyle = 'rgba(0,0,0,.16)'; roundRect(-halfLength - 1, -halfWidth - 1, halfLength * 2 + 2, halfWidth * 2 + 2, radius + 1); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.14)'; roundRect(-halfLength + 1, -halfWidth + 1, halfLength * 2 - 2, halfWidth * 2 - 2, radius); ctx.fill();
  ctx.restore();
}
function bodyPaint(color, angle, hw, hh) {
  const lightX = -Math.cos(angle) - Math.sin(angle), lightY = Math.sin(angle) - Math.cos(angle);
  const paint = ctx.createLinearGradient(lightX * hw * 0.5, lightY * hh, -lightX * hw * 0.5, -lightY * hh);
  paint.addColorStop(0, shade(color, 0.22)); paint.addColorStop(0.45, color); paint.addColorStop(1, shade(color, -0.28));
  return paint;
}
function drawTyres(hw, hh, hasDoubleRearAxle) {
  ctx.fillStyle = '#111215';
  const axlePositions = hasDoubleRearAxle ? [hw - 11, -hw + 9, -hw + 19] : [hw - 11, -hw + 9];
  for (const axleX of axlePositions) { ctx.fillRect(axleX - 4, -hh - 1, 8, 3); ctx.fillRect(axleX - 4, hh - 2, 8, 3); }
}
function drawGlassGlint(frontX, backX, hh) {
  fillPolygon([[backX + 1, -hh + 4], [backX + 3, -hh + 4], [frontX - 1, hh - 6], [frontX - 3, hh - 6]], 'rgba(190,220,255,.30)');
}
function drawSaloonCabin(c, hw, hh, roofPaint) {
  ctx.fillStyle = GLASS_COLOR; roundRect(-hw + 9, -hh + 2.5, c.w - 20, c.h - 5, 4); ctx.fill();
  drawGlassGlint(hw - 11, hw - 17, hh);
  ctx.fillStyle = roofPaint; roundRect(-hw + 13, -hh + 4.5, c.w - 30, c.h - 9, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1; roundRect(-hw + 13, -hh + 4.5, c.w - 30, c.h - 9, 3); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(-hw + 4, -hh + 2, c.w - 8, 1.2);
  ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(hw - 10, -0.5, 7, 1);
  ctx.fillStyle = c.color; ctx.fillRect(hw - 15, -hh - 1.5, 2.5, 2); ctx.fillRect(hw - 15, hh - 0.5, 2.5, 2);
}
function drawVanCabin(c, hw, hh) {
  ctx.fillStyle = GLASS_COLOR; roundRect(hw - 12, -hh + 2.5, 5, c.h - 5, 2); ctx.fill();
  drawGlassGlint(hw - 7, hw - 12, hh);
  ctx.fillStyle = shade(c.color, 0.08); ctx.fillRect(-hw + 2, -hh + 2, c.w - 18, c.h - 4);
  ctx.fillStyle = 'rgba(0,0,0,.07)';
  for (let ribX = -hw + 6; ribX < hw - 17; ribX += 6) ctx.fillRect(ribX, -hh + 2, 1, c.h - 4);
  ctx.fillStyle = 'rgba(0,0,0,.30)'; ctx.fillRect(hw - 16, -hh + 2, 1.5, c.h - 4);
  ctx.fillStyle = c.color; ctx.fillRect(hw - 10, -hh - 1.5, 2.5, 2); ctx.fillRect(hw - 10, hh - 0.5, 2.5, 2);
}
function drawBusCabin(c, hw, hh) {
  ctx.fillStyle = GLASS_COLOR;
  ctx.fillRect(-hw + 5, -hh + 1.5, c.w - 20, 3.5); ctx.fillRect(-hw + 5, hh - 5, c.w - 20, 3.5);
  ctx.fillStyle = 'rgba(255,255,255,.16)';
  for (let pillarX = -hw + 13; pillarX < hw - 15; pillarX += 9) { ctx.fillRect(pillarX, -hh + 1.5, 1, 3.5); ctx.fillRect(pillarX, hh - 5, 1, 3.5); }
  ctx.fillStyle = shade(c.color, 0.14); roundRect(-hw + 3, -hh + 5.5, c.w - 14, c.h - 11, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1; roundRect(-hw + 3, -hh + 5.5, c.w - 14, c.h - 11, 3); ctx.stroke();
  ctx.fillStyle = 'rgba(235,245,255,.55)';
  roundRect(-hw + 20, -3.5, 9, 7, 1.5); ctx.fill(); roundRect(hw - 35, -3.5, 9, 7, 1.5); ctx.fill();
  ctx.fillStyle = GLASS_COLOR; roundRect(hw - 8, -hh + 2.5, 5, c.h - 5, 2); ctx.fill();
  drawGlassGlint(hw - 3, hw - 8, hh);
}
function drawLorryCabin(c, hw, hh) {
  const cargoLength = c.w - 24;
  ctx.fillStyle = c.cargo || '#e6e2d8'; roundRect(-hw + 2, -hh + 1.5, cargoLength, c.h - 3, 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1; roundRect(-hw + 2, -hh + 1.5, cargoLength, c.h - 3, 2); ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,.12)';
  for (let ribX = -hw + 7; ribX < -hw + 2 + cargoLength - 2; ribX += 6) ctx.fillRect(ribX, -hh + 1.5, 1, c.h - 3);
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(hw - 21.5, -hh + 1, 2, c.h - 2);
  ctx.fillStyle = shade(c.color, 0.1); roundRect(hw - 19, -hh + 1.5, 18, c.h - 3, 3); ctx.fill();
  ctx.fillStyle = GLASS_COLOR; roundRect(hw - 9, -hh + 3, 5, c.h - 6, 2); ctx.fill();
  drawGlassGlint(hw - 4, hw - 9, hh);
}
function drawSpiderCockpit(c, hw, hh) {
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.fillRect(-hw + 2, -3.2, c.w - 12, 1.6); ctx.fillRect(-hw + 2, 1.6, c.w - 12, 1.6);
  ctx.fillStyle = GLASS_COLOR; roundRect(hw - 14, -hh + 3, 4, c.h - 6, 1.5); ctx.fill();
  drawGlassGlint(hw - 10, hw - 14, hh);
  ctx.fillStyle = '#1a1c22';
  roundRect(-7, -hh + 3, 8, 6, 2); ctx.fill(); roundRect(-7, hh - 9, 8, 6, 2); ctx.fill();
  ctx.strokeStyle = '#9aa0ac'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-9, -hh + 2); ctx.lineTo(-9, hh - 2); ctx.stroke();
  if (c.role === 'parked' && c.driver !== 'player') return;
  if (!(c.driver || c.role === 'traffic' || c.role === 'police')) return;
  const seatY = -hh + 6;
  ctx.fillStyle = c.driver === 'player' ? playerOutfit(player).shirt : (c.riderShirt || '#3a72d2');
  ctx.beginPath(); ctx.ellipse(-3, seatY, 3.5, 4.5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = c.helmet || '#2a2a2e';
  ctx.beginPath(); ctx.arc(-1, seatY, 2.6, 0, TAU); ctx.fill();
}
const HEADLAMP_LIT_COLOR = '#fff4cc';
const HEADLAMP_BROKEN_COLOR = '#3a3832';
function drawCarLights(c, hw, hh) {
  ctx.fillStyle = headlampBroken(c.dents, DENT_ZONE.left) ? HEADLAMP_BROKEN_COLOR : HEADLAMP_LIT_COLOR;
  roundRect(hw - 3, -hh + 2.5, 3, 5, 1.2); ctx.fill();
  ctx.fillStyle = headlampBroken(c.dents, DENT_ZONE.right) ? HEADLAMP_BROKEN_COLOR : HEADLAMP_LIT_COLOR;
  roundRect(hw - 3, hh - 7.5, 3, 5, 1.2); ctx.fill();
  const speed = Math.abs(c.speed || 0);
  const occupied = c.driver || c.role !== 'parked';
  const braking = occupied && (speed < 0.05 || speed < (c.lastDrawnSpeed ?? speed) - BRAKE_DECELERATION);
  c.lastDrawnSpeed = speed;
  if (braking) {
    ctx.fillStyle = 'rgba(255,40,30,.28)';
    ctx.beginPath(); ctx.arc(-hw - 1, -hh + 5, 4.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(-hw - 1, hh - 5, 4.5, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = braking ? '#ff4a3a' : '#9a1a1e';
  ctx.fillRect(-hw + 0.5, -hh + 2.5, 2.5, 5); ctx.fillRect(-hw + 0.5, hh - 7.5, 2.5, 5);
}
