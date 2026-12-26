const GARAGE_ICONS = { respray: '🎨', oil: '🛢️', gun: '🔫', repair: '🔧' };
const GARAGE_PANEL_BORDER = 'rgba(255,150,40,.6)';

function drawMechanicLandmark(lm, px, py, w, h) {
  const cx = px + w / 2, cy = py + h / 2;
  ctx.fillStyle = '#2b2f38'; ctx.fillRect(px + 10, py + 22, w - 20, h - 30);
  ctx.fillStyle = '#d9822b';
  for (let slat = 0; slat < 4; slat++) ctx.fillRect(px + 14, py + 26 + slat * 10, w - 28, 5);
  ctx.font = '22px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🔧', cx, cy + 6);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  lmLabel(cx, py + 12, t('lm.mechanic'), '#ffd9a0');
}

function drawGaragePad(worldX, worldY) {
  const x = worldX - camX, y = worldY - camY;
  if (x < -40 || y < -40 || x > vw + 40 || y > vh + 40) return;
  const pulse = 18 + Math.sin(frame * 0.1) * 2;
  ctx.fillStyle = 'rgba(30,32,40,.85)'; ctx.beginPath(); ctx.arc(x, y, pulse, 0, TAU); ctx.fill();
  ctx.strokeStyle = GARAGE_PANEL_BORDER; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, pulse + 4, 0, TAU); ctx.stroke();
  ctx.font = '16px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🔧', x, y + 1);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

function drawMechanicPads() {
  for (const lm of landmarks) {
    if (lm.type === 'mechanic') drawGaragePad(lm.door.x, lm.door.y);
  }
}

function garageRowText(service, index) {
  return `${index + 1} · ${GARAGE_ICONS[service.k]} ${t('garage.svc.' + service.k)} — $${service.price}`;
}

function drawGaragePanel() {
  if (peaceMode() || !atGarage()) return;
  ctx.font = 'bold 14px Trebuchet MS';
  const title = t(usingTouch ? 'garage.titleTouch' : 'garage.titleKb');
  const rows = GARAGE_SERVICES.map(garageRowText);
  let widest = ctx.measureText(title).width;
  for (const row of rows) widest = Math.max(widest, ctx.measureText(row).width);
  const bw = widest + 36, bh = 40 + rows.length * 22 + 8, bx = vw / 2 - bw / 2;
  const by = Math.min(Math.max(96, hudBandBottom() + 8), Math.max(8, vh - bh - 8));
  ctx.fillStyle = 'rgba(10,12,18,.82)'; roundRect(bx, by, bw, bh, 12); ctx.fill();
  ctx.strokeStyle = GARAGE_PANEL_BORDER; ctx.lineWidth = 2; roundRect(bx, by, bw, bh, 12); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffa63a'; ctx.fillText(title, vw / 2, by + 24);
  ctx.textAlign = 'left';
  rows.forEach((row, index) => {
    ctx.fillStyle = cash >= GARAGE_SERVICES[index].price ? '#ffd23a' : '#8a8f9a';
    ctx.fillText(row, bx + 18, by + 48 + index * 22);
  });
}
