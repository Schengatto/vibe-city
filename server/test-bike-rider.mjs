import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readRenderSource, extractTopLevel } from './render-test-kit.mjs';
const { BUNDLE } = runtime;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function loadRiderSim() {
  const context = vm.createContext(stubs.makeSimStubs('BIKE01', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(BUNDLE, context, { timeout: 5000 });
  const run = expr => vm.runInContext(expr, context);
  const id = run(`__sim.addPlayer('Rider', 0)`);
  run(`var rider = players.find(p => p.id === ${JSON.stringify(id)});
       rider.spawnProtT = 0; rider.armor = 0; rider.hurtCd = 0; rider.health = 100;
       var bike = makeMoto(makeParked(rider.x, rider.y, 0));
       bike.driver = 'player'; bike.role = 'player'; bike.owner = rider.id; rider.car = bike; cars.push(bike);`);
  return { context, run, id };
}

console.log('1) remote riders are drawn on their bike');
{
  const source = readRenderSource();
  const context = vm.createContext({});
  vm.runInContext([extractTopLevel(source, 'BIKE_RIDER_ROLES'), extractTopLevel(source, 'bikeHasRider'), 'globalThis.hasRider = bikeHasRider;'].join('\n'), context);
  ok(context.hasRider({ driver: 'net', role: 'player' }), 'another player riding (driver net, role player) has a rider');
  ok(context.hasRider({ driver: 'player', role: 'player' }), 'the local rider is drawn');
  ok(context.hasRider({ driver: 'net', role: 'traffic' }), 'traffic bikes keep their rider');
  ok(!context.hasRider({ driver: 'net', role: 'parked' }), 'a parked bike seen by a client stays empty');
  ok(!context.hasRider({ driver: null, role: 'parked' }), 'a parked bike stays empty');
}

console.log('2) a high-speed crash throws the rider off');
{
  const { run } = loadRiderSim();
  run('crashBikeRider(bike, BIKE_FALL_SPEED - 1)');
  ok(run('rider.car === bike && rider.health === 100'), 'a slow knock keeps the rider on the bike');
  run('crashBikeRider(bike, BIKE_FALL_SPEED + 1)');
  ok(run('rider.car === null'), 'the rider falls off');
  ok(run('rider.health === 100 - BIKE_FALL_DAMAGE && BIKE_FALL_DAMAGE === 10'), 'the fall costs 10 health');
  ok(run(`bike.driver === null && bike.role === 'parked' && bike.speed === 0`), 'the bike is left parked');
  ok(run('Math.hypot(rider.x - bike.x, rider.y - bike.y) > 20'), 'the rider lands beside the bike');
  ok(run(`(rider.events || []).some(e => e.k === 'veh.bikeFall')`), 'the rider is told about the fall');
}

console.log('3) a high-speed hit on a vehicle throws the rider off');
{
  const { run } = loadRiderSim();
  run(`bike.angle = 0; bike.speed = 7; bike.kvx = 0; bike.kvy = 0;
       var wall = makeParked(bike.x + 36, bike.y, 0); wall.kvx = 0; wall.kvy = 0; wall.speed = 0;
       cars.length = 0; cars.push(bike, wall); resolveCarCollisions();`);
  ok(run('rider.car === null && rider.health === 90'), 'the rider falls off after hitting a parked car');
  const car = loadRiderSim();
  car.run(`bike.isBike = false; crashBikeRider(bike, 9);`);
  ok(car.run('rider.car === bike'), 'a car driver never falls out');
}

console.log('4) riders fire the pistol and the SMG only');
{
  const { run } = loadRiderSim();
  const shotsWith = weaponIdx => run(`(() => {
    loadP(rider);
    player.owned[${weaponIdx}] = true; grantWeaponAmmo(player, ${weaponIdx}); player.weaponIdx = ${weaponIdx}; player.shootCd = 0;
    const before = bullets.length + rockets.length;
    mClicked = true; mDownL = true;
    updateBikeGun();
    saveP(rider);
    return bullets.length + rockets.length - before;
  })()`);
  ok(shotsWith(1) === 1, 'the pistol fires from the bike');
  ok(shotsWith(2) === 1, 'the SMG fires from the bike');
  ok(shotsWith(3) === 0, 'the shotgun stays locked on the bike');
  ok(shotsWith(6) === 0, 'the rocket launcher stays locked on the bike');
}

console.log('5) the authoritative client asks the server to throw it off');
{
  const { run, id } = loadRiderSim();
  run(`globalThis.net = { authoritative: true, mode: 'mp' }; crashBikeRider(bike, 9);`);
  ok(run('rider.car === bike && net.bikeFallReq === true'), 'the client keeps the bike and raises the fall request');
  run('delete globalThis.net;');
  run(`__sim.applyInput(${JSON.stringify(id)}, { b: 16 }); __sim.tick();`);
  ok(run('rider.car === null && rider.health === 90'), 'input bit 16 throws the rider off on the server');
}

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
