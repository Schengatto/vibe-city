const ARMY_RESTOCK_DISTANCE = 1200, ARMY_SLOT_CLEARANCE = 60, ARMY_PARKING_TOLERANCE = 16, ARMY_VIEW_MARGIN = 80;
const anyArmySpot = () => true;

function armySpotIn(area, clear) {
  for (let i = 0; i < 40; i++) {
    const tx = rndi(area.x0, area.x1), ty = rndi(area.y0, area.y1);
    const wx = (tx + 0.5) * T, wy = (ty + 0.5) * T;
    if (cars.some(c => dist(c.x, c.y, wx, wy) < clear)) continue;
    return { x: wx, y: wy, angle: -Math.PI / 2 };
  }
  return null;
}
const motorPoolBay = lm => ({ x0: lm.layout.motorPool.x0, y0: lm.layout.motorPool.y0 + 1,
                              x1: lm.layout.motorPool.x1, y1: lm.layout.motorPool.y1 - 1 });
const isOnArmySlot = (car, slot) => dist(car.x, car.y, slot.x, slot.y) < ARMY_SLOT_CLEARANCE;
function freeArmySpot(lm, slots, isSpotAllowed) {
  if (!ARMY_BASE.full) return armySpotIn(motorPoolBay(lm), 70);
  return slots.find(slot => isSpotAllowed(slot) && !cars.some(car => isOnArmySlot(car, slot)));
}

function makeSoldier(x, y) {
  const p = makePed(x, y, 'soldier');
  p.shirt = '#3d5226'; p.hair = '#2a2a1e';
  p.shootCd = rndi(25, 50);
  return p;
}
function makeArmyCar(x, y) {
  const c = makeCar(x, y, 'armycar');
  c.livery = 'army'; c.color = '#4a5d33'; c.w = 48; c.h = 25; c.colH = vehicleColH(false, 25);
  applyVehicleProfile(c, 'armyjeep');
  c.hornKind = 'truck'; c.hornF = 185; c.shootCd = rndi(40, 70);
  return c;
}
function parkArmyTank(lm, isSpotAllowed = anyArmySpot) {
  const spot = freeArmySpot(lm, lm.layout.tankSlots, isSpotAllowed);
  if (spot) cars.push(makeServiceCar('army', spot));
}
function parkArmyJeep(lm, isSpotAllowed = anyArmySpot) {
  const sp = freeArmySpot(lm, lm.layout.jeepSlots, isSpotAllowed);
  if (!sp) return;
  const c = makeArmyCar(sp.x, sp.y);
  c.role = 'parked'; c.speed = 0; c.angle = sp.angle; c.serviceType = 'armyjeep';
  cars.push(c);
}

const isParkedInArmyBase = car =>
  car.role === 'parked' && (car.serviceType === 'army' || car.serviceType === 'armyjeep') &&
  inArmyZone(Math.floor(car.x / T), Math.floor(car.y / T));
const armyVehiclesInBase = serviceType => cars.filter(car => car.serviceType === serviceType && isParkedInArmyBase(car));
const belongsToGarrison = entity => ARMY_BASE.full && (!!entity.guard || isParkedInArmyBase(entity));

function parkArmyVehicles(lm, isSpotAllowed = anyArmySpot) {
  for (let k = armyVehiclesInBase('army').length; k < ARMY_BASE.tanks; k++) parkArmyTank(lm, isSpotAllowed);
  for (let k = armyVehiclesInBase('armyjeep').length; k < ARMY_BASE.jeeps; k++) parkArmyJeep(lm, isSpotAllowed);
}
const armyFleets = lm => [{ serviceType: 'army', slots: lm.layout.tankSlots }, { serviceType: 'armyjeep', slots: lm.layout.jeepSlots }];
function strayVehiclesOf({ serviceType, slots }, isSpotAllowed) {
  const isWellParked = car => slots.some(slot => dist(car.x, car.y, slot.x, slot.y) < ARMY_PARKING_TOLERANCE);
  return armyVehiclesInBase(serviceType).filter(car => isSpotAllowed(car) && !isWellParked(car));
}
function strayWithoutFreeSlot({ serviceType, slots }, strays, isSpotAllowed) {
  const isBlocked = slot => cars.some(car => !strays.includes(car) && isOnArmySlot(car, slot));
  const refillable = slots.filter(slot => isSpotAllowed(slot) && !isBlocked(slot));
  const surplus = Math.max(0, armyVehiclesInBase(serviceType).length - slots.length);
  const fleetStrays = strays.filter(car => car.serviceType === serviceType);
  if (fleetStrays.length <= surplus + refillable.length) return undefined;
  return fleetStrays.find(car => !refillable.some(slot => isOnArmySlot(car, slot))) || fleetStrays[0];
}
function removeStrayArmyVehicles(lm, isSpotAllowed) {
  const fleets = armyFleets(lm);
  let strays = fleets.flatMap(fleet => strayVehiclesOf(fleet, isSpotAllowed));
  const nextToKeep = () => fleets.map(fleet => strayWithoutFreeSlot(fleet, strays, isSpotAllowed)).find(Boolean);
  for (let kept = nextToKeep(); kept; kept = nextToKeep()) strays = strays.filter(car => car !== kept);
  for (const car of strays) cars.splice(cars.indexOf(car), 1);
}

const guardStart = duty => duty.post || duty.route[0];
function makeGuard(lm, duty) {
  const start = guardStart(duty);
  const p = makeSoldier(start.x, start.y);
  p.guard = true; p.baseLm = landmarks.indexOf(lm); p.duty = duty;
  p.routeIndex = 0; p.pauseT = 0;
  p.facing = duty.post ? duty.post.facing : 0;
  return p;
}
function restoreArmyGuards(lm, isSpotAllowed = anyArmySpot) {
  for (const duty of lm.guardDuties) {
    if (!isSpotAllowed(guardStart(duty)) || peds.some(p => p.guard && p.duty === duty)) continue;
    peds.push(makeGuard(lm, duty));
  }
}
const isNearCameraView = ({ x, y }) => cameraActive &&
  x > camBaseX - ARMY_VIEW_MARGIN && x < camBaseX + simViewW + ARMY_VIEW_MARGIN &&
  y > camBaseY - ARMY_VIEW_MARGIN && y < camBaseY + simViewH + ARMY_VIEW_MARGIN;
function restockArmyBase(lm) {
  if (armyAlertT > 0) return;
  const hiddenDistance = Math.max(ARMY_RESTOCK_DISTANCE, dhypot(simViewW, simViewH) / 2 + ARMY_VIEW_MARGIN);
  const isOutOfSight = spot => distToNearestPlayer(spot.x, spot.y) > hiddenDistance && !isNearCameraView(spot);
  removeStrayArmyVehicles(lm, isOutOfSight);
  parkArmyVehicles(lm, isOutOfSight);
  restoreArmyGuards(lm, isOutOfSight);
}
