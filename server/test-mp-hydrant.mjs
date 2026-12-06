import vm from 'node:vm';
import { readNetSource, extractTopLevel } from './render-test-kit.mjs';
import runtime from './sim-runtime.js';

const { createRoomSim } = runtime;
const FIRE_HELD_BUTTON = 1;
const ENTER_EXIT_BUTTON = 4;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function firefighterInTruck(code) {
  const sim = createRoomSim(code);
  const firefighterId = sim.addPlayer('Firefighter', 0);
  const watcherId = sim.addPlayer('Watcher', 1);
  const firefighter = sim._player(firefighterId);
  sim.tick();
  const truck = sim._cars().find(c => c.livery === 'fire');
  firefighter.x = truck.x; firefighter.y = truck.y;
  sim.applyInput(firefighterId, { b: ENTER_EXIT_BUTTON });
  sim.tick();
  return { sim, firefighterId, watcherId, firefighter, truck };
}

function sprayOf(sim, firefighterId, watcherId) {
  return sim.snapshotFor(watcherId).players.find(view => view.id === firefighterId).spr;
}

function testSnapshotCarriesSprayAngle() {
  const { sim, firefighterId, watcherId, firefighter, truck } = firefighterInTruck('HYDR01');
  ok(firefighter.car === truck, 'the firefighter drives the fire engine');
  ok(sprayOf(sim, firefighterId, watcherId) === undefined, 'no spray angle while the fire button is up');
  sim.applyInput(firefighterId, { b: FIRE_HELD_BUTTON, aim: 1.25 });
  sim.tick();
  ok(sprayOf(sim, firefighterId, watcherId) === 1.25, 'the spray angle follows the aim while the fire button is held');
  sim.applyInput(firefighterId, { b: 0 });
  sim.tick();
  ok(sprayOf(sim, firefighterId, watcherId) === undefined, 'the spray angle disappears on release');
}

function testOrdinaryCarSendsNoSpray() {
  const sim = createRoomSim('HYDR02');
  const driverId = sim.addPlayer('Driver', 0);
  const watcherId = sim.addPlayer('Watcher', 1);
  const driver = sim._player(driverId);
  sim.tick();
  const car = sim._cars().find(c => (c.role === 'traffic' || c.role === 'parked') && !c.livery);
  driver.x = car.x; driver.y = car.y;
  sim.applyInput(driverId, { b: ENTER_EXIT_BUTTON });
  sim.tick();
  sim.applyInput(driverId, { b: FIRE_HELD_BUTTON, aim: 0.5 });
  sim.tick();
  ok(!!driver.car && sprayOf(sim, driverId, watcherId) === undefined, 'an ordinary car sends no spray angle');
}

function makeClient() {
  const netSource = readNetSource();
  const names = ['netSprayJet', 'netOwnSprayAngle', 'netSprayFromTrucks', 'netDropQuenched', 'netSteamPuff', 'netDropPushesMe', 'netStepWater', 'netUpdateWater'];
  const sounds = [];
  const context = vm.createContext({
    Math, T: 32, frame: 0, downT: 0, mDownL: false,
    water: [], parts: [], fires: [], cars: [],
    player: { x: 100, y: 100, r: 7, car: null },
    net: { players: new Map() },
    sfx: { spray: () => sounds.push('spray') },
    fxRnd: (low, high) => (low + high) / 2, fxRndi: (low, high) => Math.round((low + high) / 2),
    dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
    solidTile: () => false,
    moveBox: (body, dx, dy) => { body.x += dx; body.y += dy; },
    mouseWX: () => 300, mouseWY: () => 100,
  });
  vm.runInContext(['const NET_WATER_SPREAD = 0.09, NET_WATER_NOZZLE = 26, NET_BURNING_CAR_REACH = 26;',
    'const NET_WATER_PLAYER_REACH = 11, NET_WATER_PUSH = 0.4;',
    ...names.map(name => extractTopLevel(netSource, name))].join('\n'), context);
  return { context, sounds };
}

function testClientSpraysOwnTruck() {
  const { context, sounds } = makeClient();
  context.player.car = { x: 100, y: 100, livery: 'fire' };
  context.netUpdateWater();
  ok(context.water.length === 0, 'no water while the fire button is up');
  context.mDownL = true;
  context.netUpdateWater();
  ok(context.water.length === 3, 'holding fire in the fire engine sprays three droplets');
  ok(context.water.every(drop => drop.vx > 0 && Math.abs(drop.vy) < 1e-9), 'the jet points at the aim');
  ok(sounds.length === 1, 'the spray is heard');
  context.player.car.livery = null;
  context.water.length = 0;
  context.netUpdateWater();
  ok(context.water.length === 0, 'an ordinary car does not spray');
}

function testClientSpraysGhostTruck() {
  const { context, sounds } = makeClient();
  context.net.players.set('p2', { car: { x: 500, y: 500, livery: 'fire' }, sprayAngle: Math.PI / 2 });
  context.net.players.set('p3', { car: { x: 0, y: 0, livery: 'fire' } });
  context.netUpdateWater();
  ok(context.water.length === 3, 'only the spraying rival adds a jet');
  ok(context.water.every(drop => drop.vy > 0 && drop.y > 500), 'the rival jet starts from the rival truck along the sent angle');
  ok(sounds.length === 0, 'a rival spray plays no local sound');
}

function testClientDropsAreCosmetic() {
  const { context } = makeClient();
  const burning = { x: 130, y: 100, burning: true, burnWet: 0 };
  const fire = { x: 100, y: 300, r: 20, hp: 100 };
  context.cars.push(burning); context.fires.push(fire);
  context.water.push({ x: 120, y: 100, vx: 2, vy: 0, life: 10 }, { x: 100, y: 285, vx: 0, vy: 2, life: 10 },
                     { x: 0, y: 0, vx: 1, vy: 0, life: 1 }, { x: 900, y: 900, vx: 1, vy: 0, life: 10 });
  context.netStepWater();
  ok(context.water.length === 1 && context.water[0].x === 901, 'droplets end on burning cars, fires and expiry; the rest fly on');
  ok(context.parts.length === 2, 'quenched droplets puff steam');
  ok(burning.burning && burning.burnWet === 0 && fire.hp === 100, 'client droplets leave the world state untouched');
}

function rivalDropAt(x, y) { return { x, y, vx: 5, vy: 0, life: 10, rival: true }; }

function testRivalJetPushesPlayerOnFoot() {
  const { context } = makeClient();
  context.water.push(rivalDropAt(90, 100), rivalDropAt(400, 400));
  context.netStepWater();
  ok(context.player.x === 102 && context.player.y === 100, 'a rival droplet pushes the player on foot along its flight');
  ok(context.water.length === 1 && context.water[0].x === 405, 'the droplet that hit the player is consumed, the others fly on');
  context.net.players.set('p2', { car: { x: 60, y: 100, livery: 'fire' }, sprayAngle: 0 });
  context.netSprayFromTrucks();
  ok(context.water.slice(1).every(drop => drop.rival), 'droplets of a rival truck are marked as rival');
}

function testJetSparesDriversDownedAndOwnDrops() {
  const { context } = makeClient();
  context.player.car = { x: 100, y: 100, livery: 'fire' };
  context.water.push(rivalDropAt(95, 100));
  context.netStepWater();
  ok(context.player.x === 100 && context.water.length === 1, 'a player in a car is not pushed');
  context.player.car = null; context.downT = 30;
  context.netStepWater();
  ok(context.player.x === 100, 'a downed player is not pushed');
  context.downT = 0; context.water.length = 0;
  context.water.push({ x: 95, y: 100, vx: 5, vy: 0, life: 10, rival: false });
  context.netStepWater();
  ok(context.player.x === 100 && context.water.length === 1, 'own droplets never push the sprayer');
}

testSnapshotCarriesSprayAngle();
testOrdinaryCarSendsNoSpray();
testClientSpraysOwnTruck();
testClientSpraysGhostTruck();
testClientDropsAreCosmetic();
testRivalJetPushesPlayerOnFoot();
testJetSparesDriversDownedAndOwnDrops();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
