const STORY_CHASE_SPAWN_ROAD_MAX = 2400;
const STORY_CHASE_LOST_DISTANCE = 1800;
const STORY_CHASE_LOST_ROAD = 3600;
const STORY_CHASE_ROAD_CHECK_TICKS = 60;
const STORY_CHASE_REPLACE_TICKS = 600;

function isStoryHunterCutOff(car, chase) {
  if (matchElapsedFrames % STORY_CHASE_ROAD_CHECK_TICKS !== 0) return false;
  return storyRoadDistance(storyHunterRoute(chase), car.x, car.y) > STORY_CHASE_LOST_ROAD;
}

function isStoryHunterLost(car, chase, closedEdges) {
  if (car.exploded || !cars.includes(car) || getawayDisabled(car) || closedEdges.has(car.edge)) return true;
  if (dist(car.x, car.y, player.x, player.y) > STORY_CHASE_LOST_DISTANCE) return true;
  return isStoryHunterCutOff(car, chase);
}

function releaseStoryChaseHunters(chase, leaving) {
  chase.hunterCars = chase.hunterCars.filter(car => !leaving.includes(car));
  leaving.forEach(car => releaseStoryActorNow('cars', car));
}

function releaseLostStoryHunters(chase) {
  const closedEdges = storyClosedEdges();
  const lost = chase.hunterCars.filter(car => isStoryHunterLost(car, chase, closedEdges));
  if (lost.length === 0) return;
  releaseStoryChaseHunters(chase, lost);
  chase.hunterNextTry = matchElapsedFrames + STORY_CHASE_REPLACE_TICKS;
}

function isStoryPlayerOnClosedRoad() {
  return storyClosedEdges().has(nearestRoadSpot(player.x, player.y).edgeIndex);
}

function reinforceStoryChase(size, chase) {
  const missing = size - chase.hunterCars.length;
  if (missing <= 0 || matchElapsedFrames < chase.hunterNextTry) return;
  if (chase.hunterCars.length === 0) chase.hunterRoute = null;
  chase.hunterNextTry = matchElapsedFrames + STORY_HUNTER_RETRY_TICKS;
  if (isStoryPlayerOnClosedRoad()) return;
  spawnStoryHunters(missing, STORY_CHASE_SPAWN_ROAD_MAX, chase);
}

registerStoryModifier('chased', {
  start(chased, mission) {
    if (!mission.chase) mission.chase = { hunterCars: [], hunterNextTry: matchElapsedFrames, prefersHiddenSpot: true };
    if (mission.chase.hunterCars.length > 0) storyRenewHunterRoute(mission.chase);
  },
  tick({ cars: size, whenPoliceOff }, mission) {
    const { chase } = mission;
    if (whenPoliceOff && policeOn) { releaseStoryChaseHunters(chase, chase.hunterCars); return; }
    storyRefreshHunterRoute(chase);
    releaseLostStoryHunters(chase);
    reinforceStoryChase(size, chase);
  },
  leave(chased, mission, nextStep) {
    if (nextStep.chased) return;
    releaseStoryChaseHunters(mission.chase, mission.chase.hunterCars);
    delete mission.chase;
  },
});
