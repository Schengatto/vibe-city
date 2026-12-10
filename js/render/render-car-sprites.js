const CAR_SPRITE_ANGLE_STEPS = 64;
const CAR_SPRITE_ANGLE_STEP = Math.PI * 2 / CAR_SPRITE_ANGLE_STEPS;
const CAR_SPRITE_MARGIN = 8;
const CAR_SPRITE_CACHE_LIMIT = 256;
const carSprites = new Map();
registerCanvasCacheReset(() => carSprites.clear());

function carSpriteAngleIndex(angle) {
  const index = Math.round(angle / CAR_SPRITE_ANGLE_STEP) % CAR_SPRITE_ANGLE_STEPS;
  return index < 0 ? index + CAR_SPRITE_ANGLE_STEPS : index;
}
function carSpriteDriverLook(c) {
  if (c.driver === 'player') return playerOutfit(player).shirt;
  return c.driver ? 'driven' : '';
}
function carSpriteKey(c, angleIndex) {
  const dentSeed = c.dents ? (c.netId != null ? c.netId : c.id) : '';
  return [
    c.color, c.livery, c.w, c.h, c.role, c.wasPolice ? 1 : 0, c.cargo, c.riderShirt, c.helmet,
    c.isTaxi ? t('lm.taxi') : '', c.dents || 0, dentSeed, carSpriteDriverLook(c), angleIndex,
  ].join('|');
}
function bakeCarSprite(c, angle) {
  const reach = Math.ceil(Math.hypot(c.w, c.h) / 2) + CAR_SPRITE_MARGIN;
  const canvasEl = document.createElement('canvas');
  canvasEl.width = canvasEl.height = reach * 2;
  const screenCtx = ctx;
  ctx = canvasEl.getContext('2d');
  ctx.translate(reach, reach);
  try { drawCarBody(c, angle); } finally { ctx = screenCtx; }
  return { canvasEl, reach };
}
function cachedCarSprite(c, angleIndex) {
  const key = carSpriteKey(c, angleIndex);
  let sprite = carSprites.get(key);
  if (sprite) return sprite;
  sprite = bakeCarSprite(c, angleIndex * CAR_SPRITE_ANGLE_STEP);
  if (carSprites.size >= CAR_SPRITE_CACHE_LIMIT) carSprites.delete(carSprites.keys().next().value);
  carSprites.set(key, sprite);
  return sprite;
}
function drawCarSprite(c, x, y) {
  const angleIndex = carSpriteAngleIndex(c.angle);
  const sprite = cachedCarSprite(c, angleIndex);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(c.angle - angleIndex * CAR_SPRITE_ANGLE_STEP);
  ctx.drawImage(sprite.canvasEl, -sprite.reach, -sprite.reach);
  ctx.restore();
}
