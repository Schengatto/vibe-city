const FREIGHT_LORRY_MAX = 4;
const FREIGHT_LORRY_SPACING_PX = 1700;
const FREIGHT_LORRY_PARK_REACH_PX = 320;
const FREIGHT_RESTOCK_MIN_PLAYER_PX = 900;
const FREIGHT_RESTOCK_EVERY_FRAMES = 120;
const FREIGHT_DEPOT_ZONES = [INDUSTRIAL, PORT];
const FREIGHT_EXCLUDED_DEST_STYLES = ['warehouse', 'workshop'];

const buildingDoor = building => buildingDoorAt(building, T);

function freightBuildingZone(building) {
  if (!IS_ISLAND) return building.district;
  return spCityZoneAt((building.x0 + building.x1) >> 1, (building.y0 + building.y1) >> 1);
}

function freightDepotWarehouses() {
  const warehouses = bldgs.filter(building => building.style === 'warehouse');
  return FREIGHT_DEPOT_ZONES.flatMap(zone => warehouses.filter(building => freightBuildingZone(building) === zone));
}

const farFromFreightLorries = (lorries, x, y) => lorries.every(lorry => dist(lorry.x, lorry.y, x, y) >= FREIGHT_LORRY_SPACING_PX);

function makeFreightLorry(spot) {
  const lorry = makeLorry(makeParked(spot.x, spot.y, spot.angle));
  lorry.isFreight = true;
  lorry.parkedDecor = false;
  return lorry;
}

const freightLorriesEnabled = () => IS_ISLAND && !ACTIVE_ARENA;

function addFreightLorries(lorries, minPlayerPx) {
  for (const building of freightDepotWarehouses()) {
    if (lorries.length >= FREIGHT_LORRY_MAX) break;
    const door = buildingDoor(building);
    if (!door || !farFromFreightLorries(lorries, door.x, door.y)) continue;
    if (minPlayerPx && distToNearestPlayer(door.x, door.y) < minPlayerPx) continue;
    const spot = randomParkingNear(door.x, door.y, 30, FREIGHT_LORRY_PARK_REACH_PX);
    if (!spot || !farFromFreightLorries(lorries, spot.x, spot.y)) continue;
    const lorry = makeFreightLorry(spot);
    lorries.push(lorry);
    cars.push(lorry);
  }
  return lorries.length;
}

function parkFreightLorries() {
  return freightLorriesEnabled() ? addFreightLorries([], 0) : 0;
}

function restockFreightLorries() {
  if (!freightLorriesEnabled()) return;
  const lorries = cars.filter(car => car.isFreight);
  if (lorries.length < FREIGHT_LORRY_MAX) addFreightLorries(lorries, FREIGHT_RESTOCK_MIN_PLAYER_PX);
}

function nearestWarehouseDoor(x, y) {
  let nearest = null, nearestDistance = Infinity;
  for (const building of bldgs) {
    if (building.style !== 'warehouse') continue;
    const door = buildingDoor(building);
    const distance = door ? dist(door.x, door.y, x, y) : Infinity;
    if (distance < nearestDistance) { nearest = door; nearestDistance = distance; }
  }
  return nearest;
}

function freightDoorsBetween(from, minPx, maxPx) {
  const doors = [];
  for (const building of bldgs) {
    if (FREIGHT_EXCLUDED_DEST_STYLES.includes(building.style)) continue;
    const door = buildingDoor(building);
    const distance = door ? dist(door.x, door.y, from.x, from.y) : -1;
    if (distance >= minPx && distance <= maxPx) doors.push(door);
  }
  return doors;
}
