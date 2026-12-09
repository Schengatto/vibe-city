const SP_CITY_PALM_FRONDS = 7;
const SP_CITY_PALM_GREENS = ['#2f6e2c', '#3f8836', '#4f9a3e'];
const SP_CITY_PALM_SHADOW = [11, 9];

function traceSpCityFrond(x, y, angle, reach) {
  const cos = Math.cos(angle), sin = Math.sin(angle), width = reach * 0.3;
  const midX = x + cos * reach * 0.55, midY = y + sin * reach * 0.55;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(midX - sin * width, midY + cos * width, x + cos * reach, y + sin * reach);
  ctx.quadraticCurveTo(midX + sin * width * 0.4, midY - cos * width * 0.4, x, y);
}

function drawSpCityFrondRing(x, y, turn, reach, shade) {
  const step = TAU / SP_CITY_PALM_FRONDS;
  ctx.strokeStyle = 'rgba(190,220,120,.45)'; ctx.lineWidth = 1;
  for (let frond = 0; frond < SP_CITY_PALM_FRONDS; frond++) {
    const angle = turn + frond * step;
    ctx.fillStyle = SP_CITY_PALM_GREENS[shade || frond & 1];
    traceSpCityFrond(x, y, angle, reach);
    ctx.fill();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(angle) * reach * 0.85, y + Math.sin(angle) * reach * 0.85); ctx.stroke();
  }
}

function drawSpCityPalm(px, py, h) {
  const x = px + T / 2 + ((h >>> 4) & 7) - 3.5, y = py + T / 2 + ((h >>> 7) & 7) - 3.5;
  const reach = 24 + ((h >>> 10) & 7), turn = ((h >>> 12) & 63) / 64 * TAU, step = TAU / SP_CITY_PALM_FRONDS;
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  for (let frond = 0; frond < SP_CITY_PALM_FRONDS; frond++) {
    traceSpCityFrond(x + SP_CITY_PALM_SHADOW[0], y + SP_CITY_PALM_SHADOW[1], turn + frond * step, reach);
    ctx.fill();
  }
  drawSpCityFrondRing(x, y, turn, reach, 0);
  drawSpCityFrondRing(x, y, turn + step / 2, reach * 0.62, 2);
  ctx.fillStyle = '#6b4a2b'; ctx.beginPath(); ctx.arc(x, y, 3.6, 0, TAU); ctx.fill();
  ctx.fillStyle = '#4a3218'; ctx.fillRect(x + 1, y - 3, 3, 3); ctx.fillRect(x - 4, y, 3, 3); ctx.fillRect(x - 1, y + 2, 3, 3);
}

function drawSpCityBeachProps() {
  for (const prop of spCityBeachProps) {
    const px = prop.x * T - camX, py = prop.y * T - camY;
    if (px < -2 * T || py < -2 * T || px > vw + 2 * T || py > vh + 2 * T) continue;
    if (prop.kind === 'palm') drawSpCityPalm(px, py, prop.h);
    else if (prop.kind === 'umbrella') drawBeachUmbrella(px, py, prop.h);
    else drawBeachTowel(px, py, prop.h);
  }
}
