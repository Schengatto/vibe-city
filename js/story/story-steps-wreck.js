const STORY_WRECK_HEALTH = 25;

function isStoryCarWrecked(car) {
  return !!car && (!!car.burning || storyVehicleIsLost(car) || car.health <= STORY_WRECK_HEALTH);
}

function storyCarsLeft(step, { stepState }) {
  return step.vehicles.filter(key => !stepState.wrecked.includes(key));
}

function storyCarSpot(key) {
  return storyVehicle(key) || storyPlace(key);
}

function storyDistanceToCarSpot(key) {
  const spot = storyCarSpot(key);
  return dist(player.x, player.y, spot.x, spot.y);
}

function isStoryCarDriven(key) {
  return !!player.car && storyVehicle(key) === player.car;
}

function nearestStoryCarLeft(step, mission) {
  const left = storyCarsLeft(step, mission);
  const notDriven = left.filter(key => !isStoryCarDriven(key));
  return (notDriven.length ? notDriven : left).reduce((nearest, key) =>
    !nearest || storyDistanceToCarSpot(key) < storyDistanceToCarSpot(nearest) ? key : nearest, null);
}

function markStoryWreck(key, { stepState }) {
  const car = storyVehicle(key);
  if (!isStoryCarWrecked(car)) return;
  delete car.storyWreckable;
  stepState.wrecked.push(key);
}

function spawnStoryWreckableCar(key) {
  const car = spawnStoryVehicle(key, key);
  if (car) car.storyWreckable = true;
  return car;
}

function storyWreckLine(step, mission) {
  const nearest = nearestStoryCarLeft(step, mission);
  const waitsForSpot = !!nearest && !storyVehicle(nearest) && storyDistanceToCarSpot(nearest) < STORY_HANDOVER_RADIUS;
  if (waitsForSpot) return t('story.need.clearSpot');
  const count = t('story.wreck', { count: mission.stepState.wrecked.length, total: step.vehicles.length });
  return `${t(step.line)}. ${count}`;
}

registerStoryStep('wreckCars', {
  start(step, { stepState }) {
    stepState.wrecked = [];
    step.vehicles.forEach(key => stepState.pendingProps.push(() => spawnStoryWreckableCar(key)));
  },
  tick(step, mission) {
    storyCarsLeft(step, mission).forEach(key => markStoryWreck(key, mission));
    return storyCarsLeft(step, mission).length === 0 ? { done: true } : null;
  },
  target(step, mission) {
    const nearest = nearestStoryCarLeft(step, mission);
    return nearest ? storyCarSpot(nearest) : null;
  },
  line: storyWreckLine,
});
