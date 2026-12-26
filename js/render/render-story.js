const STORY_GUIDE_COLOR = '#ffd23a';
const STORY_TRIGGER_COLORS = { phone: '#ffd23a', person: '#4fe0c0', car: '#ff9a3a' };
const STORY_MARKER_CULL = 40;
const STORY_BOOTH_BODY_COLOR = '#b3302a';
const STORY_BOOTH_ROOF_COLOR = '#6e1c18';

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

function drawStoryMarker(spot) {
  const x = spot.x - camX, y = spot.y - camY;
  if (!isStoryScreenSpotVisible(x, y)) return;
  const pulse = 15 + Math.sin(frame * 0.12) * 3;
  ctx.strokeStyle = spot.color; ctx.fillStyle = spot.color; ctx.lineWidth = 3;
  ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.arc(x, y, pulse, 0, TAU); ctx.stroke();
  ctx.globalAlpha = 0.2;
  ctx.beginPath(); ctx.arc(x, y, pulse, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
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

function drawStoryGaragePad() {
  if (storyMission.step.place !== 'salGarage' || typeof drawGaragePad !== 'function') return;
  const garage = storyPlace('salGarage');
  drawGaragePad(garage.x, garage.y);
}

function drawStoryWorld() {
  if (!isStoryAvailable()) return;
  if (isStoryActive()) { drawStoryGaragePad(); return; }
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
  const seconds = Math.max(0, Math.ceil((storyMission.deadlineFrame - matchElapsedFrames) / STORY_TICKS_PER_SECOND));
  return ` · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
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
  if (isStoryActive()) { drawStoryMissionGuide(); return; }
  if (isStoryBusy() || storyJobsBusy() || missionLineFrameText) return;
  const trigger = nearestStoryTrigger();
  if (trigger) drawGuide(trigger, STORY_GUIDE_COLOR, '');
}
