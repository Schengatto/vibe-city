function lmLabel(x, y, txt, col) {
  ctx.font = 'bold 12px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(txt, x + 1, y + 1);
  ctx.fillStyle = col; ctx.fillText(txt, x, y);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}
function drawLandmarks() {
  for (const lm of landmarks) {
    const px = lm.x0 * T - camX, py = lm.y0 * T - camY;
    const w = (lm.x1 - lm.x0 + 1) * T, h = (lm.y1 - lm.y0 + 1) * T;
    if (px + w < -10 || py + h < -10 || px > vw + 10 || py > vh + 10) continue;
    const cx = px + w / 2, cy = py + h / 2;
    const base = { police: '#3e5a8a', hospital: '#e8e9ee', fire: '#b03a34', bank: '#9a8756', market: '#3f7d78', pizzeria: '#a8522e', gunshop: '#4a4f5c', army: '#4c5a3a' }[lm.type];
    ctx.fillStyle = base; ctx.fillRect(px, py, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(px, py, w, 4); ctx.fillRect(px, py, 4, h);
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(px, py + h - 4, w, 4); ctx.fillRect(px + w - 4, py, 4, h);
    if (lm.type === 'hospital') {
      ctx.fillStyle = '#c9ccd6'; ctx.beginPath(); ctx.arc(cx, cy + 4, h * 0.28, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#a2a6b2'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy + 4, h * 0.28, 0, TAU); ctx.stroke();
      const s = h * 0.30;
      ctx.fillStyle = '#d23434';
      ctx.fillRect(cx - s / 6, cy + 4 - s / 2, s / 3, s);
      ctx.fillRect(cx - s / 2, cy + 4 - s / 6, s, s / 3);
      lmLabel(cx, py + 12, t('lm.hospital'), '#d23434');
    } else if (lm.type === 'police') {
      ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fillRect(px + 8, py + 20, w - 16, h - 28);
      ctx.fillStyle = '#ffd23a'; ctx.beginPath(); ctx.arc(cx, cy + 6, 11, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2a3f66'; ctx.beginPath(); ctx.arc(cx, cy + 6, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd23a'; ctx.font = 'bold 9px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('★', cx, cy + 6.5); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      lmLabel(cx, py + 12, t('lm.police'), '#fff');
    } else if (lm.type === 'fire') {
      ctx.fillStyle = '#ffd23a';
      for (let i = 0; i < 3; i++) ctx.fillRect(px + 10, py + h - 14 - i * 9, w - 20, 4);
      lmLabel(cx, py + 12, t('lm.fire'), '#ffe9a0');
    } else if (lm.type === 'bank') {
      ctx.fillStyle = '#ffd23a'; ctx.beginPath(); ctx.arc(cx, cy + 4, 12, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7a6420'; ctx.font = 'bold 15px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('$', cx, cy + 5); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      lmLabel(cx, py + 12, t('lm.bank'), '#ffe9a0');
    } else if (lm.type === 'pizzeria') {
      ctx.fillStyle = '#e8b04a'; ctx.beginPath(); ctx.arc(cx, cy + 5, 14, 0, TAU); ctx.fill();
      ctx.fillStyle = '#e8672a'; ctx.beginPath(); ctx.arc(cx, cy + 5, 10.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd23a';
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU + 0.4;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 5.5, cy + 5 + Math.sin(a) * 5.5, 2.2, 0, TAU); ctx.fill();
      }
      lmLabel(cx, py + 12, t('lm.pizza'), '#ffe9a0');
    } else if (lm.type === 'gunshop') {
      ctx.fillStyle = '#f2f4f8'; ctx.beginPath(); ctx.arc(cx, cy + 5, 12, 0, TAU); ctx.fill();
      ctx.fillStyle = '#d23434'; ctx.beginPath(); ctx.arc(cx, cy + 5, 8, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f2f4f8'; ctx.beginPath(); ctx.arc(cx, cy + 5, 4.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#d23434'; ctx.beginPath(); ctx.arc(cx, cy + 5, 1.8, 0, TAU); ctx.fill();
      lmLabel(cx, py + 12, t('lm.gunshop'), '#ffd9a0');
    } else if (lm.type === 'army') {
      drawArmyCompound(lm);
      ctx.strokeStyle = '#9aa0a8'; ctx.lineWidth = 2;
      for (let tx = lm.x0; tx <= lm.x1; tx++) for (const ty of [lm.y0, lm.y1]) {
        if (grid[gi(tx, ty)] !== BUILDING) continue;
        const sx = tx * T - camX, sy = ty * T - camY + T / 2;
        ctx.beginPath(); ctx.moveTo(sx, sy - 3); ctx.lineTo(sx + T, sy - 3);
        ctx.moveTo(sx, sy + 3); ctx.lineTo(sx + T, sy + 3); ctx.stroke();
        ctx.fillStyle = '#5a5f66'; ctx.fillRect(sx + T / 2 - 2, sy - 6, 4, 12);
      }
      for (let ty = lm.y0; ty <= lm.y1; ty++) for (const tx of [lm.x0, lm.x1]) {
        if (grid[gi(tx, ty)] !== BUILDING) continue;
        const sx = tx * T - camX + T / 2, sy = ty * T - camY;
        ctx.beginPath(); ctx.moveTo(sx - 3, sy); ctx.lineTo(sx - 3, sy + T);
        ctx.moveTo(sx + 3, sy); ctx.lineTo(sx + 3, sy + T); ctx.stroke();
        ctx.fillStyle = '#5a5f66'; ctx.fillRect(sx - 6, sy + T / 2 - 2, 12, 4);
      }
      drawArmyGate(lm);
      lmLabel(cx, py + 12, t('lm.army'), '#d6e0b8');
    } else {
      ctx.fillStyle = 'rgba(150,220,235,.28)';
      for (let i = 0; i < 3; i++) ctx.fillRect(px + 12 + i * ((w - 24) / 3), py + 22, (w - 24) / 3 - 6, h - 34);
      lmLabel(cx, py + 12, t('lm.market'), '#dff5ef');
    }
  }
}
function drawArmyGate(lm) {
  const gateTileX = Math.floor(lm.gate.x / T), gateTileY = Math.floor(lm.gate.y / T);
  const horizontalFence = gateTileY === lm.y0 || gateTileY === lm.y1;
  const alongFence = horizontalFence ? { x: 1, y: 0 } : { x: 0, y: 1 };
  const inward = horizontalFence ? { x: 0, y: gateTileY === lm.y0 ? 1 : -1 } : { x: gateTileX === lm.x0 ? 1 : -1, y: 0 };
  const halfOpening = 2.5 * T, leafLength = halfOpening - 6, swing = 0.21 * TAU, railOffset = 3;
  const pavingHalfX = horizontalFence ? HALF_ROAD : T / 2, pavingHalfY = horizontalFence ? T / 2 : HALF_ROAD;
  ctx.fillStyle = '#33363d';
  ctx.fillRect(lm.gate.x - camX - pavingHalfX, lm.gate.y - camY - pavingHalfY, 2 * pavingHalfX, 2 * pavingHalfY);
  for (const end of [-1, 1]) {
    const hingeX = lm.gate.x - camX + alongFence.x * end * halfOpening, hingeY = lm.gate.y - camY + alongFence.y * end * halfOpening;
    const leafX = -alongFence.x * end * Math.cos(swing) + inward.x * Math.sin(swing);
    const leafY = -alongFence.y * end * Math.cos(swing) + inward.y * Math.sin(swing);
    const railX = -leafY * railOffset, railY = leafX * railOffset;
    ctx.strokeStyle = '#9aa0a8'; ctx.lineWidth = 2; ctx.beginPath();
    for (const rail of [-1, 1]) {
      ctx.moveTo(hingeX + railX * rail, hingeY + railY * rail);
      ctx.lineTo(hingeX + leafX * leafLength + railX * rail, hingeY + leafY * leafLength + railY * rail);
    }
    for (let bar = 8; bar <= leafLength; bar += 8) {
      const barX = hingeX + leafX * bar, barY = hingeY + leafY * bar;
      ctx.moveTo(barX - railX, barY - railY); ctx.lineTo(barX + railX, barY + railY);
    }
    ctx.stroke();
    ctx.fillStyle = '#3e4247'; ctx.fillRect(hingeX - 5, hingeY - 5, 10, 10);
    ctx.fillStyle = '#c9b458'; ctx.fillRect(hingeX - 5, hingeY - 5, 10, 3);
  }
}
