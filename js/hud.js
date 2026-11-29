const CAR_ENTER_RADIUS = 52;
const CAR_BUTTON_HIDE_DELAY_MS = 300;

function nearestEnterableCar(carList, x, y, radius) {
  let nearest = null, nearestDistance = radius;
  for (const car of carList) {
    if (car.driver) continue;
    const distance = dist(car.x, car.y, x, y);
    if (distance < nearestDistance) { nearestDistance = distance; nearest = car; }
  }
  return nearest;
}

function isEmergencyVehicle(car) {
  return !!(car.wasPolice || car.livery === 'ambulance' || car.livery === 'fire');
}

function dockSlotsFor({ inCar, nearCar, multiplayer, tank, peace, pickerOpen }) {
  return {
    car: inCar ? 'exit' : nearCar ? 'enter' : null,
    horn: !!inCar,
    weapon: !peace && (!inCar || !!tank),
    emote: !!multiplayer && !pickerOpen,
  };
}

function carButtonVisible(nearCarNow, lastSeenNearAt, now) {
  return !!nearCarNow || now - lastSeenNearAt < CAR_BUTTON_HIDE_DELAY_MS;
}

function pickerWeapons(ownedFlags, nearShop) {
  const indexes = [];
  ownedFlags.forEach((owned, index) => { if (owned || nearShop) indexes.push(index); });
  return indexes;
}

function nextOwnedWeapon(ownedFlags, currentIndex, step) {
  const count = ownedFlags.length;
  for (let offset = 1; offset < count; offset++) {
    const index = ((currentIndex + step * offset) % count + count) % count;
    if (ownedFlags[index]) return index;
  }
  return currentIndex;
}
