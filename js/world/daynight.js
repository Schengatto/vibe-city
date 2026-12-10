const DAY_DURATION_FRAMES = 18000;
const NIGHT_DURATION_FRAMES = 10800;
const DAY_CYCLE_FRAMES = DAY_DURATION_FRAMES + NIGHT_DURATION_FRAMES;

const DAY_NIGHT_KEYFRAMES = [
  { frame: 0,     r: 255, g: 255, b: 255, light: 0 },
  { frame: 14400, r: 255, g: 255, b: 255, light: 0 },
  { frame: 16200, r: 255, g: 170, b: 120, light: 0.4 },
  { frame: 18000, r: 70,  g: 85,  b: 140, light: 1 },
  { frame: 27000, r: 70,  g: 85,  b: 140, light: 1 },
  { frame: 27900, r: 230, g: 190, b: 200, light: 0.4 },
  { frame: 28800, r: 255, g: 255, b: 255, light: 0 },
];

const NIGHT_FULL_FRAME = DAY_NIGHT_KEYFRAMES.find(keyframe => keyframe.light === 1).frame;

function dayCycleFrame(elapsedFrames) {
  return ((Math.floor(elapsedFrames) % DAY_CYCLE_FRAMES) + DAY_CYCLE_FRAMES) % DAY_CYCLE_FRAMES;
}

function dayNightAmbient(cycleFrame) {
  let next = 1;
  while (DAY_NIGHT_KEYFRAMES[next].frame < cycleFrame) next++;
  const from = DAY_NIGHT_KEYFRAMES[next - 1], to = DAY_NIGHT_KEYFRAMES[next];
  const progress = (cycleFrame - from.frame) / (to.frame - from.frame);
  const mix = (a, b) => a + (b - a) * progress;
  return {
    r: Math.round(mix(from.r, to.r)),
    g: Math.round(mix(from.g, to.g)),
    b: Math.round(mix(from.b, to.b)),
    light: mix(from.light, to.light),
  };
}

const NIGHT_LIGHT_SCALE = 0.5;
const NIGHT_LAMP_RADIUS = 65;
const NIGHT_LAMP_CORE_ALPHA = 0.55;
const NIGHT_LANTERN_RADIUS = 30;
const NIGHT_WINDOW_RADIUS = 20;
const NIGHT_WINDOW_MID_RATIO = 0.7;
const NIGHT_FIRE_RADIUS = 110;
const NIGHT_BLAST_RADIUS = 48;
const NIGHT_ROCKET_RADIUS = 36;
const NIGHT_BLAST_COLORS = new Set(['#ffe14a', '#ff5a2a']);

const nightLightMap = { canvas: null, context: null };
const nightLightSprites = { lamps: null, lantern: null, window: null, fire: null, blast: null, rocket: null, headlight: null, headlamp: null };
registerCanvasCacheReset(() => { for (const spriteName in nightLightSprites) nightLightSprites[spriteName] = null; });

function nightLightCreateCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function buildNightLightSprite(worldRadius, rgb, coreAlpha = 1, midRatio = 0.4) {
  const radius = worldRadius * NIGHT_LIGHT_SCALE;
  const canvas = nightLightCreateCanvas(radius * 2, radius * 2);
  const spriteContext = canvas.getContext('2d');
  const gradient = spriteContext.createRadialGradient(radius, radius, 0, radius, radius, radius);
  gradient.addColorStop(0, `rgba(${rgb},${coreAlpha})`);
  gradient.addColorStop(0.45, `rgba(${rgb},${coreAlpha * midRatio})`);
  gradient.addColorStop(1, `rgba(${rgb},0)`);
  spriteContext.fillStyle = gradient;
  spriteContext.fillRect(0, 0, radius * 2, radius * 2);
  return canvas;
}

function nightLightRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return `${value >> 16},${(value >> 8) & 255},${value & 255}`;
}

function nightLampSprite(color) {
  if (!nightLightSprites.lamps.has(color)) nightLightSprites.lamps.set(color, buildNightLightSprite(NIGHT_LAMP_RADIUS, nightLightRgb(color), NIGHT_LAMP_CORE_ALPHA));
  return nightLightSprites.lamps.get(color);
}

function nightLightEnsureSprites() {
  if (nightLightSprites.lamps) return;
  nightLightSprites.lamps = new Map();
  nightLightSprites.lantern = buildNightLightSprite(NIGHT_LANTERN_RADIUS, nightLightRgb(DISTRICT_PALETTE[CHINATOWN].lamp));
  nightLightSprites.window = buildNightLightSprite(NIGHT_WINDOW_RADIUS, '255,200,110', 1, NIGHT_WINDOW_MID_RATIO);
  nightLightSprites.fire = buildNightLightSprite(NIGHT_FIRE_RADIUS, '255,130,50');
  nightLightSprites.blast = buildNightLightSprite(NIGHT_BLAST_RADIUS, '255,170,60');
  nightLightSprites.rocket = buildNightLightSprite(NIGHT_ROCKET_RADIUS, '255,160,60');
  nightLightSprites.headlight = buildNightHeadlightSprite(NIGHT_HEADLIGHT_HALF_ANGLE, NIGHT_HEADLIGHT_CORE_ALPHA);
  nightLightSprites.headlamp = buildNightHeadlightSprite(NIGHT_HEADLAMP_HALF_ANGLE, NIGHT_HEADLAMP_CORE_ALPHA);
}

function nightLightPrepareMap() {
  const width = Math.ceil(vw * NIGHT_LIGHT_SCALE), height = Math.ceil(vh * NIGHT_LIGHT_SCALE);
  if (!nightLightMap.canvas) {
    nightLightMap.canvas = nightLightCreateCanvas(width, height);
    nightLightMap.context = nightLightMap.canvas.getContext('2d');
  } else if (nightLightMap.canvas.width !== width || nightLightMap.canvas.height !== height) {
    nightLightMap.canvas.width = width;
    nightLightMap.canvas.height = height;
  }
  nightLightEnsureSprites();
  return nightLightMap.context;
}

function nightLightOnScreen(worldX, worldY, margin) {
  const x = worldX - camX, y = worldY - camY;
  return x >= -margin && y >= -margin && x <= vw + margin && y <= vh + margin;
}

function nightLightBlit(lightContext, sprite, worldX, worldY, scale) {
  const width = sprite.width * scale, height = sprite.height * scale;
  lightContext.drawImage(sprite, (worldX - camX) * NIGHT_LIGHT_SCALE - width / 2, (worldY - camY) * NIGHT_LIGHT_SCALE - height / 2, width, height);
}

function nightLightBlitBucket(lightContext, bucket, sprite, margin) {
  const firstRow = Math.max(0, Math.floor((camY - margin) / T));
  const lastRow = Math.min(MAP_H - 1, Math.floor((camY + vh + margin) / T));
  if (firstRow > lastRow) return;
  const { points, rowStart } = bucket;
  for (let index = rowStart[firstRow], end = rowStart[lastRow + 1]; index < end; index++) {
    const point = points[index];
    if (nightLightOnScreen(point.x, point.y, margin)) nightLightBlit(lightContext, sprite, point.x, point.y, 1);
  }
}

function drawNightLightSources(lightContext) {
  for (const { color, bucket } of nightLightLampGroups()) nightLightBlitBucket(lightContext, bucket, nightLampSprite(color), NIGHT_LAMP_RADIUS);
  nightLightBlitBucket(lightContext, nightLightLanternBucket(), nightLightSprites.lantern, NIGHT_LANTERN_RADIUS);
  nightLightBlitBucket(lightContext, nightLightWindowBucket(), nightLightSprites.window, NIGHT_WINDOW_RADIUS);
  drawNightHeadlights(lightContext);
  const flicker = 0.9 + 0.1 * Math.sin(frame * 0.3);
  for (const fire of fires) if (nightLightOnScreen(fire.x, fire.y, NIGHT_FIRE_RADIUS)) nightLightBlit(lightContext, nightLightSprites.fire, fire.x, fire.y, flicker);
  for (const rocket of rockets) if (nightLightOnScreen(rocket.x, rocket.y, NIGHT_ROCKET_RADIUS)) nightLightBlit(lightContext, nightLightSprites.rocket, rocket.x, rocket.y, 1);
  for (const particle of parts) {
    if (particle.life > 3 && NIGHT_BLAST_COLORS.has(particle.color) && nightLightOnScreen(particle.x, particle.y, NIGHT_BLAST_RADIUS)) {
      nightLightBlit(lightContext, nightLightSprites.blast, particle.x, particle.y, 1);
    }
  }
}

const NIGHT_LOW_TINT_ALPHA = 0.55;

function drawDayNightLowTint(ambient) {
  ctx.globalAlpha = NIGHT_LOW_TINT_ALPHA * ambient.light;
  ctx.fillStyle = `rgb(${ambient.r},${ambient.g},${ambient.b})`;
  ctx.fillRect(0, 0, vw, vh);
  ctx.globalAlpha = 1;
}

function drawDayNight() {
  const forced = TUNING.forceNight && !netActive();
  const pinned = typeof raceAmbientFrame === 'function' ? raceAmbientFrame() : null;
  if ((!dayNightOn && !forced && pinned === null) || vw <= 0 || vh <= 0) return;
  const ambient = dayNightAmbient(pinned !== null ? pinned : forced ? NIGHT_FULL_FRAME : dayCycleFrame(dayNightElapsedFrames(performance.now())));
  if (ambient.r === 255 && ambient.g === 255 && ambient.b === 255) return;
  if (graphicsLow) { drawDayNightLowTint(ambient); return; }
  const lightContext = nightLightPrepareMap();
  lightContext.fillStyle = `rgb(${ambient.r},${ambient.g},${ambient.b})`;
  lightContext.fillRect(0, 0, nightLightMap.canvas.width, nightLightMap.canvas.height);
  lightContext.globalCompositeOperation = 'lighter';
  lightContext.globalAlpha = ambient.light;
  drawNightLightSources(lightContext);
  lightContext.globalCompositeOperation = 'source-over';
  lightContext.globalAlpha = 1;
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(nightLightMap.canvas, 0, 0, vw, vh);
  ctx.globalCompositeOperation = 'source-over';
}
