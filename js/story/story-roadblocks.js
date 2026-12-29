const STORY_ROADBLOCK_ANGLE = 1.57;
const STORY_ROADBLOCK_SPOT_REACH = 20;
const STORY_ROADBLOCK_CAR_LENGTH = 46;

function storyRoadblockAt(edgeIndex, x, carRows, carLength = STORY_ROADBLOCK_CAR_LENGTH) {
  return { edgeIndex, spots: carRows.map(y => ({ x, y, angle: STORY_ROADBLOCK_ANGLE, carLength })) };
}

const STORY_ROADBLOCKS = {
  golfEast: storyRoadblockAt(718, 16016, [10907, 10953, 10999, 11045]),
  coralEast: storyRoadblockAt(729, 16016, [16123, 16169, 16215, 16261]),
  pelican: storyRoadblockAt(739, 12816, [20735, 20789, 20842, 20895], 54),
};

function storyClosedEdges() {
  const keys = storyMission?.step?.roadblocks || [];
  return new Set(keys.map(key => STORY_ROADBLOCKS[key].edgeIndex));
}

function spawnStoryRoadblockCar(spot) {
  const car = storyVehicleOfMake('police', spot);
  Object.assign(car, { w: spot.carLength, driver: 'crook', storyBlocker: true, roadblockSpot: spot });
  cars.push(car);
  return storyTrack('cars', car);
}

function pinStoryRoadblockCar(car, { x, y, angle }) {
  Object.assign(car, { x, y, angle, speed: 0, kvx: 0, kvy: 0, kox: 0, koy: 0, koa: 0, yaw: 0 });
}

function removeLooseStoryRoadblockCar(spot) {
  const index = cars.findIndex(car => car.roadblockSpot === spot && isStoryRemovableBlocker(car)
    && storyDistanceToCarBox(car, spot.x, spot.y) < STORY_ROADBLOCK_SPOT_REACH);
  if (index >= 0) cars.splice(index, 1);
}

function holdStoryRoadblock(mission, key) {
  if (!mission.roadblocks) mission.roadblocks = {};
  const { spots } = STORY_ROADBLOCKS[key];
  const slots = mission.roadblocks[key] || (mission.roadblocks[key] = spots.map(() => null));
  spots.forEach((spot, index) => {
    if (slots[index]) { pinStoryRoadblockCar(slots[index], spot); return; }
    removeLooseStoryRoadblockCar(spot);
    if (storySpotFree(spot.x, spot.y, STORY_ROADBLOCK_SPOT_REACH)) slots[index] = spawnStoryRoadblockCar(spot);
  });
}

function releaseStoryRoadblock(mission, key) {
  mission.roadblocks[key].filter(Boolean).forEach(car => releaseStoryActorNow('cars', car));
  delete mission.roadblocks[key];
}

registerStoryModifier('roadblocks', {
  start(keys, mission) {
    keys.forEach(key => holdStoryRoadblock(mission, key));
  },
  tick(keys, mission) {
    keys.forEach(key => holdStoryRoadblock(mission, key));
    return null;
  },
  leave(keys, mission, nextStep) {
    const kept = nextStep.roadblocks || [];
    keys.filter(key => !kept.includes(key)).forEach(key => releaseStoryRoadblock(mission, key));
  },
});
