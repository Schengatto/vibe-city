const STORY_PERSON_SPOT_REACH = 12;
const STORY_VEHICLE_SPOT_REACH = 28;
const STORY_VIEW_MARGIN = 60;

function storyDistanceToCarBox(car, x, y) {
  const dx = x - car.x, dy = y - car.y;
  const cos = Math.cos(car.angle), sin = Math.sin(car.angle);
  const outsideAlong = Math.max(Math.abs(dx * cos + dy * sin) - car.w / 2, 0);
  const outsideAcross = Math.max(Math.abs(-dx * sin + dy * cos) - car.h / 2, 0);
  return Math.hypot(outsideAlong, outsideAcross);
}

function storySpotFree(x, y, reach) {
  return !cars.some(car => storyDistanceToCarBox(car, x, y) < reach);
}

function isStoryLeftoverVehicle(car, vehicleKey, place) {
  return car.storyVehicleKey === vehicleKey && !car.storyOwned && !car.driver
    && storyDistanceToCarBox(car, place.x, place.y) < STORY_VEHICLE_SPOT_REACH;
}

function removeStoryLeftoverVehicle(vehicleKey, place) {
  for (let i = cars.length - 1; i >= 0; i--) {
    if (isStoryLeftoverVehicle(cars[i], vehicleKey, place)) cars.splice(i, 1);
  }
}

function storySpotInView(x, y) {
  const centre = spawnCentre();
  return Math.abs(x - centre.x) < simViewW / 2 + STORY_VIEW_MARGIN && Math.abs(y - centre.y) < simViewH / 2 + STORY_VIEW_MARGIN;
}

function isStoryRemovableBlocker(car) {
  return car.role === 'parked' && !car.driver && !car.storyOwned && !car.runVehicle && !car.isFreight;
}

function storyClaimSpot(x, y, reach) {
  if (storySpotFree(x, y, reach)) return true;
  if (storySpotInView(x, y)) return false;
  for (let i = cars.length - 1; i >= 0; i--) {
    if (isStoryRemovableBlocker(cars[i]) && storyDistanceToCarBox(cars[i], x, y) < reach) cars.splice(i, 1);
  }
  return storySpotFree(x, y, reach);
}
