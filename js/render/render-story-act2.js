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
const STORY_FIND_RING_RADIUS = 19;
const STORY_FIND_SHADOW_COLOR = 'rgba(0,0,0,.35)';
const STORY_FIND_OUTLINE_COLOR = '#241608';
const STORY_DOG_COAT_COLOR = '#e8ad62';
const STORY_DOG_EAR_COLOR = '#8a5226';
const STORY_KEY_GOLD_COLOR = '#ffd84d';
const STORY_CHOICE_ARC_COLOR = '#fff';
const STORY_CHOICE_ARC_WIDTH = 5;
const STORY_CHOICE_NAME_RISE = 50;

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

function drawStoryFindOval(x, y, radiusX, radiusY, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(x, y, radiusX, radiusY, 0, 0, TAU); ctx.fill(); ctx.stroke();
}

function drawStoryFindShadow(x, y, radiusX) {
  ctx.fillStyle = STORY_FIND_SHADOW_COLOR;
  ctx.beginPath(); ctx.ellipse(x + 2, y + 4, radiusX, 6, 0, 0, TAU); ctx.fill();
}

function traceStoryFindPath(x, y, points, color, width) {
  ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([dx, dy], index) => ctx[index ? 'lineTo' : 'moveTo'](x + dx, y + dy));
  ctx.stroke();
}

function drawStoryDog(x, y) {
  const wag = Math.sin(frame * 0.3) * 2;
  drawStoryFindShadow(x, y, 13);
  traceStoryFindPath(x, y, [[-7, 0], [-12, wag]], STORY_DOG_EAR_COLOR, 3);
  ctx.strokeStyle = STORY_FIND_OUTLINE_COLOR; ctx.lineWidth = 1.5;
  drawStoryFindOval(x - 1, y, 8, 5, STORY_DOG_COAT_COLOR);
  drawStoryFindOval(x + 7, y, 4.5, 4.5, STORY_DOG_COAT_COLOR);
  drawStoryFindOval(x + 11, y, 2, 2, STORY_DOG_EAR_COLOR);
  drawStoryFindOval(x + 6, y - 4.5, 3, 2, STORY_DOG_EAR_COLOR);
  drawStoryFindOval(x + 6, y + 4.5, 3, 2, STORY_DOG_EAR_COLOR);
}

function traceStoryKey(x, y, color, width) {
  traceStoryFindPath(x, y, [[-2, 0], [9, 0]], color, width);
  traceStoryFindPath(x, y, [[5, 0], [5, 4]], color, width);
  traceStoryFindPath(x, y, [[8, 0], [8, 5]], color, width);
  ctx.beginPath(); ctx.arc(x - 5, y, 4, 0, TAU); ctx.stroke();
}

function drawStoryGoldenKey(x, y) {
  drawStoryFindShadow(x, y, 10);
  traceStoryKey(x, y, STORY_FIND_OUTLINE_COLOR, 5);
  traceStoryKey(x, y, STORY_KEY_GOLD_COLOR, 2.5);
}

const STORY_FIND_SKETCHES = { dog: drawStoryDog, key: drawStoryGoldenKey };

function drawStoryFind(find) {
  const place = storyPlace(find.place);
  const x = place.x - camX, y = place.y - camY;
  if (!isStoryScreenSpotVisible(x, y) || storyDistanceToPlace(find.place) >= STORY_SEARCH_HOT_DISTANCE) return;
  drawStoryPulseRing(x, y, STORY_GUIDE_COLOR, STORY_FIND_RING_RADIUS);
  if (STORY_FIND_SKETCHES[find.key]) STORY_FIND_SKETCHES[find.key](x, y);
}

function drawStorySearchFinds(step, mission) {
  (mission.stepState.findsLeft || []).forEach(drawStoryFind);
}

registerStoryDrawing('search', drawStorySearchFinds);

function drawStoryChoiceName(x, y, who) {
  const name = t('story.who.' + who);
  ctx.font = 'bold 11px Trebuchet MS'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(name, x + 1, y + 1);
  ctx.fillStyle = '#fff'; ctx.fillText(name, x, y);
  ctx.textAlign = 'left';
}

function drawStoryChoiceArc(x, y, share) {
  ctx.strokeStyle = STORY_CHOICE_ARC_COLOR; ctx.lineWidth = STORY_CHOICE_ARC_WIDTH;
  ctx.beginPath(); ctx.arc(x, y, STORY_FOOT_RADIUS, -TAU / 4, -TAU / 4 + TAU * share); ctx.stroke();
}

function drawStoryChoiceOption(option, state) {
  const place = storyPlace(option.place);
  const x = place.x - camX, y = place.y - camY;
  if (!isStoryScreenSpotVisible(x, y)) return;
  drawStoryPulseRing(x, y, STORY_GUIDE_COLOR, STORY_FOOT_RADIUS);
  drawStoryChoiceName(x, y - STORY_CHOICE_NAME_RISE, option.id);
  if (option === state.standing) drawStoryChoiceArc(x, y, state.ticks / storyChoiceTicksNeeded(state));
}

registerStoryDrawing('choose', (step, mission) => step.options.forEach(option => drawStoryChoiceOption(option, mission.stepState)));
