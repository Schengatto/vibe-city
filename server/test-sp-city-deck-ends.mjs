import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = stubs.makeSimStubs('ISLAND', 900, { setTimeout, clearTimeout, setInterval, clearInterval });
vm.createContext(context);
vm.runInContext(BUNDLE, context, { timeout: 30000 });
const read = expression => vm.runInContext(expression, context);

const SCENARIO_HELPERS = `
var deckEndTest = {
  REACH_TILES: 10, ZONE_TILES: 12, MAX_TICKS: 1200, STALL_WINDOW: 90, STALL_PROGRESS: 12,
  rowYOf(deck) {
    for (const edgeIndex of spCityBridgeEdgeSet) {
      const y = nodes[edges[edgeIndex].a].y;
      if (y >= deck.y0 * T && y < (deck.y1 + 1) * T) return y;
    }
    return null;
  },
  ends() {
    const list = [];
    for (const deck of spCityBridgeDecks) {
      const rowY = this.rowYOf(deck);
      list.push({ x: deck.x0 * T, rowY, landSide: -1 }, { x: (deck.x1 + 1) * T, rowY, landSide: 1 });
    }
    return list;
  },
  openTiles(x, laneY, direction) {
    const ty = Math.floor(laneY / T);
    let tx = Math.floor((x + direction * T / 2) / T), run = 0;
    while (run < this.REACH_TILES && !solidTile(tx, ty) && tileAt(tx, ty) === ROAD) { run++; tx += direction; }
    return run;
  },
  rowEdgeAt(x, rowY) {
    return edges.findIndex(edge => {
      const a = nodes[edge.a], b = nodes[edge.b];
      return Math.abs(a.y - rowY) < 2 && Math.abs(b.y - rowY) < 2 && x > Math.min(a.x, b.x) && x < Math.max(a.x, b.x);
    });
  },
  spawnOncoming(end, side, tiles) {
    const edgeIndex = this.rowEdgeAt(end.x + side * T / 2, end.rowY);
    if (edgeIndex < 0) return null;
    const edge = edges[edgeIndex], a = nodes[edge.a], b = nodes[edge.b];
    const farX = (b.x - a.x) * side > 0 ? b.x : a.x;
    const x = end.x + side * Math.min(tiles * T, Math.abs(farX - end.x) - T / 2);
    const forward = b.x > a.x ? -side : side;
    const car = makeTrafficCar(edgeIndex, forward, clamp((x - a.x) / (b.x - a.x), 0.02, 0.98));
    cars.push(car);
    return car;
  },
  onRow(car, rowY) {
    return !!car && cars.includes(car) && car.role === 'traffic' && Math.abs(car.y - rowY) < LANE * 2;
  },
  carAhead(car) {
    const ax = Math.cos(car.angle), ay = Math.sin(car.angle);
    return cars.some(other => {
      if (other === car) return false;
      const dx = other.x - car.x, dy = other.y - car.y, along = dx * ax + dy * ay;
      return along > 0 && along < 62 + Math.max(0, car.speed) * 6 && Math.abs(dy * ax - dx * ay) < 24;
    });
  },
  steer(pilot, car, laneY, direction) {
    const want = Math.atan2(laneY - car.y, direction * 90);
    const diff = angDiff(car.angle, want);
    pilot.input.ax = diff > 0.04 ? 1 : diff < -0.04 ? -1 : 0;
    const waiting = this.carAhead(car);
    pilot.input.ay = waiting ? (car.speed > 0.4 ? 1 : 0) : (car.speed < 6 ? -1 : 0);
    return waiting;
  },
  placePilot(pilot, x, laneY, direction) {
    if (pilot.car) cars.splice(cars.indexOf(pilot.car), 1);
    const car = makeCar(x, laneY, 'player', { x: direction, y: 0 });
    car.driver = 'player'; car.owner = pilot.id;
    cars.push(car);
    pilot.car = car; pilot.x = car.x; pilot.y = car.y; pilot.hasReport = false;
    pilot.input = { ax: 0, ay: 0, aim: 0, fireHeld: false, fireEdge: false };
    return car;
  },
  run(pilot, end, direction) {
    const laneY = end.rowY + direction * LANE;
    const before = this.openTiles(end.x, laneY, -direction), after = this.openTiles(end.x, laneY, direction);
    const result = { end: Math.round(end.x / T), rowY: Math.round(end.rowY / T), direction, before, after, reached: false, ticks: 0, stalls: 0, wallHits: 0, pushes: 0, oncomingCrossed: false, oncomingSpawned: false };
    const car = this.placePilot(pilot, end.x - direction * (before - 0.5) * T, laneY, direction);
    const oncoming = this.spawnOncoming(end, direction, after - 1.5);
    result.oncomingSpawned = !!oncoming;
    const targetX = end.x + direction * (after - 1) * T, zone = this.ZONE_TILES * T;
    let anchorX = car.x, idleTicks = 0;
    for (let tick = 1; tick <= this.MAX_TICKS && !(result.reached && (result.oncomingCrossed || !this.onRow(oncoming, end.rowY))); tick++) {
      const waiting = this.steer(pilot, car, laneY, direction);
      __sim.tick();
      result.ticks = tick;
      result.reached = result.reached || (car.x - targetX) * direction >= 0;
      if (Math.abs(car.x - end.x) < 6 * T && (car.hitX || car.hitY)) result.wallHits++;
      if (oncoming && (oncoming.x - end.x) * direction < -T) result.oncomingCrossed = true;
      for (const other of cars) if (other.role === 'traffic' && other.pushT === 90 && Math.hypot(other.x - end.x, other.y - end.rowY) < zone) result.pushes++;
      if (waiting || Math.abs(car.x - anchorX) >= this.STALL_PROGRESS) { anchorX = car.x; idleTicks = 0; continue; }
      if (++idleTicks >= this.STALL_WINDOW) { result.stalls++; idleTicks = 0; }
    }
    if (oncoming && cars.includes(oncoming)) cars.splice(cars.indexOf(oncoming), 1);
    return result;
  },
};
`;

read(SCENARIO_HELPERS);
const ends = JSON.parse(read('JSON.stringify(deckEndTest.ends())'));
console.log('--- deck ends found');
ok(ends.length === 14, `ISLAND has 14 deck ends (${ends.length})`);
ok(ends.every(end => end.rowY !== null), 'every deck end lies on a bridge road row');

const pilotId = read(`__sim.addPlayer('Pilot', 0, 'pilot')`);
const results = [];
for (let index = 0; index < ends.length; index++) for (const direction of [1, -1]) {
  results.push(JSON.parse(read(`JSON.stringify(deckEndTest.run(__sim._player('${pilotId}'), deckEndTest.ends()[${index}], ${direction}))`)));
}

console.log('--- a player-like car crosses every deck end both ways');
for (const result of results) {
  const label = `deck end x${result.end} row ${result.rowY} heading ${result.direction > 0 ? 'east' : 'west'} (${result.before} tiles before, ${result.after} after)`;
  ok(result.before >= 3 && result.after >= 3, `${label}: open road on both sides of the end`);
  ok(result.reached, `${label}: reached ${result.after - 1} tiles past the end in ${result.ticks} ticks`);
  ok(result.stalls === 0, `${label}: never stalled while the lane ahead was clear (${result.stalls})`);
  ok(result.wallHits === 0, `${label}: never touched a solid tile near the end (${result.wallHits})`);
}

console.log('--- AI traffic crosses every deck end without the stall breaker');
const pushes = results.reduce((sum, result) => sum + result.pushes, 0);
ok(pushes === 0, `no AI car near a deck end needed the stall push (${pushes})`);
const spawned = results.filter(result => result.oncomingSpawned);
const crossed = spawned.filter(result => result.oncomingCrossed);
ok(spawned.length === results.length, `an oncoming AI car is placed on the row past every end (${spawned.length}/${results.length})`);
ok(crossed.length === spawned.length, `every oncoming AI car crossed its deck end (${crossed.length}/${spawned.length})`);
for (const result of spawned.filter(result => !result.oncomingCrossed)) console.log('   not crossed', JSON.stringify(result));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
