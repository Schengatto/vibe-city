const STORY_GUIDE_COLOR = '#ffd23a';
const STORY_TRIGGER_COLORS = { phone: '#ffd23a', person: '#4fe0c0', car: '#ff9a3a' };
const STORY_MARKER_CULL = 40;
const STORY_MARKER_RADIUS = 15;
const STORY_BOOTH_BODY_COLOR = '#b3302a';
const STORY_BOOTH_ROOF_COLOR = '#6e1c18';
const STORY_DRAWINGS = {};
const STORY_OVERLAYS = {};

let storySpotsProgress = null;
let storySpotsCache = [];

function storyTriggerSpots() {
  if (storySpotsProgress === storyProgress) return storySpotsCache;
  storySpotsProgress = storyProgress;
  storySpotsCache = availableStoryMissions(storyProgress).map(def => {
    const place = storyPlace(def.trigger.place);
    return { id: def.id, optional: !!def.optional, type: def.trigger.type, color: STORY_TRIGGER_COLORS[def.trigger.type], x: place.x, y: place.y, angle: place.angle || 0 };
  });
  return storySpotsCache;
}

function storyOpenSpots() {
  return storyTriggerSpots().filter(spot => !storyLostSpots[spot.id]);
}

function storyMapDots() {
  if (!isStoryAvailable()) return [];
  const runningId = storyMission ? storyMission.def.id : 0;
  return storyOpenSpots().filter(spot => spot.id !== runningId).map(({ x, y, color }) => ({ x, y, color }));
}

function isStoryScreenSpotVisible(x, y) {
  return x >= -STORY_MARKER_CULL && y >= -STORY_MARKER_CULL && x <= vw + STORY_MARKER_CULL && y <= vh + STORY_MARKER_CULL;
}

function drawStoryBooth(spot) {
  const x = spot.x - camX, y = spot.y - camY;
  if (!isStoryScreenSpotVisible(x, y)) return;
  const shake = spot.id === storyRingSpotId ? Math.sin(frame * 1.9) * 1.5 : 0;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x + 3, y + 6, 9, 6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = STORY_BOOTH_BODY_COLOR; ctx.fillRect(x - 7 + shake, y - 11, 14, 20);
  ctx.fillStyle = 'rgba(190,230,255,.8)'; ctx.fillRect(x - 5 + shake, y - 8, 10, 11);
  ctx.fillStyle = STORY_BOOTH_ROOF_COLOR; ctx.fillRect(x - 8 + shake, y - 13, 16, 3); ctx.fillRect(x - 5 + shake, y + 5, 10, 2);
  ctx.fillStyle = spot.color; ctx.fillRect(x - 1 + shake, y - 6, 2, 6);
}

function drawStoryPulseRing(x, y, color, radius) {
  const pulse = radius + Math.sin(frame * 0.12) * 3;
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 3;
  ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.arc(x, y, pulse, 0, TAU); ctx.stroke();
  ctx.globalAlpha = 0.2;
  ctx.beginPath(); ctx.arc(x, y, pulse, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}

function drawStoryMarker(spot) {
  const x = spot.x - camX, y = spot.y - camY;
  if (!isStoryScreenSpotVisible(x, y)) return;
  drawStoryPulseRing(x, y, spot.color, STORY_MARKER_RADIUS);
  if (spot.type === 'person') {
    ctx.font = 'bold 16px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', x, y + 1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    return;
  }
  ctx.save(); ctx.translate(x, y); ctx.rotate(spot.angle);
  ctx.fillRect(-9, -5, 18, 10);
  ctx.restore();
}

function registerStoryDrawing(key, draw) {
  STORY_DRAWINGS[key] = draw;
}

function registerStoryOverlay(key, draw) {
  STORY_OVERLAYS[key] = draw;
}

function drawStoryGaragePad(step) {
  if (step.place !== 'salGarage' || typeof drawGaragePad !== 'function') return;
  const garage = storyPlace('salGarage');
  drawGaragePad(garage.x, garage.y);
}

function drawStoryStepBooth(step) {
  const { x, y } = storyPlace(step.place);
  drawStoryBooth({ x, y, color: STORY_TRIGGER_COLORS.phone });
}

registerStoryDrawing('place', drawStoryGaragePad);
registerStoryDrawing('booth', drawStoryStepBooth);

function drawStoryStepRegistry(registry) {
  const { step } = storyMission;
  Object.keys(registry)
    .filter(key => step.type === key || step[key])
    .forEach(key => registry[key](step, storyMission));
}

function drawStoryWorld() {
  if (!isStoryAvailable()) return;
  if (isStoryActive()) { drawStoryStepRegistry(STORY_DRAWINGS); return; }
  for (const spot of storyOpenSpots()) {
    if (spot.type === 'phone') drawStoryBooth(spot); else drawStoryMarker(spot);
  }
}

function storyJobsBusy() {
  return taxiActive() || pizzaActive() || rescueActive() || patrolActive() || firejobActive() || truckerActive()
    || (typeof phoneFetch !== 'undefined' && !!phoneFetch);
}

function nearestStoryTrigger() {
  let nearest = null, nearestDistance = Infinity;
  for (const spot of storyOpenSpots()) {
    const distance = dist(player.x, player.y, spot.x, spot.y);
    if (spot.optional || distance >= nearestDistance) continue;
    nearest = spot; nearestDistance = distance;
  }
  return nearest;
}

function storyTimeLeftText() {
  return ` · ${storyClockText(storyMission.deadlineFrame)}`;
}

function drawStoryMissionGuide() {
  const { step, deadlineFrame } = storyMission;
  const stepCar = step.vehicle && step.type !== 'board' ? storyVehicle(step.vehicle) : null;
  const needsCar = !!stepCar && player.car !== stepCar;
  const line = (needsCar ? t('story.need.vehicle') : storyMissionLine()) + (deadlineFrame === null ? '' : storyTimeLeftText());
  const target = needsCar ? stepCar : storyMissionTarget();
  if (target) drawGuide(target, STORY_GUIDE_COLOR, line); else queueMissionLine(line);
}

function drawStoryGuide() {
  if (!isStoryAvailable()) return;
  if (isStoryActive()) { drawStoryMissionGuide(); drawStoryStepRegistry(STORY_OVERLAYS); return; }
  if (isStoryBusy() || storyJobsBusy() || missionLineFrameText) return;
  const trigger = nearestStoryTrigger();
  if (trigger) drawGuide(trigger, STORY_GUIDE_COLOR, '');
}
