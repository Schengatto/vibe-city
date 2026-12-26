const STORY_CRATE_RING_RADIUS = 21;
const STORY_OIL_SPOT_COLOR = 'rgba(14,11,16,.65)';
const STORY_OIL_SPOT_RADIUS = 7;
const STORY_OIL_SPOT_SIZES = 3;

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

function drawStoryOilTrail(step, mission) {
  (mission.stepState.trail || []).forEach(drawStoryOilSpot);
}

registerStoryDrawing('trail', drawStoryOilTrail);
