const STORY_HUNTERS_MAX = 2;
const STORY_HUNTER_RETRY_TICKS = 60;
const STORY_HUNTER_ROUTE_TICKS = 120;
const STORY_HUNTER_MIN_DISTANCE = 500;
const STORY_HUNTER_MAX_DISTANCE = 900;
const STORY_HUNTER_SPOT_REACH = 40;
const STORY_HUNTER_RING_RADII = [600, 700, 800];
const STORY_HUNTER_RING_ANGLES = 16;
const STORY_HUNTER_OFFSETS = STORY_HUNTER_RING_RADII.flatMap(radius => Array.from({ length: STORY_HUNTER_RING_ANGLES }, (_, index) => {
  const angle = index * Math.PI * 2 / STORY_HUNTER_RING_ANGLES;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}));

function isStoryHunterSpotBeyondRoad(spot, state, maxRoad) {
  if (maxRoad === Infinity) return false;
  const route = storyHunterRoute(state);
  return route.goal.distance + storyRoadSpotDistance(route, spot) > maxRoad;
}

function storyHunterRoadSpot(offset, state, maxRoad, closedEdges) {
  const spot = nearestRoadSpot(player.x + offset.x, player.y + offset.y);
  if (!spot || closedEdges.has(spot.edgeIndex)) return null;
  const point = edgePos(edges[spot.edgeIndex], spot.t);
  const distance = dist(point.x, point.y, player.x, player.y);
  const inRange = distance >= STORY_HUNTER_MIN_DISTANCE && distance <= STORY_HUNTER_MAX_DISTANCE;
  if (!inRange || !storySpotFree(point.x, point.y, STORY_HUNTER_SPOT_REACH)) return null;
  return isStoryHunterSpotBeyondRoad(spot, state, maxRoad) ? null : spot;
}

function isStoryRoadSpotInView(spot) {
  const point = edgePos(edges[spot.edgeIndex], spot.t);
  return storySpotInView(point.x, point.y);
}

function findStoryHunterSpot(state, maxRoad) {
  const closedEdges = storyClosedEdges();
  let spotInView = null;
  for (const offset of STORY_HUNTER_OFFSETS) {
    const spot = storyHunterRoadSpot(offset, state, maxRoad, closedEdges);
    if (!spot) continue;
    if (!state.prefersHiddenSpot || !isStoryRoadSpotInView(spot)) return spot;
    spotInView = spotInView || spot;
  }
  return spotInView;
}

function storyHunterRoute(state) {
  if (!state.hunterRoute) {
    state.hunterRoute = storyRouteTo(player.x, player.y);
    state.hunterRoute.madeAt = matchElapsedFrames;
  }
  return state.hunterRoute;
}

function spawnStoryHunter(state, maxRoad) {
  const spot = findStoryHunterSpot(state, maxRoad);
  if (!spot) return null;
  const car = makeTrafficCar(spot.edgeIndex, 1, spot.t);
  cars.push(car);
  car.color = GETAWAY_ARMED_COLOR; car.riderShirt = CROOK_SHIRT;
  putStoryCarOnRoad(car, storyHunterRoute(state), 'hunt');
  state.hunterCars.push(car);
  return storyTrack('cars', car);
}

function spawnStoryHunters(count, maxRoad = Infinity, state = storyMission?.stepState) {
  if (!storyMission) return [];
  state.hunterCars = state.hunterCars || [];
  const room = Math.min(count, STORY_HUNTERS_MAX - state.hunterCars.filter(car => !getawayWrecked(car)).length);
  const created = [];
  for (let index = 0; index < room; index++) {
    const car = spawnStoryHunter(state, maxRoad);
    if (!car) break;
    created.push(car);
  }
  return created;
}

function storyRenewHunterRoute(state) {
  state.hunterRoute = null;
  const fresh = storyHunterRoute(state);
  state.hunterCars.filter(car => car.storyDrive).forEach(car => { car.storyDrive.route = fresh; });
}

function storyRefreshHunterRoute(state) {
  const route = state.hunterRoute;
  if (!route || state.hunterCars.length === 0) return;
  if (matchElapsedFrames - route.madeAt < STORY_HUNTER_ROUTE_TICKS) return;
  if (nearestRoadSpot(player.x, player.y).edgeIndex === route.goal.edgeIndex) return;
  storyRenewHunterRoute(state);
}

function storyTickHunters(step, state) {
  if (!step.hunters) return;
  storyRefreshHunterRoute(state);
  const missing = step.hunters - state.hunterCars.length;
  if (missing <= 0 || matchElapsedFrames < state.hunterNextTry) return;
  state.hunterNextTry = matchElapsedFrames + STORY_HUNTER_RETRY_TICKS;
  spawnStoryHunters(missing);
}

registerStoryStep('escape', {
  start(step, mission) {
    mission.stepState.gunmen = spawnStoryGunmen(step.gunmen || 0, player.x, player.y, [], storyOffRoadSpotsFirst);
    mission.stepState.hunterCars = [];
    mission.stepState.hunterNextTry = matchElapsedFrames;
  },
  tick(step, mission) {
    const place = storyPlace(step.place);
    if (dist(player.x, player.y, place.x, place.y) < storyReachRadius(step)) return { done: true };
    storyTickHunters(step, mission.stepState);
    return null;
  },
  stop(step, mission) {
    mission.stepState.hunterCars.splice(0).forEach(car => releaseStoryActorNow('cars', car));
    mission.stepState.gunmen.splice(0).forEach(gunman => releaseStoryActorNow('people', gunman));
  },
  target: step => storyPlace(step.place),
});
