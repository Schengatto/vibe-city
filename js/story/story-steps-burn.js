const STORY_BURN_PLACE_RADIUS = 250;
const STORY_BURN_HEALTH = 25;

function isStoryCarNearPlace(car, placeKey) {
  const place = storyPlace(placeKey);
  return dist(car.x, car.y, place.x, place.y) <= STORY_BURN_PLACE_RADIUS;
}

function isStoryPlayerCloseToCar(car, distance) {
  return player.car === car || dist(player.x, player.y, car.x, car.y) < distance;
}

function isStoryCarReadyToBurn({ place, distance }, car) {
  return !car.burning && !car.driver && !player.car && !isStoryPlayerCloseToCar(car, distance) && isStoryCarNearPlace(car, place);
}

function lightStoryCar(state, car) {
  state.beforeFire = state.beforeFire || { health: car.health, smoking: car.smoking };
  car.health = Math.min(car.health, STORY_BURN_HEALTH);
  igniteCar(car);
}

function storyBurnLineKey(step, car) {
  if (!car.burning && !isStoryCarNearPlace(car, step.place)) return 'story.line.bringVan';
  if ((!car.burning && player.car) || isStoryPlayerCloseToCar(car, step.distance)) return 'story.line.leaveVan';
  return car.burning ? 'story.line.burning' : step.line;
}

registerStoryStep('burnCar', {
  tick(step, mission) {
    const car = storyVehicle(step.car);
    if (!car || storyVehicleIsLost(car)) return { done: true };
    if (isStoryCarReadyToBurn(step, car)) lightStoryCar(mission.stepState, car);
    return null;
  },
  stop(step, mission) {
    const car = storyVehicle(step.car);
    const { beforeFire } = mission.stepState;
    if (!beforeFire || !car || storyVehicleIsLost(car)) return;
    car.burning = false;
    Object.assign(car, beforeFire);
  },
  target(step) {
    const car = storyVehicle(step.car);
    return car && player.car !== car ? car : storyPlace(step.place);
  },
  line(step) {
    const car = storyVehicle(step.car);
    return t(car ? storyBurnLineKey(step, car) : step.line);
  },
});
