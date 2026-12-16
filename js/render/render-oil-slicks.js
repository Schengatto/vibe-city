const OIL_FADE_FRAMES = 180;
const OIL_VIEW_MARGIN = 40;

function oilSlickInView(screenX, screenY) {
  return screenX > -OIL_VIEW_MARGIN && screenY > -OIL_VIEW_MARGIN && screenX < vw + OIL_VIEW_MARGIN && screenY < vh + OIL_VIEW_MARGIN;
}

function drawOilSlick(slick) {
  const x = slick.x - camX, y = slick.y - camY;
  if (!oilSlickInView(x, y)) return;
  const radius = OIL_SLICK.radius;
  ctx.globalAlpha = clamp(slick.life / OIL_FADE_FRAMES, 0, 1);
  ctx.fillStyle = '#0b0b10';
  ctx.beginPath(); ctx.ellipse(x, y, radius, radius * 0.72, 0.4, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(120,90,200,.35)';
  ctx.beginPath(); ctx.ellipse(x - radius * 0.25, y - radius * 0.2, radius * 0.45, radius * 0.22, 0.4, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}

function drawOilSlicks() {
  for (const slick of oilSlicks) drawOilSlick(slick);
}
