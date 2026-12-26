const DENT_NOTCH_POINTS = 7;
const DENT_DEPTH_PER_LEVEL = 2;
const DENT_CORNER_RADIUS = 6;
function dentNotchPoint(zone, hw, hh, along, depth) {
  switch (zone) {
    case DENT_ZONE.front: return [hw - depth, along];
    case DENT_ZONE.rear: return [-hw + depth, along];
    case DENT_ZONE.left: return [along, -hh + depth];
    default: return [along, hh - depth];
  }
}
function drawCarDents(c, hw, hh) {
  if (!c.dents) return;
  const seedKey = c.netId != null ? c.netId : c.id;
  const seed = typeof seedKey === 'number' ? seedKey | 0 : (seedKey ? hashStr(seedKey) : 0);
  const flatHalfHeight = hh - DENT_CORNER_RADIUS;
  const sideOffsetFraction = (seed * 0.6180339887) % 1;
  const sideLength = hw * 2 / 3;
  const sideStart = -hw * 0.7 + sideOffsetFraction * (hw * 1.4 - sideLength);
  const fillColor = shade(c.color, -0.35), creaseColor = shade(c.color, -0.65);
  for (let zone = DENT_ZONE.front; zone <= DENT_ZONE.right; zone++) {
    const level = dentLevel(c.dents, zone);
    if (!level) continue;
    const alongEnds = zone === DENT_ZONE.front || zone === DENT_ZONE.rear;
    const from = alongEnds ? -flatHalfHeight : sideStart;
    const length = alongEnds ? flatHalfHeight * 2 : sideLength;
    const edgeStart = dentNotchPoint(zone, hw, hh, from, 0), edgeEnd = dentNotchPoint(zone, hw, hh, from + length, 0);
    const crease = [];
    for (let i = 1; i < DENT_NOTCH_POINTS; i++) {
      const jag = ((seed * 7 + i * 13 + zone * 5) % 5) / 4;
      crease.push(dentNotchPoint(zone, hw, hh, from + length * i / DENT_NOTCH_POINTS, level * DENT_DEPTH_PER_LEVEL * (0.6 + 0.4 * jag)));
    }
    fillPolygon([edgeStart, ...crease, edgeEnd], fillColor);
    ctx.strokeStyle = creaseColor; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(crease[0][0], crease[0][1]);
    for (let i = 1; i < crease.length; i++) ctx.lineTo(crease[i][0], crease[i][1]);
    ctx.stroke();
  }
}
function drawCar(c) {
  if (c.isBike) { drawBike(c); return; }
  if (c.isSleigh) { drawSleigh(c); return; }
  if (c.isTank) { drawTank(c); return; }
  const x = c.x - camX, y = c.y - camY;
  drawCarSprite(c, x, y);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(c.angle);
  drawBrakeLights(c, c.w / 2, c.h / 2);
  drawCarSiren(c, c.h / 2);
  ctx.restore();
  if (c.burning) drawCarFlames(c);
}
function remoteSirenOn(c) {
  return c.driver === 'net' && !!c.sirenOn && (c.role === 'player' || c.role === 'police');
}
function drawCarSiren(c, hh) {
  const sirenOn = playerSirenOn(c) || remoteSirenOn(c);
  if (c.role !== 'police' && !sirenOn) return;
  const on = Math.floor(sirenOn ? frame / 7 : c.lightPhase) % 2 === 0;
  ctx.fillStyle = on ? '#ff3030' : '#3050ff'; ctx.fillRect(-3, -hh + 4, 6, 5);
  ctx.fillStyle = on ? '#3050ff' : '#ff3030'; ctx.fillRect(-3, hh - 9, 6, 5);
}
function drawCarBody(c, angle) {
  const hw = c.w / 2, hh = c.h / 2;
  drawVehicleShadow(0, 0, angle, hw, hh, 6);
  ctx.save();
  ctx.rotate(angle);
  drawTyres(hw, hh, c.livery === 'bus' || c.livery === 'lorry');
  const paint = bodyPaint(c.color, angle, hw, hh);
  ctx.fillStyle = paint; roundRect(-hw, -hh, c.w, c.h, DENT_CORNER_RADIUS); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1.2; roundRect(-hw, -hh, c.w, c.h, DENT_CORNER_RADIUS); ctx.stroke();
  if (c.livery === 'bus') drawBusCabin(c, hw, hh);
  else if (c.livery === 'lorry') drawLorryCabin(c, hw, hh);
  else if (c.livery === 'spider') drawSpiderCockpit(c, hw, hh);
  else if (c.livery && c.livery !== 'army' && c.livery !== 'race') drawVanCabin(c, hw, hh);
  else drawSaloonCabin(c, hw, hh, (c.role === 'police' || c.wasPolice) ? '#20407a' : paint);
  drawHeadlamps(c, hw, hh);
  if (c.isTaxi) {
    for (let i = 0; i < 5; i++) {
      const sx = -hw + 7 + i * 7;
      ctx.fillStyle = i & 1 ? '#f4f4f4' : '#1a1a1e';
      ctx.fillRect(sx, -hh, 7, 3); ctx.fillRect(sx, hh - 3, 7, 3);
    }
    ctx.fillStyle = '#16181e'; roundRect(-8, -4, 16, 8, 2); ctx.fill();
    ctx.fillStyle = '#ffd23a'; ctx.font = 'bold 7px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(t('lm.taxi'), 0, 0.5);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
  if (c.livery === 'ambulance') {
    ctx.fillStyle = '#d23434';
    ctx.fillRect(-hw + 4, -hh + 1, c.w - 12, 2.5); ctx.fillRect(-hw + 4, hh - 3.5, c.w - 12, 2.5);
    ctx.fillRect(-2.5, -7, 5, 14); ctx.fillRect(-7, -2.5, 14, 5);
  } else if (c.livery === 'fire') {
    ctx.fillStyle = '#ffd23a';
    ctx.fillRect(-hw + 3, -hh + 1, c.w - 10, 2.5); ctx.fillRect(-hw + 3, hh - 3.5, c.w - 10, 2.5);
    ctx.fillStyle = '#c9ccd6'; roundRect(-hw + 7, -3.5, c.w - 22, 7, 2); ctx.fill();
    ctx.fillStyle = '#8a8f9a';
    for (let i = 0; i < 4; i++) ctx.fillRect(-hw + 10 + i * (c.w - 30) / 3, -3.5, 2, 7);
  } else if (c.livery === 'armored') {
    ctx.fillStyle = shade(c.color, -0.35); roundRect(-hw + 9, -hh + 2.5, c.w - 17, c.h - 5, 3); ctx.fill();
    ctx.fillStyle = '#ffd23a'; ctx.beginPath(); ctx.arc(-2, 0, 5.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#7a6420'; ctx.font = 'bold 8px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('$', -2, 0.5); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  } else if (c.livery === 'market') {
    ctx.fillStyle = '#3f7d78';
    ctx.fillRect(-hw + 4, -hh + 1, c.w - 12, 3); ctx.fillRect(-hw + 4, hh - 4, c.w - 12, 3);
    ctx.beginPath(); ctx.arc(-2, 0, 5.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#dff5ef'; ctx.font = 'bold 8px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('M', -2, 0.5); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  } else if (c.livery === 'gunshop') {
    ctx.fillStyle = '#f2f4f8'; ctx.beginPath(); ctx.arc(-2, 0, 6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d23434'; ctx.beginPath(); ctx.arc(-2, 0, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f2f4f8'; ctx.beginPath(); ctx.arc(-2, 0, 2, 0, TAU); ctx.fill();
  } else if (c.livery === 'army') {
    ctx.fillStyle = '#3a4a28'; roundRect(-hw + 8, -hh + 2.5, c.w - 16, c.h - 5, 3); ctx.fill();
    ctx.fillStyle = '#e8e4c8'; ctx.font = 'bold 10px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', -1, 0.5); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
  drawCarDents(c, hw, hh);
  ctx.restore();
}
