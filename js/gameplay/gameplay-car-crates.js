const CAR_CRATE_KINDS = [OIL_CRATE, CARGUN_CRATE];
const CAR_CRATES_PER_KIND = 2;
const CAR_CRATE_CANDIDATES = 12;
const CAR_CRATE_REFILL = {
  [OIL_CRATE]: { key: 'crate.oil', isFull: car => (car.oil | 0) >= CAR_OIL_MAX, fill: car => { car.oil = CAR_OIL_MAX; } },
  [CARGUN_CRATE]: { key: 'crate.carGun', isFull: car => (car.gunAmmo | 0) >= CAR_GUN_AMMO_MAX, fill: car => { car.gunAmmo = CAR_GUN_AMMO_MAX; } },
};
const carCrateRespawnCd = {};
let carCratesSeeded = false;

const isCarCrateKind = kind => kind === OIL_CRATE || kind === CARGUN_CRATE;

function weaponCrateCount() {
  let count = 0;
  for (const crate of crates) if (!isCarCrateKind(crate.k)) count++;
  return count;
}

function cratesOfKind(kind) {
  return crates.filter(crate => crate.k === kind);
}

function farthestFromSiblings(candidates, siblings) {
  let best = null, bestGap = -1;
  for (const spot of candidates) {
    const gap = siblings.reduce((nearest, other) => Math.min(nearest, dist(spot.x, spot.y, other.x, other.y)), Infinity);
    if (gap > bestGap) { best = spot; bestGap = gap; }
  }
  return best;
}

function spawnCarCrate(kind) {
  const candidates = [];
  for (let i = 0; i < CAR_CRATE_CANDIDATES; i++) {
    const spot = randomCrateSpot();
    if (spot) candidates.push(spot);
  }
  const spot = farthestFromSiblings(candidates, cratesOfKind(kind));
  if (spot) crates.push({ x: spot.x, y: spot.y, k: kind });
}

function tryOpenCarCrate(pl, crate) {
  const refill = CAR_CRATE_REFILL[crate.k];
  if (!pl.car || !garageCarOk(pl.car) || refill.isFull(pl.car)) return false;
  if (!canReachCrate(pl, crate)) return false;
  refill.fill(pl.car);
  pushEvent(pl, refill.key);
  return true;
}

function collectCarCrates() {
  for (let i = crates.length - 1; i >= 0; i--) {
    const crate = crates[i];
    if (!isCarCrateKind(crate.k)) continue;
    if (MP.some(pl => tryOpenCarCrate(pl, crate))) crates.splice(i, 1);
  }
}

function refillCarCrates(kind) {
  if (cratesOfKind(kind).length >= CAR_CRATES_PER_KIND) { carCrateRespawnCd[kind] = CRATE_RESPAWN_FRAMES; return; }
  if (--carCrateRespawnCd[kind] > 0) return;
  spawnCarCrate(kind);
  carCrateRespawnCd[kind] = CRATE_RESPAWN_FRAMES;
}

function updateCarCrates() {
  if (!MP) return;
  if (!carCratesSeeded) {
    carCratesSeeded = true;
    for (const kind of CAR_CRATE_KINDS) { carCrateRespawnCd[kind] = CRATE_RESPAWN_FRAMES; for (let i = 0; i < CAR_CRATES_PER_KIND; i++) spawnCarCrate(kind); }
  }
  collectCarCrates();
  CAR_CRATE_KINDS.forEach(refillCarCrates);
}
