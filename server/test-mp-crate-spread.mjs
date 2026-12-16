import runtime from './sim-runtime.js';
const { createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const MIN_GAP_TILES = 10;
const isWeaponCrate = crate => crate.k !== -2 && crate.k !== -3;
const nearestNeighbourTiles = (crates, tileSize) => crates.map((crate, i) => Math.min(...crates
  .filter((_, j) => j !== i)
  .map(other => Math.hypot(other.x - crate.x, other.y - crate.y))) / tileSize);

console.log('1) seeded crates are spread across the map, never clustered');
for (const code of ['CRATES1', 'SPREAD2', 'SPREAD3']) {
  const sim = createRoomSim(code);
  sim.addPlayer('Alice', 0);
  sim.tick();
  const crates = sim._crates().filter(isWeaponCrate), gaps = nearestNeighbourTiles(crates, sim._tileSize());
  const smallestGap = Math.min(...gaps);
  ok(crates.length === 40 && smallestGap >= MIN_GAP_TILES, `${code}: ${crates.length} crates, closest pair ${smallestGap.toFixed(1)} tiles apart (>= ${MIN_GAP_TILES})`);
}

console.log('2) a refilled crate lands in the emptiest zone');
{
  const sim = createRoomSim('SPREAD4');
  sim.addPlayer('Alice', 0);
  sim.tick();
  const crates = sim._crates(), tileSize = sim._tileSize(), half = sim._cityWidth() * tileSize / 2;
  const westCount = () => crates.filter(crate => isWeaponCrate(crate) && crate.x < half).length;
  for (let i = crates.length - 1; i >= 0; i--) if (isWeaponCrate(crates[i]) && crates[i].x < half) crates.splice(i, 1);
  ok(westCount() === 0, 'the west half is emptied');
  for (let i = 0; i < 120 * 3; i++) sim.tick();
  ok(westCount() === 3, `the 3 refilled crates all land in the empty west half (${westCount()})`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
