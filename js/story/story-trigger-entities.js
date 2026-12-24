const STORY_APPEAR_RADIUS = 1400;
const STORY_REMOVE_RADIUS = 2000;
const STORY_RETURN_RADIUS = 900;

let storyTriggerEntities = {};
let storyLostSpots = {};

function storyWithStableRandom(build) {
  const streamState = random.state();
  const result = build();
  random.reset(streamState);
  return result;
}

function storyHasTriggerEntity(id) {
  return !!storyTriggerEntities[id];
}

function storyBuildTriggerPerson(def, spot) {
  const person = makePed(spot.x, spot.y, 'story');
  person.who = def.trigger.who;
  peds.push(person);
  return person;
}

function storyBuildTriggerCar(def, spot) {
  const car = storyBuildVehicle(STORY_VEHICLES[def.trigger.vehicle].make, storyPlace(def.trigger.place));
  cars.push(car);
  return car;
}

function storyBuildTriggerEntity(spot) {
  const def = storyDefById(spot.id);
  return spot.type === 'person' ? storyBuildTriggerPerson(def, spot) : storyBuildTriggerCar(def, spot);
}

function spawnStoryTriggerEntity(spot) {
  const reach = spot.type === 'person' ? STORY_PERSON_SPOT_REACH : STORY_VEHICLE_SPOT_REACH;
  if (!storySpotFree(spot.x, spot.y, reach)) return;
  const entity = storyWithStableRandom(() => storyBuildTriggerEntity(spot));
  entity.storyOwned = true;
  storyTriggerEntities[spot.id] = { kind: spot.type, entity };
}

function storyForgetTriggerEntity(id) {
  const record = storyTriggerEntities[id];
  delete storyTriggerEntities[id];
  return record;
}

function storyReleaseTriggerEntity(id) {
  const record = storyForgetTriggerEntity(id);
  if (!record) return;
  delete record.entity.storyOwned;
  if (record.kind === 'person' && !record.entity.dead) record.entity.role = 'civ';
}

function storyLoseTriggerEntity(id) {
  storyReleaseTriggerEntity(id);
  storyLostSpots[id] = true;
}

function storyForgetLostSpots() {
  storyLostSpots = {};
}

function storyRemoveTriggerEntity(id) {
  const record = storyForgetTriggerEntity(id);
  if (!record) return;
  const { entity, kind } = record;
  delete entity.storyOwned;
  if (entity.driver === 'player') return;
  const list = kind === 'person' ? peds : cars;
  const index = list.indexOf(entity);
  if (index >= 0) list.splice(index, 1);
}

function storyRemoveAllTriggerEntities() {
  Object.keys(storyTriggerEntities).forEach(id => storyRemoveTriggerEntity(+id));
}

function storyTriggerEntityLost({ entity }) {
  return !!(entity.ko || entity.dead || entity.exploded);
}

function storyTriggerEntityMissing({ kind, entity }) {
  return !(kind === 'person' ? peds : cars).includes(entity);
}

function storyTriggerCarDrivenAway(spot, { entity }) {
  return entity.driver === 'player' && !storyOffer && dist(entity.x, entity.y, spot.x, spot.y) > STORY_OFFER_AGAIN_RADIUS;
}

function storyUpkeepTriggerEntity(spot, record) {
  if (storyTriggerEntityLost(record) || storyTriggerCarDrivenAway(spot, record)) { storyLoseTriggerEntity(spot.id); return; }
  if (storyTriggerEntityMissing(record)) { storyForgetTriggerEntity(spot.id); return; }
  const tooFar = dist(player.x, player.y, spot.x, spot.y) > STORY_REMOVE_RADIUS;
  if (tooFar && record.entity.driver !== 'player') storyRemoveTriggerEntity(spot.id);
}

function storyTickTriggerSpot(spot) {
  const record = storyTriggerEntities[spot.id];
  if (record) { storyUpkeepTriggerEntity(spot, record); return; }
  const distance = dist(player.x, player.y, spot.x, spot.y);
  if (storyLostSpots[spot.id]) {
    if (distance > STORY_RETURN_RADIUS) delete storyLostSpots[spot.id];
    return;
  }
  if (distance < STORY_APPEAR_RADIUS) spawnStoryTriggerEntity(spot);
}

function tickStoryTriggerEntities() {
  const spots = storyTriggerSpots();
  Object.keys(storyTriggerEntities)
    .filter(id => !spots.some(spot => spot.id === +id))
    .forEach(id => storyRemoveTriggerEntity(+id));
  spots.filter(spot => spot.type !== 'phone').forEach(storyTickTriggerSpot);
}

function storyTriggerIdOfCar(car) {
  const id = Object.keys(storyTriggerEntities).find(key => storyTriggerEntities[key].entity === car);
  return id === undefined ? null : +id;
}

function storyCheckTriggerCar() {
  const car = player.car;
  if (!car || !storyTriggerReady()) return;
  const id = storyTriggerIdOfCar(car);
  if (id === null) return;
  if (wanted <= 0) { openStoryCarOffer(storyDefById(id), car); return; }
  storyLoseTriggerEntity(id);
  toast(t('story.wantedFirst'));
}

function storyOfferEnteredCar() {
  if (wanted <= 0) storyCheckTriggerCar();
}

gameEvents.on('vehicle:enter', storyOfferEnteredCar);
