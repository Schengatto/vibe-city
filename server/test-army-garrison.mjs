import runtime from './sim-runtime.js';

const { createRoomSim } = runtime;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const TILE = 32, RESTOCK_TICKS = 241, HIDDEN_DISTANCE = 1200;
const FULL_CITIES = ['PABC12', 'MABC12', 'GABC12', 'ISLAND'], COMPACT_CITIES = ['PSHIFT', 'PHRBR2'];
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const within = (rect, spot) => spot.x > rect.x0 * TILE && spot.x < (rect.x1 + 1) * TILE && spot.y > rect.y0 * TILE && spot.y < (rect.y1 + 1) * TILE;

function openCity(code, playerCount = 1) {
  const sim = createRoomSim(code), base = sim._landmarks().find(landmark => landmark.type === 'army');
  const players = Array.from({ length: playerCount }, (_, i) => sim._player(sim.addPlayer('Tester' + i, 0)));
  const { worldW, worldH } = sim.worldInfo();
  const corners = [[100, 100], [worldW - 100, 100], [100, worldH - 100], [worldW - 100, worldH - 100]].map(([x, y]) => ({ x, y }));
  const farCorner = corners.reduce((best, corner) => gap(corner, { x: base.cx, y: base.cy }) > gap(best, { x: base.cx, y: base.cy }) ? corner : best);
  return { code, sim, base, players, farCorner, worldW };
}
const vehicles = ({ sim, base }, type) => sim._cars().filter(car => car.role === 'parked' && car.serviceType === type && within(base, car));
const guards = ({ sim }) => sim._peds().filter(ped => ped.guard && !ped.dead);
const garrison = city => [vehicles(city, 'army').length, vehicles(city, 'armyjeep').length, guards(city).length].join('/');
const freeSlots = (city, slots) => slots.filter(slot => !city.sim._cars().some(car => gap(car, slot) < 4)).length;

function hold(city, spots, ticks) {
  for (let i = 0; i < ticks; i++) {
    city.players.forEach((player, k) => Object.assign(player, { x: spots[k].x, y: spots[k].y, health: 100 }));
    city.sim.tick();
  }
}
const besideFence = ({ base }) => ({ x: base.cx, y: base.cy - 600 });
function outsideGate({ base }, distance) {
  const gateX = Math.floor(base.gate.x / TILE), gateY = Math.floor(base.gate.y / TILE);
  const outward = { x: (gateX === base.x1) - (gateX === base.x0), y: (gateY === base.y1) - (gateY === base.y0) };
  return { x: base.gate.x + outward.x * distance, y: base.gate.y + outward.y * distance };
}
const calmDown = city => city.players.forEach(player => { player.armyHostileT = 0; });
function remove(list, things) { for (const thing of things) list.splice(list.indexOf(thing), 1); }

function checkWorldStart(city) {
  const { code, base } = city, { layout } = base;
  ok(garrison(city) === '3/4/12', `${code}: 3 tanks, 4 jeeps and 12 guards at world start (${garrison(city)})`);
  ok(freeSlots(city, layout.tankSlots) === 0 && freeSlots(city, layout.jeepSlots) === 0, `${code}: every slot holds its vehicle`);
  const posts = base.guardDuties.filter(duty => duty.post).map(duty => duty.post), routes = base.guardDuties.filter(duty => duty.route).map(duty => duty.route);
  ok(posts.length === 8 && routes.length === 4, `${code}: 8 posts and 4 patrols`);
  const halfTileInside = { x0: base.x0 + 1.49, y0: base.y0 + 1.49, x1: base.x1 - 1.49, y1: base.y1 - 1.49 };
  ok([...posts, ...routes.flat()].every(spot => within(halfTileInside, spot)), `${code}: duties stay half a tile inside the fence`);
  const free = spot => city.sim._tileAt(Math.floor(spot.x / TILE), Math.floor(spot.y / TILE)) !== city.sim._tileKinds().BUILDING;
  const legs = routes.flatMap(route => route.map((from, i) => ({ from, to: route[(i + 1) % route.length] })));
  const along = ({ from, to }) => Array.from({ length: 60 }, (_, i) => ({ x: from.x + (to.x - from.x) * i / 60, y: from.y + (to.y - from.y) * i / 60 }));
  ok(legs.flatMap(along).every(free), `${code}: patrol routes cross no building`);
  ok([[0, 1], [2, 3]].every(([a, b]) => gap(routes[a][0], routes[b][0]) > 15 * TILE), `${code}: the second patrol starts on the opposite side`);
}

function checkTheft(city) {
  const { code, base, farCorner, sim } = city, stolen = vehicles(city, 'army')[1];
  Object.assign(stolen, outsideGate(city, 4 * TILE));
  hold(city, [besideFence(city)], RESTOCK_TICKS);
  ok(garrison(city) === '2/4/12', `${code}: 2 tanks are left after a theft while the thief is near (${garrison(city)})`);
  hold(city, [outsideGate(city, 1250)], RESTOCK_TICKS);
  ok(sim._cars().includes(stolen) && garrison(city) === '3/4/12', `${code}: the stolen tank beside the bridge does not block the restock (${garrison(city)})`);
  Object.assign(stolen, { x: base.cx, y: base.cy });
  hold(city, [besideFence(city)], RESTOCK_TICKS);
  ok(garrison(city) === '4/4/12', `${code}: a tank driven back in stays while the player is near`);
  hold(city, [farCorner], RESTOCK_TICKS);
  ok(garrison(city) === '3/4/12' && freeSlots(city, base.layout.tankSlots) === 0, `${code}: out of sight the surplus tank goes and the slots stay full (${garrison(city)})`);
}

function checkAlarm(city) {
  const { code, base, farCorner, sim, players } = city;
  remove(sim._cars(), [...vehicles(city, 'army'), ...vehicles(city, 'armyjeep')]);
  remove(sim._peds(), guards(city));
  players[0].armyHostileT = 1000;
  hold(city, [farCorner], RESTOCK_TICKS);
  ok(garrison(city) === '0/0/0', `${code}: nothing comes back during an alarm (${garrison(city)})`);
  calmDown(city);
  hold(city, [besideFence(city)], RESTOCK_TICKS);
  ok(garrison(city) === '0/0/0', `${code}: nothing comes back in sight of the player (${garrison(city)})`);
  hold(city, [farCorner], RESTOCK_TICKS);
  ok(garrison(city) === '3/4/12', `${code}: the emptied base is refilled (${garrison(city)})`);
}

function checkDeaths(city) {
  const { code, base, farCorner, sim, players: [player] } = city;
  let deaths = 0;
  for (let round = 0; round < 10; round++) {
    Object.assign(player, { x: base.cx, y: base.cy, health: 1, armor: 0, downT: 0, spawnProtT: 0 });
    for (let i = 0; i < 900 && !(player.downT > 0); i++) { Object.assign(player, { x: base.cx, y: base.cy, health: Math.min(player.health, 1) }); sim.tick(); }
    if (player.downT > 0) deaths++;
    for (let i = 0; i < 900 && player.downT > 0; i++) sim.tick();
  }
  calmDown(city);
  hold(city, [farCorner], 600);
  const reinforcements = sim._cars().filter(car => car.livery === 'army' && car.serviceType !== 'armyjeep');
  ok(deaths === 10, `${code}: the player dies 10 times inside the base (${deaths})`);
  ok(reinforcements.length === 0 && garrison(city) === '3/4/12', `${code}: after 10 deaths no reinforcement jeep is left (${reinforcements.length}) and the garrison is ${garrison(city)}`);
}

function checkArrival(city) {
  const { code, base, farCorner, sim, players: [player] } = city;
  remove(sim._cars(), vehicles(city, 'army'));
  remove(sim._peds(), guards(city));
  hold(city, [farCorner], RESTOCK_TICKS);
  const away = Math.atan2(farCorner.y - base.gate.y, farCorner.x - base.gate.x);
  let known = new Set([...guards(city), ...vehicles(city, 'army')]), appearedInSight = 0;
  for (let distance = 2500; distance > 3 * TILE; distance -= 8) {
    Object.assign(player, { x: base.gate.x + Math.cos(away) * distance, y: base.gate.y + Math.sin(away) * distance, health: 100 });
    sim.tick();
    const present = [...guards(city), ...vehicles(city, 'army')];
    appearedInSight += present.filter(entity => !known.has(entity) && gap(entity, player) < HIDDEN_DISTANCE - 20).length;
    known = new Set(present);
  }
  ok(garrison(city) === '3/4/12' && appearedInSight === 0, `${code}: a player arriving from 2500 px finds the garrison (${garrison(city)}, ${appearedInSight} appeared in sight)`);
}

function openWideCity() {
  for (let k = 10; k < 60; k++) {
    const city = openCity('PSPR' + k, 3);
    if (city.base.cx > 1400 && city.base.cx < city.worldW - 1400) return city;
  }
  return null;
}
function checkEveryPlayerCounts() {
  const city = openWideCity(), { base, sim, farCorner } = city;
  const slots = base.layout.tankSlots, others = [farCorner, { x: farCorner.x, y: farCorner.y > base.cy ? farCorner.y - 300 : farCorner.y + 300 }];
  for (const side of [-1, 1]) {
    remove(sim._cars(), vehicles(city, 'army'));
    const watcher = { x: base.cx + side * 1300, y: base.cy }, spots = [others[0], watcher, others[1]];
    hold(city, spots, RESTOCK_TICKS);
    const hiddenSlots = slots.filter(slot => spots.every(spot => gap(spot, slot) > HIDDEN_DISTANCE));
    const back = vehicles(city, 'army');
    ok(back.length === hiddenSlots.length && hiddenSlots.every(slot => back.some(car => gap(car, slot) < 4)),
      `${city.code}: with a player 1300 px to the ${side < 0 ? 'west' : 'east'}, ${back.length} tanks are back on ${hiddenSlots.length} hidden slots`);
  }
}

for (const code of FULL_CITIES) {
  const city = openCity(code);
  checkWorldStart(city);
  checkTheft(city);
  checkAlarm(city);
  checkArrival(city);
  checkDeaths(city);
}
checkEveryPlayerCounts();
for (const code of COMPACT_CITIES) ok(garrison(openCity(code)) === '1/2/2', `${code}: the compact base keeps 1 tank, 2 jeeps and 2 guards`);

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
