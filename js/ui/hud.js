const CAR_ENTER_RADIUS = 52;
const CAR_BUTTON_HIDE_DELAY_MS = 300;

function nearestEnterableCar(carList, x, y, radius) {
  let nearest = null, nearestDistance = radius;
  for (const car of carList) {
    if (car.driver && car.driver !== 'net') continue;
    const distance = dist(car.x, car.y, x, y);
    if (distance < nearestDistance) { nearestDistance = distance; nearest = car; }
  }
  return nearest;
}

function isEmergencyVehicle(car) {
  return !!(car.wasPolice || car.livery === 'ambulance' || car.livery === 'fire');
}

function dockSlotsFor({ inCar, nearCar, multiplayer, tank, garage, peace, pickerOpen, racing }) {
  return {
    car: inCar ? (racing ? null : 'exit') : nearCar ? 'enter' : null,
    horn: !!inCar && !racing,
    weapon: !peace && (!inCar || !!tank || !!garage),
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
let dockHiddenCache = {}, dockTextCache = {}, dockFlags = {};

function setDockHidden(id, hidden) {
  if (dockHiddenCache[id] === hidden) return;
  dockHiddenCache[id] = hidden;
  document.getElementById(id).classList.toggle('hidden', hidden);
}

function setDockText(id, text) {
  if (dockTextCache[id] === text) return;
  dockTextCache[id] = text;
  document.getElementById(id).textContent = text;
}

function setDockCarLead(hasCar) {
  if (dockFlags.hasCar === hasCar) return;
  dockFlags.hasCar = hasCar;
  document.getElementById('btnCar').classList.toggle('primary', hasCar);
  document.getElementById('actionDock').classList.toggle('carLead', hasCar);
}

function updateActionDock(now) {
  const car = player.car;
  const nearest = car ? null : (nearestEnterableCar(typeof runEnterableCars === 'function' ? runEnterableCars() : cars, player.x, player.y, CAR_ENTER_RADIUS) || draggableGetawayCar() || netNearestRivalCar(player.x, player.y));
  if (nearest) { dockCarTarget = nearest; dockCarSeenAt = now; }
  else if (car) dockCarSeenAt = -Infinity;
  const nearCar = !car && carButtonVisible(!!nearest, dockCarSeenAt, now);
  if (!nearCar) dockCarTarget = null;
  if (dockFlags.inCar !== !!car) { dockFlags.inCar = !!car; closeAllPickers(); }
  const slots = dockSlotsFor({
    inCar: !!car, nearCar, multiplayer: netActive(), tank: !!(car && car.isTank), garage: !!atGarage(), peace: peaceMode(), pickerOpen: isPickerOpen('weapon'), racing: inRaceRun(),
  });
  setDockCarLead(!!slots.car);
  setDockHidden('btnCar', !slots.car);
  if (slots.car) setDockText('btnCarLabel', t(slots.car === 'exit' ? 'hud.exit' : 'hud.enter'));
  setDockHidden('btnHorn', !slots.horn);
  if (slots.horn) setDockText('btnHornIcon', isEmergencyVehicle(car) ? '🚨' : '📣');
  setDockHidden('weaponSlot', !slots.weapon);
  setDockHidden('btnEmote', !slots.emote);
  setDockHidden('enterPrompt', usingTouch || slots.car !== 'enter');
}

function resetActionDock() {
  dockCarTarget = null;
  dockCarSeenAt = -Infinity;
  dockHiddenCache = {}; dockTextCache = {}; dockFlags = {};
  closeAllPickers();
}

const PICKER_AUTOCLOSE_MS = 4000;
const WEAPON_WHEEL_STEP_MS = 120;
const pickerAppliers = new Map();
let openPickerName = null;
let pickerAutoCloseTimer = null;
let lastWheelCycleAt = -Infinity;

function registerPicker(name, applyOpen) {
  pickerAppliers.set(name, applyOpen);
}

function isPickerOpen(name) {
  return openPickerName === name;
}

function setPickerOpen(name, isOpen) {
  if (isOpen) {
    if (openPickerName && openPickerName !== name) pickerAppliers.get(openPickerName)(false);
    openPickerName = name;
    clearTimeout(pickerAutoCloseTimer);
    pickerAutoCloseTimer = setTimeout(closeAllPickers, PICKER_AUTOCLOSE_MS);
  } else if (openPickerName === name) {
    openPickerName = null;
    clearTimeout(pickerAutoCloseTimer);
    pickerAutoCloseTimer = null;
  }
  pickerAppliers.get(name)(isOpen);
}

function closeAllPickers() {
  for (const name of pickerAppliers.keys()) setPickerOpen(name, false);
}

function pickerOwnedFlags() {
  return player.owned.map((owned, index) => owned || index === player.weaponIdx);
}

function pickWeapon(index) {
  queueWeaponKey(index);
  setPickerOpen('weapon', false);
}

function pickVest() {
  vestKey();
  setPickerOpen('weapon', false);
}

function appendPickerEntry(picker, html, equipped, onPick) {
  const entry = document.createElement('button');
  entry.className = equipped ? 'equipped' : '';
  entry.innerHTML = html;
  entry.addEventListener('touchstart', event => { event.preventDefault(); event.stopPropagation(); onPick(); }, { passive: false });
  entry.addEventListener('mousedown', event => { event.preventDefault(); event.stopPropagation(); onPick(); });
  picker.appendChild(entry);
}

function buildWeaponPicker() {
  const picker = document.getElementById('weaponPicker');
  const ownedFlags = pickerOwnedFlags();
  const shopMode = !!nearGunshop();
  const entries = pickerWeapons(ownedFlags, shopMode);
  const vestOnSale = shopMode && netActive();
  picker.textContent = '';
  picker.style.gridTemplateColumns = `repeat(${Math.min(entries.length + (vestOnSale ? 1 : 0), 4)}, 44px)`;
  for (const index of entries) {
    const weapon = WEAPONS[index];
    const price = shopMode && !ownedFlags[index] ? `<span class="price">$${weapon.price}</span>` : '';
    appendPickerEntry(picker, weapon.icon + price, index === player.weaponIdx, () => pickWeapon(index));
  }
  if (vestOnSale) {
    const vestWorn = (player.armor || 0) >= ARMOR_MAX;
    appendPickerEntry(picker, '🦺' + (vestWorn ? '' : `<span class="price">$${VEST_PRICE}</span>`), vestWorn, pickVest);
  }
}

function applyWeaponPickerOpen(isOpen) {
  if (isOpen) atGarage() ? buildGaragePicker() : buildWeaponPicker();
  document.getElementById('weaponPicker').classList.toggle('open', isOpen);
}

function updateWeaponButton() {
  setDockText('btnWeaponIcon', WEAPONS[player.weaponIdx].icon);
  setDockText('btnWeaponBadge', String(player.ammo[player.weaponIdx] | 0));
  setDockHidden('btnWeaponBadge', !!WEAPONS[player.weaponIdx].melee);
}

function toggleWeaponPicker() {
  if (peaceMode()) return;
  setPickerOpen('weapon', !isPickerOpen('weapon'));
}

function cycleWeapon(step) {
  if (peaceMode() || atGarage()) return;
  const next = nextOwnedWeapon(player.owned, player.weaponIdx, step);
  if (next !== player.weaponIdx) queueWeaponKey(next);
}

function cycleWeaponByWheel(deltaY, now) {
  if (!deltaY || now - lastWheelCycleAt < WEAPON_WHEEL_STEP_MS) return;
  lastWheelCycleAt = now;
  cycleWeapon(Math.sign(deltaY));
}

registerPicker('weapon', applyWeaponPickerOpen);
