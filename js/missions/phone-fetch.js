const PHONE_FETCH_NEAR = { min: 300, max: 700 };
const PHONE_FETCH_WIDE = { min: 200, max: 1200 };
const PHONE_FETCH_COLOR = '#ff7ad9';

let phoneFetch = null;

function phoneFetchSpot() {
  const near = randomParkingNear(player.x, player.y, PHONE_FETCH_NEAR.min, PHONE_FETCH_NEAR.max);
  return near || randomParkingNear(player.x, player.y, PHONE_FETCH_WIDE.min, PHONE_FETCH_WIDE.max);
}

function startPhoneFetch(mission) {
  if (phoneFetch) return false;
  const spot = phoneFetchSpot();
  if (!spot) return false;
  const car = shiftVehicleFor(mission.job, spot);
  car.runVehicle = true;
  car.phoneMissionCar = true;
  cars.push(car);
  phoneFetch = { mission, car };
  return true;
}

function cancelPhoneFetch(reason) {
  if (!phoneFetch) return;
  const { car } = phoneFetch;
  phoneFetch = null;
  car.phoneMissionCar = false;
  car.runVehicle = false;
  const index = cars.indexOf(car);
  if (index >= 0 && car.driver !== 'player') cars.splice(index, 1);
  gameEvents.emit('phone:missionEnd', { reason });
}

function isPhoneFetchCarLost(car) {
  return !!car.exploded || !!car.dead || !cars.includes(car);
}

function tickPhoneFetch() {
  if (!phoneFetch || !isPhoneFetchCarLost(phoneFetch.car)) return;
  toast(t('phone.fetch.lost'));
  cancelPhoneFetch('lost');
}

function phoneFetchGuide() {
  if (!phoneFetch) return null;
  return { target: phoneFetch.car, color: PHONE_FETCH_COLOR, msgKey: 'phone.fetch.guide' };
}

function drawPhoneFetchGuide() {
  const guide = phoneFetchGuide();
  if (guide) drawGuide(guide.target, guide.color, t(guide.msgKey));
}

function enterPhoneFetchCar() {
  if (!phoneFetch || player.car !== phoneFetch.car) return;
  const { mission, car } = phoneFetch;
  phoneFetch = null;
  car.phoneMissionCar = false;
  startInMatchRun(mission, car);
}

gameEvents.on('vehicle:enter', enterPhoneFetchCar);
