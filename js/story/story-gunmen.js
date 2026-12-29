const STORY_GUNMAN_RING_RADII = [200, 240, 280];
const STORY_RING_ANGLES = 16;
const STORY_GUNMAN_LEASH = 500;
const STORY_GUNMAN_RESUME = 450;
const STORY_GUNMAN_STEP = 2.15;
const STORY_GUNMAN_RETURN_SPEED = 2;
const STORY_GUNMAN_BLOCKED_STEP = 0.5;
const STORY_GUNMAN_BODY_RADIUS = 7;
const STORY_GUNMAN_RULES = { fireCdMin: 45, fireCdMax: 80 };

function storyRingSpots(x, y, radii) {
  return radii.flatMap(radius => Array.from({ length: STORY_RING_ANGLES }, (_, index) => {
    const angle = index * TAU / STORY_RING_ANGLES;
    return { x: x + dcos(angle) * radius, y: y + dsin(angle) * radius };
  }));
}

function storyGunmanSpotFree(spot) {
  return !boxHits(spot.x, spot.y, STORY_GUNMAN_BODY_RADIUS, STORY_GUNMAN_BODY_RADIUS) && storySpotFree(spot.x, spot.y, STORY_PERSON_SPOT_REACH);
}

function spawnStoryGunman(spot) {
  const gunman = makeCrook(spot.x, spot.y, STORY_GUNMAN_RULES, true);
  gunman.storyHome = { x: spot.x, y: spot.y };
  peds.push(gunman);
  return storyTrack('people', gunman);
}

function storyGunmanSpotOnRoad({ x, y }) {
  return tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD;
}

function storyOffRoadSpotsFirst(spots) {
  return [...spots.filter(spot => !storyGunmanSpotOnRoad(spot)), ...spots.filter(storyGunmanSpotOnRoad)];
}

function spawnStoryGunmen(count, x, y, posted = [], orderSpots = spots => spots) {
  if (!storyMission) return [];
  const notTaken = spot => posted.every(({ storyHome }) => storyHome.x !== spot.x || storyHome.y !== spot.y);
  const free = storyRingSpots(x, y, STORY_GUNMAN_RING_RADII).filter(notTaken).filter(storyGunmanSpotFree);
  return orderSpots(free).slice(0, count).map(spawnStoryGunman);
}

function postMissingStoryGunmen(gunmen, count, { x, y }) {
  const missing = count - gunmen.length;
  if (missing > 0) gunmen.push(...spawnStoryGunmen(missing, x, y, gunmen));
}

function storyGunmanMustReturn(gunman) {
  const distance = dist(gunman.x, gunman.y, gunman.storyHome.x, gunman.storyHome.y);
  return distance > STORY_GUNMAN_LEASH - STORY_GUNMAN_STEP || (!!gunman.storyReturning && distance > STORY_GUNMAN_RESUME);
}

function storyGunmanWaitsAtWall(gunman) {
  return !!gunman.storyReturnBlocked && dist(player.x, player.y, gunman.storyHome.x, gunman.storyHome.y) > STORY_GUNMAN_LEASH;
}

function walkStoryGunmanHome(gunman) {
  const { x: startX, y: startY } = gunman;
  const angle = datan2(gunman.storyHome.y - startY, gunman.storyHome.x - startX);
  gunman.speed = STORY_GUNMAN_RETURN_SPEED;
  moveBox(gunman, dcos(angle) * gunman.speed, dsin(angle) * gunman.speed, gunman.r, gunman.r);
  gunman.walk += 0.25; gunman.facing = angle;
  gunman.storyReturnBlocked = dist(gunman.x, gunman.y, startX, startY) < STORY_GUNMAN_BLOCKED_STEP;
  if (!gunman.storyReturnBlocked) return;
  gunman.storyReturning = false; gunman.speed = 0;
  aimCrookAt(gunman, player);
}

function holdStoryGunman(gunman) {
  if (storyGunmanWaitsAtWall(gunman)) { aimCrookAt(gunman, player); return true; }
  gunman.storyReturnBlocked = false;
  gunman.storyReturning = storyGunmanMustReturn(gunman);
  if (gunman.storyReturning) walkStoryGunmanHome(gunman);
  return gunman.storyReturning || gunman.storyReturnBlocked;
}
