const STORY_ENTITY_FLAGS = [
  'storyOwned', 'storyHome', 'storyReturning', 'storyReturnBlocked', 'storyDrive',
  'storyAssault', 'storyArmored', 'storyBlocker', 'storyWreckable',
];

function clearStoryFlags(entity) {
  STORY_ENTITY_FLAGS.forEach(flag => delete entity[flag]);
}

function storyIsFarFromPlayer(entity) {
  return dist(entity.x, entity.y, player.x, player.y) > STORY_HANDOVER_RADIUS;
}

function releaseStoryCar(car) {
  const { storyDrive, storyArmored } = car;
  clearStoryFlags(car);
  if (storyDrive) Object.assign(car, storyDrive.ownDrive);
  if (storyArmored) car.health = Math.min(car.health, CAR_STANDARD_HEALTH);
  const index = cars.indexOf(car);
  if (index < 0 || car.driver === 'player') return;
  if (storyIsFarFromPlayer(car)) { cars.splice(index, 1); return; }
  if (car.role === 'getaway') { releaseGetawayCar(car); return; }
  car.role = 'parked'; car.driver = null; car.speed = 0; car.edge = null;
}

function releaseStoryPerson(person) {
  const guardedHome = !!person.storyHome;
  clearStoryFlags(person);
  const index = peds.indexOf(person);
  if (index < 0) return;
  if (guardedHome || storyIsFarFromPlayer(person)) { peds.splice(index, 1); return; }
  person.role = 'civ'; person.armed = false;
  person.releasedAt = { x: person.x, y: person.y };
}

function removeReleasedStoryPeople(who, place) {
  for (let index = peds.length - 1; index >= 0; index--) {
    const { releasedAt } = peds[index];
    if (!releasedAt || peds[index].who !== who) continue;
    if (dist(releasedAt.x, releasedAt.y, place.x, place.y) < STORY_PERSON_SPOT_REACH) peds.splice(index, 1);
  }
}

function releaseStoryActorNow(kind, entity) {
  if (!storyMission) return;
  const actors = storyMission.actors[kind];
  if (actors.includes(entity)) actors.splice(actors.indexOf(entity), 1);
  Object.keys(storyMission.vehicles).filter(key => storyMission.vehicles[key] === entity)
    .forEach(key => delete storyMission.vehicles[key]);
  if (kind === 'cars') releaseStoryCar(entity); else releaseStoryPerson(entity);
}

function releaseStoryDeliveredCars(mission) {
  Object.entries(mission.vehicles)
    .filter(([key]) => !storyVehicleStillNeeded(mission, key))
    .forEach(([, car]) => releaseStoryActorNow('cars', car));
}

function removeStoryFire(fire) {
  const index = fires.indexOf(fire);
  if (index >= 0) fires.splice(index, 1);
}

function storyArmPlayerJob(callDelay) {
  if (downT <= 0 && typeof armMissionForCar === 'function') armMissionForCar(callDelay);
}

function releaseStoryActors(mission) {
  mission.actors.cars.forEach(releaseStoryCar);
  mission.actors.people.forEach(releaseStoryPerson);
  mission.actors.fires.forEach(removeStoryFire);
  mission.actors = { cars: [], people: [], fires: [] };
  mission.vehicles = {};
  storyClearGiftedWanted(mission);
}
