const STORY_CRATE_RING_RADIUS = 21;
const STORY_OIL_SPOT_COLOR = 'rgba(14,11,16,.65)';
const STORY_OIL_SPOT_RADIUS = 7;
const STORY_OIL_SPOT_SIZES = 3;
const STORY_OIL_STREAK_COLOR = 'rgba(14,11,16,.5)';
const STORY_OIL_STREAK_WIDTH = 4;
const STORY_BLOCKADE_OPEN_COLOR = '#ffd23a';
const STORY_BLOCKADE_HELD_COLOR = '#4ade80';
const STORY_BLOCKADE_SHADE_COLOR = 'rgba(0,0,0,.6)';
const STORY_BLOCKADE_FILL_ALPHA = 0.18;
const STORY_BLOCKADE_DASH = [14, 8];

function drawStoryCrate(crate) {
  const place = storyPlace(crate.place);
  const x = place.x - camX, y = place.y - camY;
  if (!isStoryScreenSpotVisible(x, y)) return;
  drawStoryPulseRing(x, y, STORY_GUIDE_COLOR, STORY_CRATE_RING_RADIUS);
  drawCrateBox(x, y);
}

function drawStoryContestCrates(step, mission) {
  mission.stepState.cratesLeft.forEach(drawStoryCrate);
}

registerStoryDrawing('contest', drawStoryContestCrates);

function drawStoryOilSpot(point) {
  const x = point.x - camX, y = point.y - camY;
  if (!isStoryScreenSpotVisible(x, y)) return;
  const radius = STORY_OIL_SPOT_RADIUS + point.number % STORY_OIL_SPOT_SIZES * 2;
  ctx.fillStyle = STORY_OIL_SPOT_COLOR;
  ctx.beginPath(); ctx.ellipse(x, y, radius, radius * 0.7, point.number, 0, TAU); ctx.fill();
}

function traceStoryOilStreak(from, to) {
  const startX = from.x - camX, startY = from.y - camY, endX = to.x - camX, endY = to.y - camY;
  if (!isStoryScreenSpotVisible(startX, startY) && !isStoryScreenSpotVisible(endX, endY)) return;
  ctx.moveTo(startX, startY); ctx.lineTo(endX, endY);
}

function drawStoryOilStreak(points) {
  ctx.strokeStyle = STORY_OIL_STREAK_COLOR;
  ctx.lineWidth = STORY_OIL_STREAK_WIDTH;
  ctx.beginPath();
  points.slice(1).forEach((point, index) => traceStoryOilStreak(points[index], point));
  ctx.stroke();
}

function drawStoryOilTrail(step, mission) {
  const trail = mission.stepState.trail || [];
  const leakingLorry = storyVehicle(step.vehicle);
  drawStoryOilStreak(leakingLorry ? [...trail, leakingLorry] : trail);
  trail.forEach(drawStoryOilSpot);
}

registerStoryDrawing('trail', drawStoryOilTrail);

function isStoryBlockadeInView(x, y) {
  return x >= -STORY_BLOCKADE_HALF_WIDTH && y >= -STORY_BLOCKADE_HALF_HEIGHT
    && x <= vw + STORY_BLOCKADE_HALF_WIDTH && y <= vh + STORY_BLOCKADE_HALF_HEIGHT;
}

function drawStoryBlockadeZone(step, mission) {
  const place = storyPlace(step.place);
  const x = place.x - camX, y = place.y - camY;
  if (!isStoryBlockadeInView(x, y)) return;
  const color = mission.stepState.status === 'hold' ? STORY_BLOCKADE_HELD_COLOR : STORY_BLOCKADE_OPEN_COLOR;
  const left = x - STORY_BLOCKADE_HALF_WIDTH, top = y - STORY_BLOCKADE_HALF_HEIGHT;
  const width = STORY_BLOCKADE_HALF_WIDTH * 2, height = STORY_BLOCKADE_HALF_HEIGHT * 2;
  ctx.globalAlpha = STORY_BLOCKADE_FILL_ALPHA; ctx.fillStyle = color; ctx.fillRect(left, top, width, height);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = STORY_BLOCKADE_SHADE_COLOR; ctx.lineWidth = 7; ctx.strokeRect(left, top, width, height);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.setLineDash(STORY_BLOCKADE_DASH); ctx.strokeRect(left, top, width, height);
  ctx.setLineDash([]);
}

registerStoryDrawing('blockade', drawStoryBlockadeZone);
