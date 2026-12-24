const STORY_GUIDE_COLOR = '#ffd23a';
const STORY_TRIGGER_COLORS = { phone: '#ffd23a', person: '#4fe0c0', car: '#ff9a3a' };
const STORY_MARKER_CULL = 40;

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

function storyMapDots() {
  if (!isStoryAvailable()) return [];
  const runningId = storyMission ? storyMission.def.id : 0;
  return storyTriggerSpots().filter(spot => spot.id !== runningId).map(({ x, y, color }) => ({ x, y, color }));
}

function drawStoryMarker(spot) {
  const x = spot.x - camX, y = spot.y - camY;
  if (x < -STORY_MARKER_CULL || y < -STORY_MARKER_CULL || x > vw + STORY_MARKER_CULL || y > vh + STORY_MARKER_CULL) return;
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

function drawStoryWorld() {
  if (!isStoryAvailable() || isStoryActive()) return;
  for (const spot of storyTriggerSpots()) if (spot.type !== 'phone') drawStoryMarker(spot);
}

function storyJobsBusy() {
  return taxiActive() || pizzaActive() || rescueActive() || patrolActive() || firejobActive() || truckerActive()
    || (typeof phoneFetch !== 'undefined' && !!phoneFetch);
}

function nearestStoryTrigger() {
  let nearest = null, nearestDistance = Infinity;
  for (const spot of storyTriggerSpots()) {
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
