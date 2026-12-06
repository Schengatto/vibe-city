const NIGHT_HEADLIGHT_REACH = 120;
const NIGHT_HEADLIGHT_HALF_ANGLE = 0.5;
const NIGHT_HEADLIGHT_CORE_ALPHA = 0.9;
const NIGHT_HEADLAMP_HALF_ANGLE = 0.4;
const NIGHT_HEADLAMP_CORE_ALPHA = 0.6;
const NIGHT_HEADLAMP_EDGE_INSET = 5;

function buildNightHeadlightSprite(halfAngle, coreAlpha) {
  const reach = NIGHT_HEADLIGHT_REACH * NIGHT_LIGHT_SCALE;
  const canvas = nightLightCreateCanvas(reach, reach * 2);
  const spriteContext = canvas.getContext('2d');
  const gradient = spriteContext.createRadialGradient(0, reach, 0, 0, reach, reach);
  gradient.addColorStop(0, `rgba(255,255,235,${coreAlpha})`);
  gradient.addColorStop(1, 'rgba(255,255,235,0)');
  spriteContext.fillStyle = gradient;
  spriteContext.beginPath();
  spriteContext.moveTo(0, reach);
  spriteContext.arc(0, reach, reach, -halfAngle, halfAngle);
  spriteContext.closePath();
  spriteContext.fill();
  return canvas;
}

function nightLightBeam(lightContext, sprite, x, y, angle, forward, sideways) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const originX = x + cos * forward - sin * sideways, originY = y + sin * forward + cos * sideways;
  if (!nightLightOnScreen(originX, originY, NIGHT_HEADLIGHT_REACH)) return;
  lightContext.setTransform(cos, sin, -sin, cos, (originX - camX) * NIGHT_LIGHT_SCALE, (originY - camY) * NIGHT_LIGHT_SCALE);
  lightContext.drawImage(sprite, 0, -sprite.height / 2);
}

function nightLightHeadlight(lightContext, x, y, angle, length) {
  nightLightBeam(lightContext, nightLightSprites.headlight, x, y, angle, length / 2, 0);
}

function nightLightCarHeadlamps(lightContext, car) {
  const front = (car.w || 24) / 2, lampOffset = (car.h || 24) / 2 - NIGHT_HEADLAMP_EDGE_INSET;
  if (!headlampBroken(car.dents, DENT_ZONE.left)) nightLightBeam(lightContext, nightLightSprites.headlamp, car.x, car.y, car.angle, front, -lampOffset);
  if (!headlampBroken(car.dents, DENT_ZONE.right)) nightLightBeam(lightContext, nightLightSprites.headlamp, car.x, car.y, car.angle, front, lampOffset);
}

function nightLightCarHeadlight(lightContext, car) {
  if (!car.driver && car.role === 'parked') return;
  if (car.isBike) nightLightHeadlight(lightContext, car.x, car.y, car.angle, car.w || 24);
  else nightLightCarHeadlamps(lightContext, car);
}

function drawNightHeadlights(lightContext) {
  for (const car of cars) nightLightCarHeadlight(lightContext, car);
  if (netActive()) {
    for (const ghost of net.players.values()) if (ghost.car && !ghost.down && (!net.authoritative || ghost.seen)) nightLightCarHeadlight(lightContext, ghost.car);
    for (const car of net.remoteCops.values()) nightLightCarHeadlight(lightContext, car);
  }
  for (const segment of train.segs) if (segment.loco) nightLightHeadlight(lightContext, segment.cx, segment.cy, segment.angle, segment.w);
  lightContext.setTransform(1, 0, 0, 1, 0, 0);
}
