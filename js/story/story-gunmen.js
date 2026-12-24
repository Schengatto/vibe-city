const STORY_GUNMAN_RING_RADII = [200, 240, 280];
const STORY_GUNMAN_RING_ANGLES = 16;
const STORY_GUNMAN_LEASH = 500;
const STORY_GUNMAN_RESUME = 450;
const STORY_GUNMAN_STEP = 2.15;
const STORY_GUNMAN_RETURN_SPEED = 2;
const STORY_GUNMAN_RULES = { fireCdMin: 45, fireCdMax: 80 };

function storyGunmanRingSpots(x, y) {
  return STORY_GUNMAN_RING_RADII.flatMap(radius => Array.from({ length: STORY_GUNMAN_RING_ANGLES }, (_, index) => {
    const angle = index * TAU / STORY_GUNMAN_RING_ANGLES;
    return { x: x + dcos(angle) * radius, y: y + dsin(angle) * radius };
  }));
}

function storyGunmanSpotFree(spot) {
  return !boxHits(spot.x, spot.y, 7, 7) && storySpotFree(spot.x, spot.y, STORY_PERSON_SPOT_REACH);
}

function spawnStoryGunman(spot) {
  const gunman = makeCrook(spot.x, spot.y, STORY_GUNMAN_RULES, true);
  gunman.storyHome = { x: spot.x, y: spot.y };
  peds.push(gunman);
  return storyTrack('people', gunman);
}

function spawnStoryGunmen(count, x, y) {
  if (!storyMission) return [];
  return storyGunmanRingSpots(x, y).filter(storyGunmanSpotFree).slice(0, count).map(spawnStoryGunman);
}

function storyGunmanMustReturn(gunman) {
  const distance = dist(gunman.x, gunman.y, gunman.storyHome.x, gunman.storyHome.y);
  if (distance > STORY_GUNMAN_LEASH - STORY_GUNMAN_STEP) return true;
  return !!gunman.storyReturning && distance > STORY_GUNMAN_RESUME && !gunman.hitX && !gunman.hitY;
}

function holdStoryGunman(gunman) {
  gunman.storyReturning = storyGunmanMustReturn(gunman);
  if (!gunman.storyReturning) return false;
  const angle = datan2(gunman.storyHome.y - gunman.y, gunman.storyHome.x - gunman.x);
  gunman.speed = STORY_GUNMAN_RETURN_SPEED;
  moveBox(gunman, dcos(angle) * gunman.speed, dsin(angle) * gunman.speed, gunman.r, gunman.r);
  gunman.walk += 0.25; gunman.facing = angle;
  return true;
}
