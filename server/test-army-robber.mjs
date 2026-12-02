import runtime from './sim-runtime.js';
const { createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const ISLAND_BANKS = 5, CHASE_GAP = 150, CHASE_FRAMES = 240, ANGLES = 24;

function islandTilesOf(base) {
  return { x0: base.x0 - ISLAND_BANKS, y0: base.y0 - ISLAND_BANKS, x1: base.x1 + ISLAND_BANKS, y1: base.y1 + ISLAND_BANKS };
}

function startSpots(sim, base, island) {
  const T = sim._tileSize(), solid = [sim._tileKinds().BUILDING, sim._tileKinds().TREE, sim._tileKinds().WATER, sim._tileKinds().PROP];
  const spots = [];
  for (let k = 0; k < ANGLES; k++) {
    const angle = k / ANGLES * Math.PI * 2, farX = base.cx + Math.cos(angle) * 1e5, farY = base.cy + Math.sin(angle) * 1e5;
    const x = Math.max(island.x0 * T - 40, Math.min((island.x1 + 1) * T + 40, farX));
    const y = Math.max(island.y0 * T - 40, Math.min((island.y1 + 1) * T + 40, farY));
    if (!solid.includes(sim._tileAt(Math.floor(x / T), Math.floor(y / T)))) spots.push({ x, y, angle });
  }
  return spots;
}

function robbersReachingIsland(code) {
  const sim = createRoomSim(code), T = sim._tileSize();
  const base = sim._landmarks().find(l => l.type === 'army'), island = islandTilesOf(base);
  const onIsland = p => {
    const tx = Math.floor(p.x / T), ty = Math.floor(p.y / T);
    return tx >= island.x0 && tx <= island.x1 && ty >= island.y0 && ty <= island.y1;
  };
  const chaser = sim._player(sim.addPlayer('Chaser', 0));
  let reached = 0;
  for (const spot of startSpots(sim, base, island)) {
    const robber = sim._spawnPed(spot.x, spot.y, 'robber');
    let entered = false;
    for (let f = 0; f < CHASE_FRAMES && !entered && !robber.dead; f++) {
      chaser.x = robber.x + Math.cos(spot.angle) * CHASE_GAP; chaser.y = robber.y + Math.sin(spot.angle) * CHASE_GAP;
      sim.tick();
      entered = onIsland(robber);
    }
    if (entered) reached++;
    robber.dead = true;
  }
  return reached;
}

console.log('a robber chased towards the army base turns away from the island');
for (const code of ['PSHIFT', 'UVR3NT']) {
  const reached = robbersReachingIsland(code);
  ok(reached === 0, code + ': no robber flees onto the army island (' + reached + ' did)');
}

console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} ok, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
