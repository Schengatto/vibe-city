function drawShadow(x, y, w, h) { ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(x, y, w, h, 0, 0, TAU); ctx.fill(); }

function drawDecals() {
  for (const d of decals) {
    ctx.globalAlpha = clamp(d.life / (60 * 6), 0, 0.6);
    ctx.fillStyle = '#7a1620'; ctx.beginPath(); ctx.arc(d.x - camX, d.y - camY, d.r, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
}
function drawPickups() {
  for (const k of pickups) {
    const x = k.x - camX, y = k.y - camY - Math.sin(k.t) * 2;
    ctx.globalAlpha = k.life < 90 ? clamp(k.life / 90, 0, 1) : 1;
    ctx.fillStyle = '#2fbf4a'; roundRect(x - 8, y - 6, 16, 12, 3); ctx.fill();
    ctx.fillStyle = '#1a8a30'; ctx.font = 'bold 11px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('$', x, y + 1);
    ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
  }
}
function drawCoins() {
  for (const k of coins) {
    const x = k.x - camX, y = k.y - camY - Math.sin(k.bob) * 2;
    if (x < -20 || y < -20 || x > vw + 20 || y > vh + 20) continue;
    const sw = Math.abs(Math.cos(k.spin));
    drawShadow(x, y + 7, 6, 2.5);
    ctx.fillStyle = '#b8860b'; ctx.beginPath(); ctx.ellipse(x, y + 1.5, 7 * sw + 1.5, 8.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd23a'; ctx.beginPath(); ctx.ellipse(x, y, 7 * sw + 1, 8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffe98a'; ctx.beginPath(); ctx.ellipse(x, y, Math.max(0, 7 * sw - 1.5), 6, 0, 0, TAU); ctx.fill();
    if (sw > 0.35) {
      ctx.fillStyle = '#a9770a'; ctx.font = 'bold 9px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('€', x, y + 0.5);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
  }
}
const CRATE_ICONS = { [VEST_CRATE]: '🦺', [OIL_CRATE]: '🛢️', [CARGUN_CRATE]: '🎯' };
function drawCrateBox(x, y) {
  drawShadow(x, y + 9, 11, 3);
  ctx.fillStyle = '#8a5a2e'; roundRect(x - 11, y - 10, 22, 20, 3); ctx.fill();
  ctx.strokeStyle = '#4e3119'; ctx.lineWidth = 2; roundRect(x - 11, y - 10, 22, 20, 3); ctx.stroke();
}
function drawCrates() {
  for (const crate of crates) {
    const x = crate.x - camX, y = crate.y - camY;
    if (x < -20 || y < -20 || x > vw + 20 || y > vh + 20) continue;
    const icon = CRATE_ICONS[crate.k] || (WEAPONS[crate.k] && WEAPONS[crate.k].icon);
    if (!icon) continue;
    drawCrateBox(x, y);
    ctx.font = '13px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(icon, x, y + 1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
}
function drawSpawnShield(x, y) {
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.2);
  ctx.fillStyle = `rgba(110,190,255,${0.12 + 0.1 * pulse})`;
  ctx.strokeStyle = 'rgba(150,215,255,.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 17, 0, TAU); ctx.fill(); ctx.stroke();
}
function drawTrafficLights() {
  const col = { green: '#37e05a', yellow: '#ffd23a', red: '#ff4040' }, o = HALF_ROAD * 0.72;
  for (const nd of bucketItemsInView(worldNodeBuckets, nodes, 30)) {
    if (!nd.signal || nd.sharesSignalOf !== undefined) continue;
    const x = nd.x - camX, y = nd.y - camY;
    if (x < -30 || y < -30 || x > vw + 30 || y > vh + 30) continue;
    signalHead(x - o, y, hState, col, true);
    signalHead(x + o, y, hState, col, true);
    signalHead(x, y - o, vState, col, false);
    signalHead(x, y + o, vState, col, false);
  }
}
function signalHead(x, y, state, col, horiz) {
  const order = ['red', 'yellow', 'green'];
  const w = horiz ? 15 : 7, h = horiz ? 7 : 15;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,.45)'; roundRect(-w / 2, -h / 2 + 1.5, w + 2, h + 2, 2.5); ctx.fill();
  ctx.fillStyle = '#16181e'; roundRect(-w / 2, -h / 2, w, h, 2.5); ctx.fill();
  for (let i = 0; i < 3; i++) {
    const key = order[i], on = key === state;
    const off = key === 'red' ? '#401414' : key === 'yellow' ? '#3d3810' : '#123d1c';
    const t = (i - 1) * 4.5, lx = horiz ? t : 0, ly = horiz ? 0 : t;
    ctx.fillStyle = on ? col[key] : off; ctx.beginPath(); ctx.arc(lx, ly, 2, 0, TAU); ctx.fill();
    if (on) { ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.arc(lx, ly, 4, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
  }
  ctx.restore();
}
