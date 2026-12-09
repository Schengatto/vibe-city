import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE, JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const SAMPLES = 3000, T = 32;

function bundleContext(code, nonce) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  if (nonce) context.ISLAND_SEED_NONCE = nonce;
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: 30000 });
  vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'core/save.js'), 'utf8'), context, { filename: 'core/save.js' });
  return expression => vm.runInContext(expression, context);
}

const run = bundleContext('ISLAND');
const runAlpha = bundleContext('ISLAND', 'a');
const runBeta = bundleContext('ISLAND', 'b');
const runCity = bundleContext('GABC12');

const spawnOf = read => read('({ x: player.x, y: player.y })');
const classifyIsland = point => run(`(() => { const tx = Math.floor(${point.x} / ${T}), ty = Math.floor(${point.y} / ${T}); return { water: spCityIsWaterTile(tx, ty), pelican: spCityOnPelican(tx, ty), bridge: spCityOnBridge(tx, ty), land: spCityLandmassAt(tx, ty) }; })()`);
const onLand = spot => { const kind = classifyIsland(spot); return !kind.water && !kind.pelican && !kind.bridge; };

console.log('--- fixed spawn');
const spawn = spawnOf(run);
const spawnTile = { tx: Math.floor(spawn.x / T), ty: Math.floor(spawn.y / T) };
ok(run(`spCityZoneAt(${spawnTile.tx}, ${spawnTile.ty}) === DOWNTOWN`), 'the spawn is in the Downtown zone');
ok(run(`tileAt(${spawnTile.tx}, ${spawnTile.ty}) === ROAD`), 'the spawn is on a road tile');
ok(run(`nodes.some(node => node.x === ${spawn.x} && node.y === ${spawn.y})`), 'the spawn is a road node');
const spawnPoint = run('spCitySpawnPoint()');
ok(spawnPoint.x === spawn.x && spawnPoint.y === spawn.y, 'spCitySpawnPoint matches the player start');
ok(spawn.x !== run('WORLD_W / 2') || spawn.y !== run('WORLD_H / 2'), 'the start is not the map centre');
const againSpawn = spawnOf(bundleContext('ISLAND'));
const alphaSpawn = spawnOf(runAlpha), betaSpawn = spawnOf(runBeta);
ok(againSpawn.x === spawn.x && againSpawn.y === spawn.y, 'the spawn is equal across two sims');
ok(alphaSpawn.x === spawn.x && alphaSpawn.y === spawn.y && betaSpawn.x === spawn.x && betaSpawn.y === spawn.y, 'the spawn is equal across nonces');
const joined = run('(() => { const joiner = makeSimPlayer("x", 0); return { x: joiner.x, y: joiner.y }; })()');
ok(joined.x === spawn.x && joined.y === spawn.y, 'a server-sim player starts at the same spawn');
const sleighSource = fs.readFileSync(path.join(JS_DIR, 'events/xmas-run.js'), 'utf8');
const sleighBody = sleighSource.slice(sleighSource.indexOf('function seatXmasSleigh'), sleighSource.indexOf('function buildXmasResult'));
ok(/IS_ISLAND \? spCitySpawnPoint\(\)/.test(sleighBody) && /randomParkingNear\(origin\.x, origin\.y/.test(sleighBody), 'the Xmas sleigh seats from the spawn point, not the map centre');

console.log('--- gameplay-only nonce');
const digestOf = read => read('computeWorldDigest()');
ok(digestOf(runAlpha) === digestOf(runBeta) && digestOf(runAlpha) === digestOf(run), 'the world digest is equal across nonces');
ok(runAlpha('jobRandom()') !== runBeta('jobRandom()'), 'the first jobRandom draw differs across nonces');
const jobAfterReset = read => read('(resetJobRandom(), jobRandom())');
ok(jobAfterReset(runAlpha) !== jobAfterReset(run), 'resetJobRandom keeps the nonce');
ok(jobAfterReset(runAlpha) === jobAfterReset(runAlpha), 'resetJobRandom is repeatable');
ok(runAlpha('fxRandom()') !== runBeta('fxRandom()'), 'the first fxRandom draw differs across nonces');
ok(runAlpha('(resetSimRandom(), random())') !== runBeta('(resetSimRandom(), random())'), 'resetSimRandom keeps the nonce');
ok(jobAfterReset(runCity) === jobAfterReset(bundleContext('GABC12')), 'P/M/G job stream stays repeatable');
const cityWithNonce = bundleContext('GABC12', 'z');
const cityDraws = read => read('(resetJobRandom(), resetSimRandom(), [jobRandom(), random()])').join();
ok(cityDraws(runCity) === cityDraws(cityWithNonce), 'P/M/G :JOBS and :SIM seeds ignore the nonce');

console.log('--- spot pickers never land on water, Pelican or a bridge');
run('globalThis.spotSeed = 12345; globalThis.lcg = () => (spotSeed = (Math.imul(spotSeed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;');
const sampleHelper = helperCall => run(`(() => { const spots = []; for (let i = 0; i < ${SAMPLES}; i++) { const cx = lcg() * WORLD_W, cy = lcg() * WORLD_H; const spot = ${helperCall}; if (spot) spots.push({ x: spot.x, y: spot.y }); } return spots; })()`);
const groundCheck = '(tx, ty) => tileAt(tx, ty) === SIDEWALK || tileAt(tx, ty) === ROAD || tileAt(tx, ty) === GRASS';
const helperCalls = {
  randomWalkNear: 'randomWalkNear(cx, cy, 0, 900)',
  randomRoadNear: 'randomRoadNear(cx, cy, 0, 900)',
  randomPublicRoadNear: 'randomPublicRoadNear(cx, cy, 0, 900)',
  randomPublicSidewalkNear: 'randomPublicSidewalkNear(cx, cy, 0, 900)',
  crate: 'randomTileNear(cx, cy, 0, 240, crateTileOk)',
  coin: `randomTileNear(cx, cy, 0, 900, ${groundCheck})`,
  alley: 'randomTileNear(cx, cy, 0, 900, (tx, ty) => tileAt(tx, ty) === ALLEY)',
  parking: 'randomParkingNear(cx, cy, 40, 600)',
};
for (const [name, call] of Object.entries(helperCalls)) {
  const spots = sampleHelper(call);
  const bad = spots.filter(spot => !onLand(spot));
  ok(spots.length > 20 && bad.length === 0, `${name}: ${spots.length} spots, ${bad.length} on water, Pelican or a bridge`);
}

console.log('--- real spawn functions');
const crateSpots = run(`(() => { crates.length = 0; for (let i = 0; i < ${SAMPLES / 10}; i++) spawnCrate(); return crates.map(c => ({ x: c.x, y: c.y })); })()`);
ok(crateSpots.length > 0 && crateSpots.every(onLand), `spawnCrate stays on land (${crateSpots.length})`);
const coinSpots = run(`(() => { coins.length = 0; for (let i = 0; i < ${SAMPLES / 10}; i++) spawnCoinNear(lcg() * WORLD_W, lcg() * WORLD_H, 0, 900); return coins.map(c => ({ x: c.x, y: c.y })); })()`);
ok(coinSpots.length > 0 && coinSpots.every(onLand), `spawnCoinNear stays on land (${coinSpots.length})`);
const seededPeds = run("peds.filter(ped => ped.role === 'civ').map(ped => ({ x: ped.x, y: ped.y }))");
ok(seededPeds.length > 0 && seededPeds.every(onLand), `seedWorld civilians (${seededPeds.length}) start on land`);
const shiftSpots = run(`(() => { const spots = []; for (let i = 0; i < 200; i++) { player.x = lcg() * WORLD_W; player.y = lcg() * WORLD_H; const spot = randomParkingNear(player.x, player.y, 40, 400 - HALF_ROAD); if (spot) spots.push({ x: spot.x, y: spot.y }); } return spots; })()`);
ok(shiftSpots.length > 0 && shiftSpots.every(spot => !classifyIsland(spot).pelican), `the shift parking radius never lands on Pelican (${shiftSpots.length})`);
run(`player.x = ${spawn.x}; player.y = ${spawn.y};`);

console.log('--- traffic and parking skip Pelican edges except the gate approach');
const hostileEdges = run('edges.map((edge, index) => index).filter(index => spCityEdgeIsHostile(index))');
const gateEdges = run('edges.map((edge, index) => index).filter(index => edges[index].a === spCityPelicanGateNode || edges[index].b === spCityPelicanGateNode)');
ok(hostileEdges.length > 0, `Pelican has hostile edges (${hostileEdges.length})`);
ok(gateEdges.length > 0 && gateEdges.every(index => !hostileEdges.includes(index) && !run(`spCityEdgeBlocksSpawn(${index})`)), 'the gate approach edge stays available');
const gateSpawns = run(`(() => { const hits = []; for (const index of ${JSON.stringify(gateEdges)}) { const mid = edgePos(edges[index], 0.5); for (let i = 0; i < 400; i++) { const car = islandSpawnTrafficNear(mid.x, mid.y, 0, 300); if (car) hits.push(car.edge); } } return hits; })()`);
ok(gateSpawns.some(index => gateEdges.includes(index)), `traffic can spawn on the gate approach edge (${gateSpawns.filter(index => gateEdges.includes(index)).length} spawns)`);
const trafficEdges = run(`(() => { const used = new Set(); for (let i = 0; i < ${SAMPLES / 5}; i++) { const car = islandSpawnTrafficNear(lcg() * WORLD_W, lcg() * WORLD_H, 0, 1500); if (car) used.add(car.edge); } return [...used]; })()`);
ok(trafficEdges.length > 20 && trafficEdges.every(index => !hostileEdges.includes(index)), `traffic spawned on ${trafficEdges.length} edges, none hostile`);
ok(runCity('edges.every((edge, index) => !spCityEdgeIsHostile(index))'), 'P/M/G worlds have no hostile edges');

console.log('--- no traffic or parking spawn on a bridge deck');
const bridgeEdges = run('[...spCityBridgeEdgeSet]');
const bridgeHeadSpots = run(`(() => { const spots = []; for (const index of spCityBridgeEdgeSet) { const head = edgePos(edges[index], 0); const reach = edgesNear(head.x, head.y, 1500); if (reach.some(other => !spCityBridgeEdgeSet.has(other) && !spCityEdgeIsHostile(other))) spots.push({ x: head.x, y: head.y }); } return spots; })()`);
ok(bridgeEdges.length > 0 && bridgeHeadSpots.length > 0, `the sample centres include bridge heads (${bridgeHeadSpots.length} of ${bridgeEdges.length} bridge edges)`);
const spawnsNearBridges = run(`(() => { const centres = ${JSON.stringify(bridgeHeadSpots)}; const traffic = [], parked = []; for (const centre of centres) for (let i = 0; i < 20; i++) { const car = islandSpawnTrafficNear(centre.x, centre.y, 0, 600); if (car) traffic.push(car.edge); const spot = islandRandomParkingNear(centre.x, centre.y, 0, 600); if (spot) parked.push(spCityOnBridge(Math.floor(spot.x / T), Math.floor(spot.y / T))); } return { traffic, parked }; })()`);
ok(spawnsNearBridges.traffic.length > 50, `traffic spawns happen around bridge heads (${spawnsNearBridges.traffic.length})`);
ok(spawnsNearBridges.traffic.every(index => !bridgeEdges.includes(index) || gateEdges.includes(index)), 'traffic never spawns on a bridge edge');
ok(spawnsNearBridges.parked.length > 20 && spawnsNearBridges.parked.every(onBridge => !onBridge), `parking never spawns on a bridge deck (${spawnsNearBridges.parked.length})`);

console.log('--- army spawns stay available at the Pelican base');
const armyRing = run(`(() => { const door = landmarks.find(lm => lm.type === 'army').door; let hits = 0, onPelican = 0; for (let i = 0; i < 300; i++) { const spot = randomArmyRoadNear(door.x, door.y, 80, 520); if (!spot) continue; hits++; if (spCityOnPelican(spot.tx, spot.ty)) onPelican++; } return { hits, onPelican }; })()`);
ok(armyRing.hits > 100 && armyRing.onPelican === armyRing.hits, `randomArmyRoadNear around the army door finds Pelican roads (${armyRing.hits}/300)`);
const civilianRing = run(`(() => { const door = landmarks.find(lm => lm.type === 'army').door; let pelican = 0; for (let i = 0; i < 300; i++) { const spot = randomRoadNear(door.x, door.y, 80, 520); if (spot && spCityOnPelican(spot.tx, spot.ty)) pelican++; } return pelican; })()`);
ok(civilianRing === 0, 'randomRoadNear (police) still skips Pelican');

console.log('--- taxi from the spawn');
const ride = run(`(() => { player.x = ${spawn.x}; player.y = ${spawn.y}; taxi.phase = 'idle'; spawnFare(); const fared = taxi.phase === 'pickup'; startRide(); return { fared, phase: taxi.phase, dest: taxi.dest }; })()`);
const destination = ride.dest && classifyIsland(ride.dest);
ok(ride.fared && ride.phase === 'ride' && destination && !destination.water && !destination.pelican && destination.land > 0, 'startRide finds a destination on land from the spawn');
const missing = run(`(() => { const original = randomTileNear; taxi.phase = 'idle'; spawnFare(); randomTileNear = () => null; try { startRide(); } catch (error) { return 'threw'; } finally { randomTileNear = original; } return taxi.phase; })()`);
ok(missing === 'idle', 'a missing destination cancels the ride without throwing');

console.log('--- save fallback');
const waterTile = run(`(() => { for (let ty = 4; ty < MAP_H; ty++) for (let tx = 4; tx < MAP_W; tx++) if (tileAt(tx, ty) === WATER && tileAt(tx + 1, ty) === WATER) return { x: (tx + 0.5) * ${T}, y: (ty + 0.5) * ${T} }; })()`);
const applySavedAt = (x, y, tagged = true) => run(`(() => { player.x = ${spawn.x}; player.y = ${spawn.y}; applySave({ v: SAVE_VERSION, code: ROOM_CODE, ${tagged ? 'mapTag: SP_CITY_SAVE_TAG, ' : ''}player: { x: ${x}, y: ${y} } }); return { x: player.x, y: player.y }; })()`);
const fromWater = applySavedAt(waterTile.x, waterTile.y);
ok(fromWater.x === spawn.x && fromWater.y === spawn.y, 'a saved position on water keeps the player at the spawn');
const road = run(`(() => { const node = nodes.find(node => !boxHits(node.x, node.y, player.r, player.r) && !spCityRejectsTile(Math.floor(node.x / ${T}), Math.floor(node.y / ${T})) && Math.hypot(node.x - ${spawn.x}, node.y - ${spawn.y}) > 300); return { x: node.x, y: node.y }; })()`);
const fromRoad = applySavedAt(road.x, road.y);
ok(fromRoad.x === road.x && fromRoad.y === road.y, 'a saved position on land is restored');
const fromUntagged = applySavedAt(road.x, road.y, false);
ok(fromUntagged.x === spawn.x && fromUntagged.y === spawn.y, 'an untagged (placeholder map) save with a land position falls back to the spawn');
ok(run('captureSave().mapTag === SP_CITY_SAVE_TAG') && runCity('captureSave().mapTag === undefined'), 'only island saves carry the map tag');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
