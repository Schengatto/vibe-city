const STORY_PERSON_SPOT_REACH = 12;
const STORY_VEHICLE_SPOT_REACH = 28;
const STORY_HANDOVER_RADIUS = 900;
const STORY_FIRE_RADIUS = 26;
const STORY_FIRE_HP = 140;
const STORY_WANTED_HEAT_OFFSET = 0.5;
const STORY_WANTED_CRIME_COOLDOWN = 540;
const STORY_GUNMAN_RING_RADII = [200, 240, 280];
const STORY_GUNMAN_RING_ANGLES = 16;
const STORY_GUNMAN_LEASH = 500;
const STORY_GUNMAN_STEP = 2.15;
const STORY_GUNMAN_RETURN_SPEED = 2;
const STORY_GUNMAN_RULES = { fireCdMin: 45, fireCdMax: 80 };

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

function removeStoryLeftoverVehicle(vehicleKey, place) {
  for (let i = cars.length - 1; i >= 0; i--) {
    const car = cars[i];
    const isLeftover = car.storyVehicleKey === vehicleKey && !car.storyOwned && !car.driver;
    if (isLeftover && storyDistanceToCarBox(car, place.x, place.y) < STORY_VEHICLE_SPOT_REACH) cars.splice(i, 1);
  }
}

function storyTrack(kind, entity) {
  entity.storyOwned = true;
  storyMission.actors[kind].push(entity);
  return entity;
}

function spawnStoryPerson(who, placeKey) {
  const place = storyPlace(placeKey);
  if (!storyMission || !storySpotFree(place.x, place.y, STORY_PERSON_SPOT_REACH)) return null;
  const person = makePed(place.x, place.y, 'story');
  person.who = who;
  peds.push(person);
  return storyTrack('people', person);
}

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

function holdStoryGunman(gunman) {
  const home = gunman.storyHome;
  if (dist(gunman.x, gunman.y, home.x, home.y) <= STORY_GUNMAN_LEASH - STORY_GUNMAN_STEP) return false;
  const angle = datan2(home.y - gunman.y, home.x - gunman.x);
  gunman.speed = STORY_GUNMAN_RETURN_SPEED;
  moveBox(gunman, dcos(angle) * gunman.speed, dsin(angle) * gunman.speed, gunman.r, gunman.r);
  gunman.walk += 0.25; gunman.facing = angle;
  return true;
}

function storyBuildVehicle(make, place) {
  if (make === 'taxi') return makeTaxi(makeParked(place.x, place.y, place.angle));
  if (make === 'saloon') return makeParked(place.x, place.y, place.angle);
  return makeServiceCar(make, place);
}

function spawnStoryVehicle(vehicleKey, placeKey) {
  const place = storyPlace(placeKey);
  if (!storyMission) return null;
  removeStoryLeftoverVehicle(vehicleKey, place);
  if (!storySpotFree(place.x, place.y, STORY_VEHICLE_SPOT_REACH)) return null;
  const car = storyBuildVehicle(STORY_VEHICLES[vehicleKey].make, place);
  car.storyVehicleKey = vehicleKey;
  cars.push(car);
  storyMission.vehicles[vehicleKey] = car;
  return storyTrack('cars', car);
}

function storyVehicle(key) {
  return storyMission ? storyMission.vehicles[key] || null : null;
}

function spawnStoryFire(placeKey) {
  const place = storyPlace(placeKey);
  const fire = { x: place.x, y: place.y, r: STORY_FIRE_RADIUS, hp: STORY_FIRE_HP, hp0: STORY_FIRE_HP, seed: fxRandom() * TAU };
  fires.push(fire);
  return storyTrack('fires', fire);
}

function storyPropSpawners(step) {
  const props = step.props || {};
  const spawners = (props.fires || []).map(placeKey => () => spawnStoryFire(placeKey));
  if (props.person) spawners.push(() => spawnStoryPerson(props.person.who, props.person.place));
  if (props.vehicle) spawners.push(() => spawnStoryVehicle(props.vehicle.vehicle, props.vehicle.place));
  return spawners;
}

function spawnStoryProps(mission) {
  mission.stepState.pendingProps = mission.stepState.pendingProps.filter(spawn => !spawn());
}

function raiseStoryWanted(stars) {
  if (!policeOn || !storyMission || wanted >= stars) return;
  const before = wanted;
  if (before === 0) storyMission.giftedStars = Math.max(storyMission.giftedStars, stars);
  wantedHeat = stars + STORY_WANTED_HEAT_OFFSET;
  crimeCd = STORY_WANTED_CRIME_COOLDOWN;
  wanted = stars;
  updateStars();
  gameEvents.emit('wanted:change', { from: before, to: stars });
}

function storyForgetLostGift(mission) {
  if (wanted === 0) mission.giftedStars = 0;
}

function storyClearGiftedWanted(mission) {
  const gifted = mission.giftedStars;
  mission.giftedStars = 0;
  if (gifted === 0 || wanted === 0 || wanted > gifted) return;
  const before = wanted;
  wanted = 0; wantedHeat = 0; crimeCd = 0;
  updateStars();
  gameEvents.emit('wanted:change', { from: before, to: 0 });
}

function storyIsFarFromPlayer(entity) {
  return dist(entity.x, entity.y, player.x, player.y) > STORY_HANDOVER_RADIUS;
}

function releaseStoryCar(car) {
  delete car.storyOwned;
  const index = cars.indexOf(car);
  if (index < 0 || car.driver === 'player') return;
  if (storyIsFarFromPlayer(car)) { cars.splice(index, 1); return; }
  car.role = 'parked'; car.speed = 0; car.edge = null;
}

function releaseStoryPerson(person) {
  delete person.storyOwned;
  const index = peds.indexOf(person);
  if (index < 0) return;
  if (person.storyHome || storyIsFarFromPlayer(person)) peds.splice(index, 1); else person.role = 'civ';
}

function removeStoryFire(fire) {
  const index = fires.indexOf(fire);
  if (index >= 0) fires.splice(index, 1);
}

function releaseStoryActors(mission) {
  mission.actors.cars.forEach(releaseStoryCar);
  mission.actors.people.forEach(releaseStoryPerson);
  mission.actors.fires.forEach(removeStoryFire);
  mission.actors = { cars: [], people: [], fires: [] };
  mission.vehicles = {};
  storyClearGiftedWanted(mission);
}
