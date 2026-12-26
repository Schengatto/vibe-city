const STORY_CRATE_RING_RADIUS = 21;

function drawStoryCrate(crate) {
  const place = storyPlace(crate.place);
  const x = place.x - camX, y = place.y - camY;
  if (!isStoryScreenSpotVisible(x, y)) return;
  drawStoryPulseRing(x, y, STORY_GUIDE_COLOR, STORY_CRATE_RING_RADIUS);
  drawShadow(x, y + 9, 11, 3);
  ctx.fillStyle = '#8a5a2e'; roundRect(x - 11, y - 10, 22, 20, 3); ctx.fill();
  ctx.strokeStyle = '#4e3119'; ctx.lineWidth = 2; roundRect(x - 11, y - 10, 22, 20, 3); ctx.stroke();
}

function drawStoryContestCrates(step, mission) {
  mission.stepState.cratesLeft.forEach(drawStoryCrate);
}

registerStoryDrawing('contest', drawStoryContestCrates);
