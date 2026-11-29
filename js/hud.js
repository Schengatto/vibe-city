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

let dockCarTarget = null;
let dockCarSeenAt = -Infinity;
const dockState = {};

function setDockHidden(id, hidden) {
  if (dockState[id] === hidden) return;
  dockState[id] = hidden;
  document.getElementById(id).classList.toggle('hidden', hidden);
}

function setDockText(id, text) {
  if (dockState[id] === text) return;
  dockState[id] = text;
  document.getElementById(id).textContent = text;
}

function setDockCarLead(hasCar) {
  if (dockState.hasCar === hasCar) return;
  dockState.hasCar = hasCar;
  document.getElementById('btnCar').classList.toggle('primary', hasCar);
  document.getElementById('actionDock').classList.toggle('carLead', hasCar);
}

function updateActionDock(now) {
  const car = player.car;
  const nearest = car ? null : nearestEnterableCar(cars, player.x, player.y, CAR_ENTER_RADIUS);
  if (nearest) { dockCarTarget = nearest; dockCarSeenAt = now; }
  else if (car) dockCarSeenAt = -Infinity;
  const nearCar = !car && carButtonVisible(!!nearest, dockCarSeenAt, now);
  if (!nearCar) dockCarTarget = null;
  const slots = dockSlotsFor({
    inCar: !!car, nearCar, multiplayer: netActive(), tank: !!(car && car.isTank), peace: peaceMode(), pickerOpen: false,
  });
  setDockCarLead(!!slots.car);
  setDockHidden('btnCar', !slots.car);
  if (slots.car) setDockText('btnCarLabel', t(slots.car === 'exit' ? 'hud.exit' : 'hud.enter'));
  setDockHidden('btnHorn', !slots.horn);
  if (slots.horn) setDockText('btnHornIcon', isEmergencyVehicle(car) ? '🚨' : '📣');
  setDockHidden('btnWeapon', !slots.weapon);
  if (slots.weapon) setDockText('btnWeaponIcon', WEAPONS[player.weaponIdx].icon);
  setDockHidden('btnEmote', !slots.emote);
  setDockHidden('enterPrompt', usingTouch || slots.car !== 'enter');
}
