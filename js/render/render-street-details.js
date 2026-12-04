function drawChinaSigns(b, px, py, W, H, L) {
  const sideways = b.face === 1 || b.face === 2, span = sideways ? H : W, thickness = b.face < 2 ? L : 5;
  for (let along = 8; along + 5 <= span - 3; along += 14) {
    const x = b.face === 1 ? px + W - L : sideways ? px : px + along;
    const y = b.face === 0 ? py + H - L : sideways ? py + along : py;
    const boardW = sideways ? thickness : 5, boardH = sideways ? 5 : thickness;
    ctx.fillStyle = '#e8c04a'; ctx.fillRect(x, y, boardW, boardH);
    ctx.fillStyle = '#b3261e'; ctx.fillRect(x + 1, y + 1, boardW - 2, boardH - 2);
  }
}
function drawChinaGatePillars(gate) {
  for (const pillar of [gate.left, gate.right]) {
    const x = pillar.x - camX, y = pillar.y - camY;
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(x - 4, y - 3, 12, 10);
    ctx.fillStyle = '#7a1914'; ctx.fillRect(x - 6, y - 6, 12, 12);
    ctx.fillStyle = '#b3261e'; ctx.fillRect(x - 4, y - 4, 8, 8);
    ctx.fillStyle = '#d4af37'; ctx.fillRect(x - 6, y - 6, 12, 2);
  }
}
function drawChinaGateBeam(gate) {
  const { left, right } = gate, padding = 40, rise = 22;
  if (Math.max(left.x, right.x) + padding < camX || Math.min(left.x, right.x) - padding > camX + vw
    || Math.max(left.y, right.y) + padding < camY || Math.min(left.y, right.y) - padding > camY + vh) return;
  const leftTop = { x: left.x - camX, y: left.y - camY - rise }, rightTop = { x: right.x - camX, y: right.y - camY - rise };
  ctx.save(); ctx.lineCap = 'round';
  const stroke = (color, width, from, to, dy = 0) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    ctx.moveTo(from.x, from.y + dy); ctx.lineTo(to.x, to.y + dy); ctx.stroke();
  };
  for (const [top, base] of [[leftTop, left], [rightTop, right]]) stroke('#b3261e', 5, top, { x: base.x - camX, y: base.y - camY - 4 });
  stroke('#b3261e', 8, leftTop, rightTop);
  stroke('#d4af37', 2, leftTop, rightTop, 1);
  stroke('#2f7a5c', 4, leftTop, rightTop, -6);
  stroke('#d4af37', 1.5, leftTop, rightTop, -9);
  ctx.restore();
}
function drawFacade(b, px, py, W, H, L) {
  if (b.face < 0) return;
  if (b.style === 'chinashop') return drawChinaSigns(b, px, py, W, H, L);
  if (b.style === 'shop' || b.style === 'workshop') {
    const c1 = AWNING_COLS[b.h % AWNING_COLS.length], c2 = '#ece7db';
    if (b.face === 0) for (let sx = px + 2, k = 0; sx < px + W - 4; sx += 6, k++) { ctx.fillStyle = k & 1 ? c2 : c1; ctx.fillRect(sx, py + H - L - 2, 6, 6); }
    else if (b.face === 1) for (let sy = py + 2, k = 0; sy < py + H - L - 4; sy += 6, k++) { ctx.fillStyle = k & 1 ? c2 : c1; ctx.fillRect(px + W - L - 2, sy, 6, 6); }
    else if (b.face === 2) for (let sy = py + 2, k = 0; sy < py + H - 6; sy += 6, k++) { ctx.fillStyle = k & 1 ? c2 : c1; ctx.fillRect(px, sy, 5, 6); }
    else for (let sx = px + 2, k = 0; sx < px + W - 6; sx += 6, k++) { ctx.fillStyle = k & 1 ? c2 : c1; ctx.fillRect(sx, py, 6, 5); }
  } else {
    ctx.fillStyle = '#2b2622';
    if (b.face === 0) ctx.fillRect(px + W / 2 - 4, py + H - L + 1, 8, L - 2);
    else if (b.face === 1) ctx.fillRect(px + W - L + 1, py + H / 2 - 4, L - 2, 8);
  }
}
function drawMarkings() {
  ctx.save();
  ctx.strokeStyle = '#e8c84a'; ctx.lineWidth = 2; ctx.setLineDash([12, 14]); ctx.lineCap = 'butt';
  for (const e of edges) {
    const A = nodes[e.a], B = nodes[e.b];
    const minx = Math.min(A.x, B.x, e.cx) - 40, maxx = Math.max(A.x, B.x, e.cx) + 40;
    const miny = Math.min(A.y, B.y, e.cy) - 40, maxy = Math.max(A.y, B.y, e.cy) + 40;
    if (maxx < camX || minx > camX + vw || maxy < camY || miny > camY + vh) continue;
    const steps = Math.max(8, Math.ceil(e.len / (T * 0.6)));
    ctx.beginPath();
    for (let s = 0; s <= steps; s++) {
      const p = bez(A, B, e.cx, e.cy, s / steps);
      const sx = p.x - camX, sy = p.y - camY;
      if (s === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }
  ctx.restore();
}
function drawRoadDecals() {
  for (const d of roadDeco) {
    const sx = d.x - camX, sy = d.y - camY;
    if (sx < -40 || sy < -40 || sx > vw + 40 || sy > vh + 40) continue;
    if (d.kind === 0) {
      ctx.fillStyle = '#23262b'; ctx.beginPath(); ctx.arc(sx, sy, 5.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.15)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, 5.5, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx - 3, sy); ctx.lineTo(sx + 3, sy); ctx.stroke();
    } else if (d.kind === 1) {
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(d.a);
      ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(-16, -9, 32, 18);
      ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(-16, -9, 32, 2);
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(16,14,24,.18)';
      ctx.beginPath(); ctx.ellipse(sx, sy, 9, 6, d.a, 0, TAU); ctx.fill();
    }
  }
}
function drawCrosswalks() {
  ctx.fillStyle = 'rgba(226,232,238,.75)';
  for (const c of crosswalks) {
    const sx = c.x - camX, sy = c.y - camY;
    if (sx < -90 || sy < -90 || sx > vw + 90 || sy > vh + 90) continue;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(c.a);
    for (let off = -HALF_ROAD + 9; off <= HALF_ROAD - 9; off += 11) ctx.fillRect(-8, off - 2.5, 16, 5);
    ctx.restore();
  }
}
