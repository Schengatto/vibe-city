const PARKED_CAP = 14;
const TAXI_CAP = 3;
const DELIVERY_CAP = 2;

function spawnCentre(focus = spawnFocus()) {
  return cameraActive ? { x: camBaseX + simViewW / 2, y: camBaseY + simViewH / 2 } : focus;
}
const isAmbientCivilian = ped => ped.role === 'civ';
const isAmbientTraffic = car => car.role === 'traffic';
const isAmbientParked = car => car.parkedDecor && car.role === 'parked' && !belongsToGarrison(car);
const isAmbientTaxi = car => car.isTaxi;
const isAmbientDelivery = car => car.isDelivery;

function areaHasRoom(centre, radius, population, belongs, capPerPlayer) {
  if (!MP || MP.length < 2) return true;
  let nearby = 0;
  for (const entity of population) if (belongs(entity) && dist(entity.x, entity.y, centre.x, centre.y) <= radius) nearby++;
  return nearby < capPerPlayer;
}
function spawnAmbientPopulation({ nP, nCiv, nTraf, nPark, nTaxi, nDeliv, inMin, inMax, despawnR }) {
  const centreWithRoom = (population, belongs, capPerPlayer) => {
    const centre = spawnCentre();
    return areaHasRoom(centre, despawnR, population, belongs, capPerPlayer) ? centre : null;
  };
  if (nCiv < TUNING.civilianCap * nP && frame % TUNING.civilianSpawnEvery === 0) {
    const centre = centreWithRoom(peds, isAmbientCivilian, TUNING.civilianCap);
    const p = centre && randomWalkNear(centre.x, centre.y, inMin, inMax);
    if (p) peds.push(makePed(p.x, p.y, 'civ'));
  }
  if (nTraf < TUNING.trafficCap * nP && frame % TUNING.trafficSpawnEvery === 0) {
    const centre = centreWithRoom(cars, isAmbientTraffic, TUNING.trafficCap);
    const c = centre && spawnTrafficNear(centre.x, centre.y, inMin, inMax);
    if (c) cars.push(c);
  }
  if (nPark < PARKED_CAP * nP && frame % 16 === 0) {
    const centre = centreWithRoom(cars, isAmbientParked, PARKED_CAP);
    const p = centre && randomParkingNear(centre.x, centre.y, inMin, inMax);
    if (p) cars.push(makeParked(p.x, p.y, p.angle));
  }
  if (nTaxi < TAXI_CAP * nP && frame % 40 === 0) {
    const centre = centreWithRoom(cars, isAmbientTaxi, TAXI_CAP);
    const c = centre && spawnTrafficNear(centre.x, centre.y, inMin, inMax);
    if (c) { if (!c.livery && !c.isBike && !c.isTaxi) makeTaxi(c); cars.push(c); }
  }
  if (nDeliv < DELIVERY_CAP * nP && frame % 40 === 20) {
    const centre = centreWithRoom(cars, isAmbientDelivery, DELIVERY_CAP);
    const c = centre && spawnTrafficNear(centre.x, centre.y, inMin, inMax);
    if (c) { if (!c.livery && !c.isBike && !c.isTaxi) makeDeliveryMoto(c); cars.push(c); }
  }
  if (frame % FREIGHT_RESTOCK_EVERY_FRAMES === 0) restockFreightLorries();
}
function restockLandmarkVehicles(despawnR) {
  if (frame % 120 !== 0) return;
  for (const lm of landmarks) {
    if (lm.type === 'army' && ARMY_BASE.full) { restockArmyBase(lm); continue; }
    const d = distToNearestPlayer(lm.cx, lm.cy);
    if (d < 600 || d > despawnR) continue;
    if (lm.type === 'army') {
      const tanks = cars.filter(c => c.role === 'parked' && c.serviceType === 'army' && dist(c.x, c.y, lm.cx, lm.cy) < 600).length;
      for (let k = tanks; k < (SERVICE_COUNT.army || 1); k++) parkServiceCar(lm);
      const jeeps = cars.filter(c => c.role === 'parked' && c.serviceType === 'armyjeep' && dist(c.x, c.y, lm.cx, lm.cy) < 600).length;
      for (let k = jeeps; k < 2; k++) parkArmyJeep(lm);
      restoreArmyGuards(lm);
      continue;
    }
    const has = cars.some(c => c.role === 'parked' && c.serviceType === lm.type &&
      dist(c.x, c.y, lm.door.x, lm.door.y) < 600);
    if (!has) parkServiceCar(lm);
  }
}
function managePopulation() {
  const despawnR = Math.max(simViewW, simViewH) * 1.3 + 300;
  const nP = MP ? Math.max(1, MP.length) : 1;
  const viewDiag = dhypot(simViewW, simViewH) / 2;
  const inMin = viewDiag + 80;
  const inMax = viewDiag + Math.max(simViewW, simViewH) * 0.5;
  for (let i = peds.length - 1; i >= 0; i--) {
    const p = peds[i];
    if (p.dead || (!p.storyOwned && p.role !== 'cop' && p.role !== 'fare' && p.role !== 'hungry' && p.role !== 'injured' && p.role !== 'robber' && !belongsToGarrison(p) && distToNearestPlayer(p.x, p.y) > despawnR)) peds.splice(i, 1);
    else if (p.role === 'cop' && (wanted === 0 || distToNearestPlayer(p.x, p.y) > despawnR * 1.4)) peds.splice(i, 1);
    else if (p.role === 'soldier' && !p.guard && (armyAlertT === 0 || distToNearestPlayer(p.x, p.y) > despawnR * 1.4)) peds.splice(i, 1);
  }
  for (let i = cars.length - 1; i >= 0; i--) {
    const c = cars[i];
    if (c.driver === 'player' || c.runVehicle || c.isFreight || c.storyOwned) continue;
    if (c.role === 'getaway') continue;
    if (c.role === 'police' && (wanted < 2 || distToNearestPlayer(c.x, c.y) > despawnR * 1.5)) cars.splice(i, 1);
    else if (c.role === 'armycar' && armyAlertT === 0) cars.splice(i, 1);
    else if (c.role !== 'police' && !belongsToGarrison(c) && distToNearestPlayer(c.x, c.y) > despawnR) cars.splice(i, 1);
  }
  for (let i = coins.length - 1; i >= 0; i--) if (distToNearestPlayer(coins[i].x, coins[i].y) > despawnR) coins.splice(i, 1);
  const nSoldier = chasingSoldiers();
  let nCiv = 0, nCop = 0;
  for (const p of peds) { if (isAmbientCivilian(p)) nCiv++; else if (p.role === 'cop') nCop++; }
  let nTraf = 0, nPark = 0, nTaxi = 0, nDeliv = 0, nArmy = 0, nPolice = 0;
  for (const c of cars) {
    if (isAmbientTraffic(c)) nTraf++; else if (c.role === 'armycar') nArmy++; else if (c.role === 'police') nPolice++;
    if (isAmbientParked(c)) nPark++;
    if (c.isTaxi) nTaxi++;
    if (c.isDelivery) nDeliv++;
  }
  if (!activeRaceMap()) {
    spawnAmbientPopulation({ nP, nCiv, nTraf, nPark, nTaxi, nDeliv, inMin, inMax, despawnR });
    restockLandmarkVehicles(despawnR);
  }
  const wantCoins = 2 * nP;
  if (coins.length < wantCoins && frame % 40 === 0) { const centre = spawnCentre(); spawnCoinNear(centre.x, centre.y, inMin, inMax); }
  if (coins.length < wantCoins && frame % 120 === 0) { const centre = spawnCentre(); spawnAlleyCoin(centre.x, centre.y, inMax); }
  if (armyAlertT > 0) {
    const nHostile = countArmyHostile();
    if (nSoldier < 3 * nHostile && frame % 40 === 0) { const centre = spawnCentre(armySpawnFocus()); const p = randomWalkNear(centre.x, centre.y, inMin, inMax); if (p) peds.push(makeSoldier(p.x, p.y)); }
    if (nArmy < 2 * nHostile && frame % 60 === 0) { const centre = spawnCentre(armySpawnFocus()); const p = randomArmyRoadNear(centre.x, centre.y, inMin, inMax); if (p) cars.push(makeArmyCar(p.x, p.y)); }
  }
  const wantCops = Math.floor(Math.ceil(wanted * nP * TUNING.copsPerStar) * survivalFactor('copMul'));
  const wantCopCars = Math.floor(Math.ceil(Math.max(0, wanted - 1) * nP * TUNING.copsPerStar) * survivalFactor('copMul'));
  if (wanted > 0 && nCop < wantCops && frame % survivalFactor('copSpawnEvery') === 0) { const centre = spawnCentre(policeSpawnFocus()); const p = randomWalkNear(centre.x, centre.y, inMin, inMax); if (p) peds.push(makePed(p.x, p.y, 'cop')); }
  if (wanted >= 2 && nPolice < wantCopCars && frame % survivalFactor('copCarSpawnEvery') === 0) { const centre = spawnCentre(policeSpawnFocus()); const p = randomRoadNear(centre.x, centre.y, inMin, inMax); if (p) { const c = makeCar(p.x, p.y, 'police'); c.wasPolice = true; cars.push(c); } }
}
