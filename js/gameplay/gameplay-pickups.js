function updateCoins() {
  for (let i = coins.length - 1; i >= 0; i--) {
    const k = coins[i];
    k.spin += 0.13; k.bob += 0.08;
    const got = playerTouching(k.x, k.y, 24);
    if (got) {
      asPlayer(got, () => { cash += k.val; updateCash(); }); sfx.coin();
      for (let j = 0; j < 7; j++) { const a = fxRnd(0, TAU), s = fxRnd(1, 3); parts.push({ x: k.x, y: k.y, vx: dcos(a) * s, vy: dsin(a) * s - 1, life: fxRndi(10, 20), color: fxRandom() < .5 ? '#ffe14a' : '#fff2a0', size: fxRnd(2, 4), kind: 'spark' }); }
      coins.splice(i, 1);
    }
  }
}
let cratesSeeded = false, crateSpawnCd = CRATE_RESPAWN_FRAMES;
function crateTileOk(tx, ty) {
  const tile = tileAt(tx, ty);
  return (tile === SIDEWALK || tile === ROAD || tile === GRASS || tile === ALLEY) && !inArmyIsland(tx, ty);
}
function pickCrateKind() {
  let roll = rnd(0, CRATE_LOOT_TOTAL);
  for (const [kind, weight] of CRATE_LOOT) { if (roll < weight) return kind; roll -= weight; }
  return CRATE_LOOT[0][0];
}
function randomCrateSpot() {
  for (let attempt = 0; attempt < 8; attempt++) {
    const spot = randomTileNear(rnd(0, WORLD_W), rnd(0, WORLD_H), 0, 240, crateTileOk);
    if (spot) return spot;
  }
  return null;
}
function nearestCrateDistSq(x, y) {
  let nearest = Infinity;
  for (const crate of crates) nearest = Math.min(nearest, (crate.x - x) ** 2 + (crate.y - y) ** 2);
  return nearest;
}
function spawnCrate() {
  let best = null, bestGap = -1;
  for (let i = 0; i < CRATE_SPAWN_CANDIDATES; i++) {
    const spot = randomCrateSpot();
    const gap = spot ? nearestCrateDistSq(spot.x, spot.y) : -1;
    if (gap > bestGap) { best = spot; bestGap = gap; }
  }
  if (best) crates.push({ x: best.x, y: best.y, k: pickCrateKind() });
}
function openCrate(pl, kind) {
  if (kind === VEST_CRATE) {
    if ((pl.armor | 0) >= ARMOR_MAX) return false;
    pl.armor = ARMOR_MAX;
    pushEvent(pl, 'crate.vest');
    return true;
  }
  if (pl.owned[kind]) return false;
  pl.owned[kind] = true; pl.weaponIdx = kind; grantWeaponAmmo(pl, kind);
  pushEvent(pl, 'crate.weapon', { icon: WEAPONS[kind].icon });
  return true;
}
function crateTarget() {
  return Math.round(MAP_W * MAP_H / CRATE_TILES_PER_CRATE);
}
function canReachCrate(pl, crate) {
  const reach = pl.car ? CRATE_CAR_PICKUP_RADIUS : CRATE_PICKUP_RADIUS;
  return !(pl.downT > 0) && dist(pl.x, pl.y, crate.x, crate.y) < reach;
}
function updateCrates() {
  if (!MP) return;
  const target = crateTarget();
  if (!cratesSeeded) { cratesSeeded = true; for (let i = 0; i < target; i++) spawnCrate(); }
  else if (crates.length >= target) crateSpawnCd = CRATE_RESPAWN_FRAMES;
  else if (--crateSpawnCd <= 0) { spawnCrate(); crateSpawnCd = CRATE_RESPAWN_FRAMES; }
  for (let i = crates.length - 1; i >= 0; i--) {
    const crate = crates[i];
    for (const q of MP) {
      if (!canReachCrate(q, crate)) continue;
      if (openCrate(q, crate.k)) { crates.splice(i, 1); break; }
    }
  }
}
