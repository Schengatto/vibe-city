const TANK_GUN_TIP = 45;
const TANK_LINK_PITCH = 3;
const TANK_TRACK_WIDTH = 8;
const TANK_SIGHT_GLASS = '#6f9ab0';
const TANK_FITTING_COLOR = '#20251a';
const TANK_TURRET_OUTLINE = [[-12, -8.5], [-5, -10], [5, -10], [14, -3.5], [11.5, -2.5], [11.5, 2.5], [14, 3.5], [5, 10], [-5, 10], [-12, 8.5]];
const TANK_TURRET_CAMO = [
  { color: '#5b4a30', points: [[-12, -8.5], [-5, -10], [-1, -4], [-9, 0]] },
  { color: '#23261d', points: [[3, 3], [10, 6], [5, 10], [0, 8]] },
];
const TANK_HULL_CAMO = [
  { color: '#5b4a30', points: [[-21, -15], [-8, -15], [-12, -6], [-22, -3]] },
  { color: '#5b4a30', points: [[3, 4], [16, 15], [6, 15], [-3, 8]] },
  { color: '#23261d', points: [[8, -15], [19, -15], [12, -8]] },
  { color: '#23261d', points: [[-16, 6], [-6, 9], [-11, 15], [-22, 15]] },
];

function drawTank(c) {
  const x = c.x - camX, y = c.y - camY;
  const turretAngle = c.turretA != null ? c.turretA : c.angle;
  drawVehicleShadow(x, y, c.angle, c.w / 2, c.h / 2 - 1, 4);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(c.angle);
  const hw = c.w / 2, hh = c.h / 2;
  drawTankTracks(c, hw, hh);
  drawTankHull(c, hw, hh);
  ctx.rotate(turretAngle - c.angle);
  drawTankTurret(c.color, turretAngle);
  ctx.restore();
  if (c.burning) drawCarFlames(c);
}

function rollTankTracks(c) {
  const roll = ((c.treadRoll || 0) + (c.speed || 0)) % TANK_LINK_PITCH;
  c.treadRoll = roll < 0 ? roll + TANK_LINK_PITCH : roll;
}

function drawTankTracks(c, hw, hh) {
  rollTankTracks(c);
  ctx.fillStyle = '#1c1f18';
  roundRect(-hw, -hh, hw * 2, TANK_TRACK_WIDTH, 3); ctx.fill();
  roundRect(-hw, hh - TANK_TRACK_WIDTH, hw * 2, TANK_TRACK_WIDTH, 3); ctx.fill();
  ctx.fillStyle = '#3d4035';
  for (let linkX = -hw + 1 + c.treadRoll; linkX < hw - 1; linkX += TANK_LINK_PITCH) {
    ctx.fillRect(linkX, -hh + 1, 1.2, TANK_TRACK_WIDTH - 2);
    ctx.fillRect(linkX, hh - TANK_TRACK_WIDTH + 1, 1.2, TANK_TRACK_WIDTH - 2);
  }
}

function tankHullOutline(hw, hh) {
  const sponson = hh - TANK_TRACK_WIDTH;
  return [[-hw + 4, -hh + 0.5], [hw - 6, -hh + 0.5], [hw - 6, -sponson], [hw - 2, -sponson + 1.5], [hw - 2, sponson - 1.5],
    [hw - 6, sponson], [hw - 6, hh - 0.5], [-hw + 4, hh - 0.5], [-hw + 4, sponson], [-hw + 1, sponson], [-hw + 1, -sponson], [-hw + 4, -sponson]];
}

function drawTankHull(c, hw, hh) {
  const outline = tankHullOutline(hw, hh);
  ctx.save();
  ctx.fillStyle = bodyPaint(c.color, c.angle, hw, hh);
  ctx.beginPath(); tracePolygon(outline); ctx.fill(); ctx.clip();
  ctx.globalAlpha = 0.55;
  for (const patch of TANK_HULL_CAMO) fillPolygon(patch.points, patch.color);
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); tracePolygon(outline); ctx.stroke();
  drawTankHullPanels(c.color, hw, hh);
  drawTankEngineDeck(c.color, hw);
  drawTankHullFittings(hw, hh);
}

function drawTankHullPanels(color, hw, hh) {
  const sponson = hh - TANK_TRACK_WIDTH;
  fillPolygon([[hw - 6, -sponson], [hw - 2, -sponson + 1.5], [hw - 2, sponson - 1.5], [hw - 6, sponson]], 'rgba(255,255,255,.1)');
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-hw + 4, -sponson); ctx.lineTo(hw - 6, -sponson);
  ctx.moveTo(-hw + 4, sponson); ctx.lineTo(hw - 6, sponson);
  for (let seamX = -hw + 13; seamX < hw - 7; seamX += 9) {
    ctx.moveTo(seamX, -hh + 0.5); ctx.lineTo(seamX, -sponson);
    ctx.moveTo(seamX, hh - 0.5); ctx.lineTo(seamX, sponson);
  }
  ctx.stroke();
  ctx.fillStyle = shade(color, -0.22);
  roundRect(-hw + 5, -hh + 1.5, 8, 5, 1); ctx.fill();
  roundRect(-hw + 5, hh - 6.5, 8, 5, 1); ctx.fill();
  roundRect(hw - 14, 0.5, 4.5, 4.5, 1.2); ctx.fill();
}

function drawTankEngineDeck(color, hw) {
  ctx.fillStyle = shade(color, -0.25);
  roundRect(-hw + 4.5, -5.5, 12, 11, 1.5); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.4)';
  for (let slatX = -hw + 5.5; slatX < -hw + 16; slatX += 2) ctx.fillRect(slatX, -4.5, 1, 9);
  ctx.fillStyle = '#16180f'; ctx.fillRect(-hw + 1.5, -5, 1.5, 10);
}

function drawTankHullFittings(hw, hh) {
  ctx.fillStyle = TANK_FITTING_COLOR;
  for (let periscopeY = 0.5; periscopeY < 5; periscopeY += 1.6) ctx.fillRect(hw - 9, periscopeY, 1, 1.1);
  ctx.fillStyle = '#d9d4b0';
  ctx.fillRect(hw - 7.5, -hh + 1.5, 1.5, 2.5); ctx.fillRect(hw - 7.5, hh - 4, 1.5, 2.5);
  ctx.fillStyle = '#7a1616';
  ctx.fillRect(-hw + 4, -hh + 1, 1.2, 2); ctx.fillRect(-hw + 4, hh - 3, 1.2, 2);
}

function drawTankTurret(color, turretAngle) {
  drawTankTurretShadow(turretAngle);
  drawTankGun();
  drawTankBasket();
  ctx.save();
  ctx.fillStyle = bodyPaint(color, turretAngle, 13, 10);
  ctx.beginPath(); tracePolygon(TANK_TURRET_OUTLINE); ctx.fill(); ctx.clip();
  ctx.globalAlpha = 0.55;
  for (const patch of TANK_TURRET_CAMO) fillPolygon(patch.points, patch.color);
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); tracePolygon(TANK_TURRET_OUTLINE); ctx.stroke();
  ctx.fillStyle = '#2f3826'; roundRect(9.5, -3, 4, 6, 1); ctx.fill();
  drawTankTurretRoof(color);
}

function drawTankTurretShadow(turretAngle) {
  const shadowX = 2.5 * Math.cos(turretAngle) + 3 * Math.sin(turretAngle);
  const shadowY = 3 * Math.cos(turretAngle) - 2.5 * Math.sin(turretAngle);
  ctx.save();
  ctx.translate(shadowX, shadowY);
  fillPolygon(TANK_TURRET_OUTLINE, 'rgba(0,0,0,.28)');
  ctx.restore();
}

function drawTankGun() {
  ctx.fillStyle = '#323a28'; ctx.fillRect(11, -1.9, 19, 3.8);
  ctx.fillStyle = '#2b3222'; ctx.fillRect(30, -1.5, TANK_GUN_TIP - 30, 3);
  ctx.fillStyle = '#3a4430'; roundRect(24, -2.4, 6, 4.8, 1.5); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(15, -1.9, 0.8, 3.8); ctx.fillRect(20, -1.9, 0.8, 3.8);
  ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(11, -1.4, TANK_GUN_TIP - 12, 0.8);
  ctx.fillStyle = '#4a5440'; ctx.fillRect(TANK_GUN_TIP - 4.5, -2.3, 2, 0.8);
  ctx.fillStyle = '#1b2016'; ctx.fillRect(TANK_GUN_TIP - 1.5, -1.7, 1.5, 3.4);
}

function drawTankBasket() {
  ctx.fillStyle = '#2a2f22'; ctx.fillRect(-17, -7.5, 5.5, 15);
  ctx.strokeStyle = '#4a5238'; ctx.lineWidth = 0.7; ctx.strokeRect(-17, -7.5, 5.5, 15);
  ctx.beginPath();
  for (let barY = -4.5; barY < 7.5; barY += 3) { ctx.moveTo(-17, barY); ctx.lineTo(-11.5, barY); }
  ctx.stroke();
  ctx.fillStyle = '#5c5a3e'; roundRect(-16.3, -6.8, 4, 5, 1.5); ctx.fill();
  ctx.fillStyle = '#3f4a33'; roundRect(-16.3, 1.5, 4, 4.5, 1); ctx.fill();
}

function drawTankTurretRoof(color) {
  const hatchColor = shade(color, -0.2);
  drawTankHatch(-4, 4.5, 3, hatchColor);
  drawTankHatch(-4, -4.5, 2.7, hatchColor);
  ctx.fillStyle = TANK_FITTING_COLOR;
  roundRect(0.5, 5.5, 3, 3, 0.8); ctx.fill();
  ctx.fillRect(6, 3.5, 3.5, 3.5);
  ctx.fillStyle = TANK_SIGHT_GLASS;
  ctx.fillRect(2.8, 6, 0.8, 2); ctx.fillRect(8.8, 4, 0.8, 2.5);
  ctx.strokeStyle = '#1b1f17'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(-3, -6.5); ctx.lineTo(4, -8.3); ctx.stroke();
  ctx.fillStyle = '#1d2118';
  for (let tubeX = -9; tubeX < -1; tubeX += 1.9) { ctx.fillRect(tubeX, -11, 1.3, 1.6); ctx.fillRect(tubeX, 9.4, 1.3, 1.6); }
  ctx.beginPath(); ctx.arc(-10.5, -6.5, 0.8, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(-10.5, 6.5, 0.8, 0, TAU); ctx.fill();
}

function drawTankHatch(hatchX, hatchY, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(hatchX, hatchY, radius, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 0.8; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.15)';
  ctx.beginPath(); ctx.arc(hatchX - radius * 0.3, hatchY - radius * 0.3, radius * 0.4, 0, TAU); ctx.fill();
}
