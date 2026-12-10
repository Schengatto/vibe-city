import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const SAMPLES = 80, PICKUP_REACH = 62;
const ORIGINS = { downtown: [0.27, 0.12], westMid: [0.3, 0.5], golf: [0.59, 0.38], coral: [0.53, 0.57], eastNorth: [0.78, 0.25] };

function worldContext(code) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(context);
  vm.runInContext(runtime.BUNDLE, context, { timeout: 30000 });
  return expression => vm.runInContext(expression, context);
}

const run = worldContext('ISLAND');
const runCity = worldContext('GABC12');

run(`globalThis.roadWithinReach = point => {
  const tx = Math.floor(point.x / T), ty = Math.floor(point.y / T);
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const roadCentreDistance = dist(point.x, point.y, (tx + dx + 0.5) * T, (ty + dy + 0.5) * T);
    if (tileAt(tx + dx, ty + dy) === ROAD && roadCentreDistance < ${PICKUP_REACH}) return true;
  }
  return false;
};
globalThis.legalTarget = point => { const tx = Math.floor(point.x / T), ty = Math.floor(point.y / T); return tileAt(tx, ty) === SIDEWALK && !spCityRejectsTile(tx, ty); };
globalThis.sampleJobTargets = (fx, fy) => {
  resetJobRandom();
  const targets = [];
  for (let i = 0; i < ${SAMPLES}; i++) {
    player.x = fx * WORLD_W; player.y = fy * WORLD_H; peds.length = 0;
    taxi.phase = 'idle'; taxi.fare = null; spawnFare(); targets.push(taxi.fare && { x: taxi.fare.x, y: taxi.fare.y });
    rescue.phase = 'idle'; rescue.patient = null; spawnEmergency(); targets.push(rescue.patient && { x: rescue.patient.x, y: rescue.patient.y });
  }
  return targets;
};`);

console.log('1) golf origin never returns null');
const golfDraws = run(`(() => { resetJobRandom(); const draws = [];
  for (let i = 0; i < ${SAMPLES}; i++) draws.push(randomPublicKerbsideNear(0.59 * WORLD_W, 0.38 * WORLD_H, 500, 1600, jobRandom));
  return draws.map(point => point && { x: point.x, y: point.y, kerb: roadWithinReach(point), legal: legalTarget(point) }); })()`);
ok(golfDraws.every(Boolean), `${SAMPLES} kerbside lookups from golf all return a tile (nulls: ${golfDraws.filter(point => !point).length})`);
ok(golfDraws.every(point => point && point.kerb && point.legal), 'every golf lookup is a legal kerbside sidewalk tile');

console.log('2) fare and injured targets sit within pickup reach of a road');
for (const [name, [fx, fy]] of Object.entries(ORIGINS)) {
  const targets = run(`sampleJobTargets(${fx}, ${fy}).map(point => point && { kerb: roadWithinReach(point), legal: legalTarget(point) })`);
  ok(targets.every(Boolean), `${name}: every fare and injured spawn succeeds`);
  ok(targets.every(point => point && point.kerb), `${name}: every target has a road tile centre within ${PICKUP_REACH} px`);
  ok(targets.every(point => point && point.legal), `${name}: no target on water, Pelican or bridge deck`);
}

console.log('3) pizza client is kerbside');
const pizzaClients = run(`(() => { resetJobRandom(); const clients = [];
  for (let i = 0; i < 20; i++) { player.x = 0.3 * WORLD_W; player.y = 0.5 * WORLD_H; peds.length = 0; pizza.phase = 'idle'; pizza.client = null; spawnOrder(); clients.push(pizza.client && roadWithinReach(pizza.client)); }
  return clients; })()`);
ok(pizzaClients.every(Boolean), 'every pizza client stands within pickup reach of a road');

console.log('4) the fallback widens past an empty ring');
const widened = run(`(() => { const point = kerbsideTileAlongRoads(0.59 * WORLD_W, 0.38 * WORLD_H, 0, 1, jobRandom); return point && { kerb: roadWithinReach(point), legal: legalTarget(point) }; })()`);
ok(widened && widened.kerb && widened.legal, 'an empty 1 px ring widens until a kerbside tile is found');

console.log('5) other maps keep the plain sidewalk helper and its stream');
const cityDraws = runCity(`(() => { const draw = helper => { resetJobRandom(); return [0, 1, 2, 3, 4].map(() => { const point = helper(player.x, player.y, 500, 1600, jobRandom); return point && [point.x, point.y]; }).concat(jobRandom()); };
  return JSON.stringify(draw(randomPublicKerbsideNear)) === JSON.stringify(draw(randomPublicSidewalkNear)); })()`);
ok(cityDraws, 'on a city map randomPublicKerbsideNear equals randomPublicSidewalkNear draw for draw');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
