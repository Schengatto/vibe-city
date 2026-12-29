const STORY_HANDOVER_RADIUS = 900;
const STORY_FIRE_RADIUS = 26;
const STORY_FIRE_HP = 140;
const STORY_WANTED_HEAT_OFFSET = 0.5;
const STORY_WANTED_CRIME_COOLDOWN = 540;

function storyTrack(kind, entity) {
  entity.storyOwned = true;
  storyMission.actors[kind].push(entity);
  return entity;
}

function spawnStoryPerson(who, placeKey) {
  const place = storyPlace(placeKey);
  if (!storyMission || !storyClaimSpot(place.x, place.y, STORY_PERSON_SPOT_REACH)) return null;
  const person = makePed(place.x, place.y, 'story');
  person.who = who;
  peds.push(person);
  return storyTrack('people', person);
}

function storyVehicleOfMake(make, place) {
  if (make === 'taxi') return makeTaxi(makeParked(place.x, place.y, place.angle));
  if (make === 'lorry') return makeLorry(makeParked(place.x, place.y, place.angle));
  if (make === 'saloon') return makeParked(place.x, place.y, place.angle);
  if (make === 'spider') return makeSpider(makeParked(place.x, place.y, place.angle));
  if (make === 'bus') return makeBus(makeParked(place.x, place.y, place.angle));
  return makeServiceCar(make, place);
}

function storyBuildVehicle(vehicleKey, place) {
  const { make, color, health } = STORY_VEHICLES[vehicleKey];
  const car = storyVehicleOfMake(make, place);
  if (color) car.color = color;
  if (health) car.health = health;
  car.storyVehicleKey = vehicleKey;
  return car;
}

function spawnStoryVehicle(vehicleKey, placeKey) {
  const place = storyPlace(placeKey);
  if (!storyMission) return null;
  removeStoryLeftoverVehicle(vehicleKey, place);
  if (!storyClaimSpot(place.x, place.y, STORY_VEHICLE_SPOT_REACH)) return null;
  const car = storyBuildVehicle(vehicleKey, place);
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

function spawnStoryPropPerson(prop) {
  const person = spawnStoryPerson(prop.who, prop.place);
  if (person) storyMission.stepState.propPeople.push(person);
  return person;
}

function removeStoryPropPeople(mission, leaving = mission.stepState.propPeople) {
  mission.actors.people = mission.actors.people.filter(person => !leaving.includes(person));
  for (let i = peds.length - 1; i >= 0; i--) {
    if (leaving.includes(peds[i])) peds.splice(i, 1);
  }
}

function spawnStoryPropVehicle({ vehicle, place, otherPlaces = [] }) {
  for (const placeKey of [place, ...otherPlaces]) {
    const car = spawnStoryVehicle(vehicle, placeKey);
    if (car) return car;
  }
  return null;
}

function storyPropSpawners(step) {
  const props = step.props || {};
  const spawners = (props.fires || []).map(placeKey => () => spawnStoryFire(placeKey));
  if (props.person) spawners.push(() => spawnStoryPropPerson(props.person));
  spawners.push(...(props.people || []).map(person => () => spawnStoryPropPerson(person)));
  if (props.vehicle) spawners.push(() => spawnStoryPropVehicle(props.vehicle));
  return spawners;
}

function spawnStoryProps(mission) {
  mission.stepState.pendingProps = mission.stepState.pendingProps.filter(spawn => !spawn());
}

function raiseStoryWanted(stars) {
  if (!policeOn || !storyMission || wanted >= stars) return;
  const before = wanted;
  if (before > storyMission.giftedStars) storyMission.ownStars = before;
  storyMission.giftedStars = Math.max(storyMission.giftedStars, stars);
  wantedHeat = stars + STORY_WANTED_HEAT_OFFSET;
  crimeCd = STORY_WANTED_CRIME_COOLDOWN;
  wanted = stars;
  updateStars();
  gameEvents.emit('wanted:change', { from: before, to: stars });
}

function storyHoldStars(stars) {
  if (!policeOn) return;
  raiseStoryWanted(stars);
  if (wanted <= stars) crimeCd = STORY_WANTED_CRIME_COOLDOWN;
}

function storyForgetStarRecord(mission) {
  mission.giftedStars = 0;
  mission.ownStars = 0;
}

function storyForgetLostGift(mission) {
  if (wanted === 0) storyForgetStarRecord(mission);
}

function storyClearGiftedWanted(mission) {
  const { giftedStars: gifted, ownStars: own } = mission;
  storyForgetStarRecord(mission);
  const before = wanted, level = Math.min(own, before);
  if (gifted === 0 || before > gifted || level === before) return;
  wanted = level; wantedHeat = level > 0 ? level + STORY_WANTED_HEAT_OFFSET : 0; crimeCd = 0;
  updateStars();
  gameEvents.emit('wanted:change', { from: before, to: level });
}
