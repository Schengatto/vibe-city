const WORLD_HEADING_SMOOTHING = 0.15;
const WORLD_HEADING_MIN_SPEED = 2;
const worldTravel = { lastX: null, lastY: null, velocityX: 0, velocityY: 0 };

function trackWorldTravel(cameraX, cameraY) {
  const stepX = worldTravel.lastX === null ? 0 : cameraX - worldTravel.lastX;
  const stepY = worldTravel.lastY === null ? 0 : cameraY - worldTravel.lastY;
  worldTravel.lastX = cameraX; worldTravel.lastY = cameraY;
  if (Math.abs(stepX) > WORLD_CHUNK || Math.abs(stepY) > WORLD_CHUNK) return;
  worldTravel.velocityX += (stepX - worldTravel.velocityX) * WORLD_HEADING_SMOOTHING;
  worldTravel.velocityY += (stepY - worldTravel.velocityY) * WORLD_HEADING_SMOOTHING;
}
function worldHeadingSign(velocity) {
  if (velocity > WORLD_HEADING_MIN_SPEED) return 1;
  if (velocity < -WORLD_HEADING_MIN_SPEED) return -1;
  return 0;
}
function worldChunkReady(cx, cy) {
  const chunk = worldChunks.get(cx + ',' + cy);
  return !!chunk && worldChunkBaked(chunk);
}
function worldPrefetchTarget(cx0, cy0, cx1, cy1) {
  const headingX = worldHeadingSign(worldTravel.velocityX), headingY = worldHeadingSign(worldTravel.velocityY);
  return {
    x: (cx0 + cx1 + 1) / 2 + headingX * ((cx1 - cx0 + 1) / 2 + 1),
    y: (cy0 + cy1 + 1) / 2 + headingY * ((cy1 - cy0 + 1) / 2 + 1),
  };
}
function nextWorldChunkToPrefetch(cx0, cy0, cx1, cy1) {
  const target = worldPrefetchTarget(cx0, cy0, cx1, cy1);
  let best = null, bestDistance = Infinity;
  for (let cy = Math.max(0, cy0 - 1); cy <= Math.min(WORLD_CHUNKS_Y - 1, cy1 + 1); cy++)
    for (let cx = Math.max(0, cx0 - 1); cx <= Math.min(WORLD_CHUNKS_X - 1, cx1 + 1); cx++) {
      const distance = (cx + 0.5 - target.x) ** 2 + (cy + 0.5 - target.y) ** 2;
      if (distance >= bestDistance || worldChunkReady(cx, cy)) continue;
      best = { cx, cy }; bestDistance = distance;
    }
  return best;
}
function prefetchWorldChunksAhead(cx0, cy0, cx1, cy1, hasTime) {
  const next = nextWorldChunkToPrefetch(cx0, cy0, cx1, cy1);
  if (next) advanceWorldChunkBake(worldChunkEntry(next.cx, next.cy), next.cx, next.cy, hasTime);
}
