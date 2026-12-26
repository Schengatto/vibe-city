const GARAGE_SERVICES = [
  { k: 'respray', price: 100 },
  { k: 'oil', price: 150 },
  { k: 'gun', price: 250 },
  { k: 'repair', price: 50 },
];
const GARAGE_RADIUS = 30;
const GARAGE_MAX_SPEED = 1;
const CAR_STANDARD_HEALTH = 100;

const garageCarOk = car => !!car && !car.isBike && !car.isTank && !car.isTrainSegment && !car.isSleigh;

const garageClosedInMultiplayer = () => !!MP || (typeof netActive === 'function' && netActive());

function atGarage() {
  const car = player.car;
  if (garageClosedInMultiplayer() || inVehicleLockedRun() || !garageCarOk(car) || Math.abs(car.speed) >= GARAGE_MAX_SPEED) return null;
  return landmarks.find(lm => lm.type === 'mechanic' && dist(car.x, car.y, lm.door.x, lm.door.y) < GARAGE_RADIUS) || null;
}

function repairCar(car) {
  car.health = CAR_STANDARD_HEALTH;
  if (car.dentDamage) car.dentDamage.fill(0);
  car.dents = 0;
  car.smoking = false;
  car.burning = false;
  car.burnWet = 0;
}

const randomNewCarColor = car => pick(CAR_COLORS.filter(color => color !== car.color));

function resprayCar(car, color = randomNewCarColor(car)) {
  car.color = color;
  const starsBefore = wanted;
  wanted = 0; wantedHeat = 0; crimeCd = 0;
  updateStars();
  if (starsBefore !== 0) gameEvents.emit('wanted:change', { from: starsBefore, to: 0 });
}

const GARAGE_APPLY = {
  respray: resprayCar,
  oil: car => { car.oil = CAR_OIL_MAX; },
  gun: car => { car.gunAmmo = CAR_GUN_AMMO_MAX; },
  repair: repairCar,
};

const GARAGE_NOTHING_TO_DO = {
  respray: () => !!survivalRun,
  oil: car => (car.oil | 0) >= CAR_OIL_MAX,
  gun: car => (car.gunAmmo | 0) >= CAR_GUN_AMMO_MAX,
  repair: car => car.health >= CAR_STANDARD_HEALTH && !car.dents && !car.smoking && !car.burning,
};

function refuseGarageService(key, params) {
  pushEvent(player, key, params);
  sfx.err();
  return false;
}

function buyGarageService(index) {
  if (!Number.isInteger(index)) return false;
  const service = GARAGE_SERVICES[index], car = player.car;
  if (!service || !atGarage()) return false;
  if (GARAGE_NOTHING_TO_DO[service.k](car)) return refuseGarageService('garage.nothingToDo');
  if (cash < service.price) return refuseGarageService('garage.noCash', { price: service.price });
  cash -= service.price;
  GARAGE_APPLY[service.k](car);
  updateCash();
  pushEvent(player, `garage.done.${service.k}`, { price: service.price });
  sfx.coin();
  return true;
}
