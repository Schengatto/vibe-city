const STORAGE_TANK_MIN_SIZE = 24;
function drawStorageTank(cx, cy, radius, shadowLength) {
  drawRoundPropShadow(cx, cy, radius, shadowLength);
  const shell = ctx.createRadialGradient(cx - radius * 0.35, cy - radius * 0.35, 0, cx, cy, radius);
  shell.addColorStop(0, '#f7f8f8'); shell.addColorStop(0.7, '#d5d9dc'); shell.addColorStop(1, '#8e979f');
  ctx.fillStyle = shell; ctx.beginPath(); ctx.arc(cx, cy, radius, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(70,80,90,.30)'; ctx.lineWidth = 1; ctx.beginPath();
  for (let seam = 0; seam < 8; seam++) {
    const angle = seam * TAU / 8;
    ctx.moveTo(cx + Math.cos(angle) * radius * 0.22, cy + Math.sin(angle) * radius * 0.22);
    ctx.lineTo(cx + Math.cos(angle) * (radius - 1), cy + Math.sin(angle) * (radius - 1));
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(60,70,80,.45)'; ctx.beginPath(); ctx.arc(cx, cy, radius * 0.7, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#d9a43a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, radius - 1.5, -0.35 * Math.PI, 0.15 * Math.PI); ctx.stroke();
  ctx.strokeStyle = '#55606a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, radius - 0.5, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#4b535b'; ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.5, radius * 0.16), 0, TAU); ctx.fill();
}
function drawSiloCap(cx, cy, radius) {
  ctx.fillStyle = '#6f746c'; ctx.beginPath(); ctx.arc(cx, cy, radius, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e4e2d8'; ctx.beginPath(); ctx.arc(cx, cy, radius, 0.75 * Math.PI, 1.75 * Math.PI); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,44,40,.32)'; ctx.lineWidth = 1; ctx.beginPath();
  for (let rib = 0; rib < 8; rib++) {
    const angle = rib * TAU / 8;
    ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(angle) * (radius - 1), cy + Math.sin(angle) * (radius - 1));
  }
  ctx.stroke();
  ctx.strokeStyle = '#4f5550'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, radius - 0.5, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#eef0ea'; ctx.beginPath(); ctx.arc(cx - 0.5, cy - 0.5, Math.max(1, radius * 0.18), 0, TAU); ctx.fill();
}
function drawSiloGroup(x, y, w, h, shadowLength) {
  const horizontal = w >= h, diameter = Math.min(w, h), length = Math.max(w, h);
  const count = Math.max(2, Math.floor(length / diameter)), step = length / count, radius = Math.min(diameter, step) / 2;
  const centers = Array.from({ length: count }, (unused, index) => horizontal
    ? [x + step * (index + 0.5), y + h / 2] : [x + w / 2, y + step * (index + 0.5)]);
  for (const [cx, cy] of centers) drawRoundPropShadow(cx, cy, radius, shadowLength);
  for (const [cx, cy] of centers) drawSiloCap(cx, cy, radius);
  ctx.strokeStyle = '#3e4348'; ctx.lineWidth = 2; ctx.beginPath();
  ctx.moveTo(centers[0][0], centers[0][1]); ctx.lineTo(centers[count - 1][0], centers[count - 1][1]); ctx.stroke();
}
