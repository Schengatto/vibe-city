import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const FULL_CITIES = ['PABC12', 'MABC12', 'GABC12', 'ISLAND'], COMPACT_CITY = 'PSHIFT';

const HELPERS = `
var base = landmarks.find(lm => lm.type === 'army');
var guards = () => peds.filter(p => p.guard && !p.dead);
var yardSoldiers = () => peds.filter(p => p.yard);
var freeChasers = () => peds.filter(p => p.role === 'soldier' && !p.guard && !p.yard);
var tilesOf = rect => Array.from({ length: (rect.x1 - rect.x0 + 1) * (rect.y1 - rect.y0 + 1) }, (_, i) =>
  [rect.x0 + i % (rect.x1 - rect.x0 + 1), rect.y0 + Math.floor(i / (rect.x1 - rect.x0 + 1))]).filter(([x, y]) => !solidTile(x, y));
var OFFSETS = [[0, 0], [15, 15], [-15, 15], [15, -15], [-15, -15]];
var startIn = ([x, y]) => {
  const centre = armyTileCentre(x, y), [dx, dy] = OFFSETS[(x + 2 * y) % OFFSETS.length];
  const shifted = { x: centre.x + dx, y: centre.y + dy };
  return boxHits(shifted.x, shifted.y, 8, 8) ? centre : shifted;
};
var reaches = (walker, step, isThere, provenSpots = new Set()) => {
  const walked = [], spotKey = () => Math.round(walker.x) * 1e5 + Math.round(walker.y);
  const isDone = () => provenSpots.has(spotKey()) || isThere(walker);
  for (let ticks = 0; ticks < 4000 && !isDone(); ticks++) { walked.push(spotKey()); step(walker); }
  const arrived = isDone();
  if (arrived) walked.forEach(key => provenSpots.add(key));
  return arrived;
};
var walksToDuty = (start, post, provenSpots) =>
  reaches(Object.assign(makeGuard(base, { post }), start), updateGuardIdle, guard => dist(guard.x, guard.y, post.x, post.y) <= 4, provenSpots);
var dutyPoints = () => [...new Map(base.guardDuties.flatMap(duty => duty.post || duty.route).map(point => [point.x + ',' + point.y, point])).values()];
var stuckOnTheWayToDuty = () => {
  const starts = tilesOf(base).map(startIn);
  return dutyPoints().flatMap(point => {
    const provenSpots = new Set();
    return starts.filter(start => !walksToDuty(start, point, provenSpots));
  });
};
var hostileAt = spot => { const target = { x: spot.x, y: spot.y, r: 8, downT: 0, armyHostileT: 1e9 }; MP = [target]; armyAlertT = 1e9; return target; };
var makeYardSoldier = start => Object.assign(makeSoldier(start.x, start.y), { yard: true, baseLm: landmarks.indexOf(base) });
var chaseStep = soldier => { updateSoldier(soldier); bullets.length = 0; };
var yardStartsThatFail = (spot, isThere) => {
  const target = hostileAt(spot), provenSpots = new Set();
  return tilesOf(base.layout.musterYard).map(startIn).filter(start => !reaches(makeYardSoldier(start), chaseStep, p => isThere(p, target), provenSpots));
};
var besideBuilding = b => {
  const middleX = (b.x0 + b.x1) >> 1, middleY = (b.y0 + b.y1) >> 1;
  return [[middleX, b.y0 - 1], [middleX, b.y1 + 1], [b.x0 - 1, middleY], [b.x1 + 1, middleY]].filter(([x, y]) => !solidTile(x, y)).map(([x, y]) => armyTileCentre(x, y));
};
var blindYardStarts = () => base.layout.buildings.flatMap(besideBuilding).flatMap(spot =>
  yardStartsThatFail(spot, (p, target) => lineClear(p.x, p.y, target.x, target.y)));
var sidesOfBase = () => [[base.cx, (base.y0 - 12) * T], [base.cx, (base.y1 + 12) * T], [(base.x0 - 12) * T, base.cy], [(base.x1 + 12) * T, base.cy]].map(([x, y]) => ({ x, y }));
var isOnBridge = p => !playerInBase(base, p) && isArmyGateApproach(base, Math.floor(p.x / T), Math.floor(p.y / T));
var trappedYardStarts = () => sidesOfBase().flatMap(spot => yardStartsThatFail(spot, isOnBridge));
`;

function openCity(code) {
  const context = vm.createContext(stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(runtime.BUNDLE, context, { timeout: 5000 });
  vm.runInContext(HELPERS, context);
  return source => vm.runInContext(source, context);
}
const addPlayers = (run, count) => run(`var visitors = Array.from({ length: ${count} }, (_, i) => __sim._player(__sim.addPlayer('Tester' + i, 0)));
  var hold = (spots, ticks) => { for (let i = 0; i < ticks; i++) {
    visitors.forEach((v, k) => Object.assign(v, { ...spots[k], health: 100, spawnProtT: 1000, armyHostileT: 1000 }));
    __sim.tick();
  } };
  var outward = armyGateOutward(base);
  var besideGate = { x: base.gate.x + outward.x * 96, y: base.gate.y + outward.y * 96 };
  var yardCorner = armyTileCentre(base.x0 + 37, base.y0 + 23);
  var shots = [];
  var originalSoldierShoot = soldierShoot;
  soldierShoot = (p, target) => { shots.push({ byGuard: !!p.guard, target }); originalSoldierShoot(p, target); };`);

for (const code of FULL_CITIES) {
  const run = openCity(code);
  ok(run('stuckOnTheWayToDuty().length') === 0, `${code}: from each of the ${run('tilesOf(base).length')} walkable tiles a guard reaches all ${run('dutyPoints().length')} duty points`);
  ok(run('walksToDuty({ x: armyBridgePoint(base).x + armyGateOutward(base).x * 60, y: armyBridgePoint(base).y + armyGateOutward(base).y * 60 }, dutyPoints()[2])'), `${code}: a guard outside comes back through the gate`);
  ok(run('blindYardStarts().length') === 0, `${code}: from each muster yard tile a yard soldier gets a clear line on a target behind each building`);
  ok(run('trappedYardStarts().length') === 0, `${code}: with a target outside on each side, a yard soldier gets out through the gate`);
  ok(run('armyPathFields.size <= tilesOf(base).length + 10') && run('[...armyPathFields.values()].every(field => field.filter(steps => steps >= 0).length <= 1050)'), `${code}: ${run('armyPathFields.size')} cached fields, never more than the walkable tiles`);
  ok(run(`(() => { const guard = guards()[0], inBuilding = armyTileCentre(base.layout.depot.x0 + 1, base.layout.depot.y0 + 1); return nextGuardStep(guard, base, inBuilding) === inBuilding; })()`), `${code}: an unreachable target is approached in a straight line`);
}

for (const code of FULL_CITIES) {
  const run = openCity(code);
  addPlayers(run, 2);
  run('hold([besideGate, besideGate], 900)');
  ok(run('guards().length === 12 && guards().filter(p => p.duty.post).every(p => dist(p.x, p.y, p.duty.post.x, p.duty.post.y) <= 4) && guards().every(p => playerInBase(base, p))'), `${code}: with a hostile player only outside, no guard leaves its duty`);
  ok(run('shots.some(shot => shot.byGuard)'), `${code}: a guard with range and a clear line shoots outside`);
  ok(run('new Set(guards().filter(p => p.duty.route).map(p => p.routeIndex)).size > 0 && guards().some(p => p.duty.route && p.routeIndex > 0)'), `${code}: the patrols keep walking`);
  run('shots.length = 0; hold([besideGate, yardCorner], 1);');
  ok(run('guards().every(p => guardTarget(p, base).chase === visitors[1])'), `${code}: a nearer hostile player outside does not hide the intruder`);
  run('hold([besideGate, yardCorner], 1500)');
  ok(run('guards().length === 12 && guards().every(p => dist(p.x, p.y, visitors[1].x, visitors[1].y) <= 104 && lineClear(p.x, p.y, visitors[1].x, visitors[1].y))'), `${code}: all 12 guards reach the intruder`);
  ok(run('shots.filter(shot => shot.byGuard).length > 0 && shots.filter(shot => shot.byGuard).every(shot => shot.target === visitors[1])'), `${code}: the guards shoot only at the intruder`);
  run('var stolen = cars.find(c => c.isTank); visitors[1].car = stolen; stolen.driver = visitors[1].id; Object.assign(stolen, yardCorner);');
  ok(run('guards().every(p => guardTarget(p, base).chase === visitors[1])'), `${code}: an intruder in a tank is still inside`);
}

const alarmNumbers = (run, survival) => run(`(() => {
  ${survival ? 'startSurvivalRun();' : ''}
  clearArmyHostility(visitors[0]); standDownArmy();
  for (let i = cars.length - 1; i >= 0; i--) if (cars[i].role === 'armycar' || cars[i].livery === 'army' && !cars[i].serviceType) cars.splice(i, 1);
  triggerArmyAlert(base, visitors[0]);
  return [peds.filter(p => p.role === 'soldier' && !p.guard).length, cars.filter(c => c.role === 'armycar').length].join('/');
})()`);

for (const code of FULL_CITIES) {
  const run = openCity(code);
  addPlayers(run, 1);
  ok(alarmNumbers(run, false) === '6/2', `${code}: 6 yard soldiers and 2 jeeps on alarm`);
  ok(run('yardSoldiers().length') === 6 && run('chasingSoldiers()') === 0, `${code}: guards and yard soldiers are left out of the chasing cap`);
  run('var farSpot = randomPublicRoadNear(base.cx, base.cy, 1500, 3000); hold([farSpot], 400);');
  ok(run('guards().length === 12 && freeChasers().length') === 3, `${code}: with the full garrison, 3 chasing soldiers come for one hostile player (${run('freeChasers().length')})`);
  run('standDownArmy()');
  ok(run('guards().length === 12 && peds.filter(p => p.role === "soldier").length') === 12, `${code}: only the 12 guards remain after standDownArmy`);
  run('triggerArmyAlert(base, visitors[0]); visitors.forEach(v => { v.armyHostileT = 5; }); for (let i = 0; i < 30; i++) __sim.tick();');
  ok(run('armyAlertT === 0 && guards().length === 12 && yardSoldiers().length === 0'), `${code}: only the guards remain after the alarm`);
  ok(alarmNumbers(run, true) === '3/1' && run('chasingSoldiers()') === 3, `${code}: 3 yard soldiers, counted in the cap, and 1 jeep in a survival run`);
}

const runCompact = openCity(COMPACT_CITY);
addPlayers(runCompact, 1);
ok(runCompact('guards().length === 2 && chasingSoldiers()') === 2, 'compact: the guards count in the chasing cap');
ok(alarmNumbers(runCompact, false) === '3/1' && runCompact('guards().length') === 0, 'compact: the stand down removes the guards, 3 soldiers and 1 jeep on alarm');
ok(runCompact('chasingSoldiers()') === 3 && runCompact('guardTarget(peds.find(p => p.yard), base).chase === visitors[0]'), 'compact: yard soldiers count and chase the nearest hostile player');
ok(runCompact('armyPathFields.size') === 0, 'compact: no path field is built');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail || !pass ? 1 : 0);
