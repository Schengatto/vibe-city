import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource, extractTopLevel } from './render-test-kit.mjs';
const { BUNDLE } = runtime;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function loadGunSim() {
  const context = vm.createContext(stubs.makeSimStubs('GUN001', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(BUNDLE, context, { timeout: 5000 });
  const run = expr => vm.runInContext(expr, context);
  const id = run(`__sim.addPlayer('Gunner', 0)`);
  run(`var gunner = players.find(p => p.id === ${JSON.stringify(id)});
       gunner.spawnProtT = 0; gunner.armor = 0; gunner.hurtCd = 0; gunner.health = 100;
       var gunCar = makeParked(gunner.x, gunner.y, 0);
       gunCar.angle = 0.6; gunCar.driver = 'player'; gunCar.role = 'player'; gunCar.owner = gunner.id; gunner.car = gunCar; cars.push(gunCar);`);
  return { run, id };
}

console.log('1) cars carry equipment fields and the gun constants');
{
  const { run } = loadGunSim();
  ok(run('makeCar(0, 0, "traffic").oil === 0 && makeCar(0, 0, "traffic").gunAmmo === 0'), 'a fresh car has no oil and no gun rounds');
  ok(run('CAR_OIL_MAX === 3 && CAR_GUN_AMMO_MAX === 100'), 'caps are 3 oil charges and 100 rounds');
  ok(run('JSON.stringify(CAR_GUN) === JSON.stringify({ cd: 6, spd: 13, life: 44, spread: 0.05, dmgCar: 6, pvp: 6 })'), 'CAR_GUN stats match the spec');
}

console.log('2) only equipped four-wheel cars have the gun');
{
  const { run } = loadGunSim();
  ok(run('carHasGun({ gunAmmo: 5 })') === true, 'a car with rounds has the gun');
  ok(run('carHasGun({ gunAmmo: 0 })') === false, 'an empty car has no gun');
  ok(run('carHasGun({ gunAmmo: 5, isBike: true })') === false, 'bikes never get the car gun');
  ok(run('carHasGun({ gunAmmo: 5, isTank: true })') === false, 'tanks never get the car gun');
  ok(run('carHasGun({ gunAmmo: 5, isTrainSegment: true })') === false, 'trains never get the car gun');
  ok(run('carHasGun(null)') === false, 'no car, no gun');
}

console.log('3) held fire shoots forward from the nose and spends rounds');
{
  const { run } = loadGunSim();
  const fireOnce = () => run(`(() => {
    loadP(gunner); gunCar.gunAmmo = 100; player.shootCd = 0; bullets.length = 0;
    mDownL = true; updateCarGun();
    const shot = bullets[0];
    const report = { count: bullets.length, ammo: gunCar.gunAmmo, cd: player.shootCd, shot: shot && { x: shot.x, y: shot.y, vx: shot.vx, vy: shot.vy, life: shot.life, fromPlayer: shot.fromPlayer, owner: shot.owner === gunner, pvp: shot.pvp, dmg: shot.dmg } };
    saveP(gunner);
    return report;
  })()`);
  const first = fireOnce();
  ok(first.count === 1 && first.ammo === 99, 'one round leaves, one round is spent');
  ok(first.cd === 6, 'cooldown is 6 frames');
  const expectedX = run('gunCar.x + Math.cos(gunCar.angle) * 24'), expectedY = run('gunCar.y + Math.sin(gunCar.angle) * 24');
  ok(Math.abs(first.shot.x - expectedX) < 0.001 && Math.abs(first.shot.y - expectedY) < 0.001, 'the bullet starts at the car nose');
  const heading = Math.atan2(first.shot.vy, first.shot.vx);
  ok(Math.abs(heading - 0.6) <= 0.05 + 1e-9, 'the bullet flies along the car heading within the spread');
  ok(Math.abs(Math.hypot(first.shot.vx, first.shot.vy) - 13) < 1e-9, 'bullet speed is 13');
  ok(first.shot.life === 44 && first.shot.fromPlayer === true && first.shot.owner === true && first.shot.pvp === 6 && first.shot.dmg === 6, 'bullet shape: life, fromPlayer, owner, pvp, dmg');
}

console.log('4) no rounds, no fire; release stops the burst; cooldown paces it');
{
  const { run } = loadGunSim();
  const burst = frames => run(`(() => {
    loadP(gunner); gunCar.gunAmmo = 100; player.shootCd = 0; bullets.length = 0; mDownL = true;
    for (let i = 0; i < ${frames}; i++) updateCarGun();
    mDownL = false; for (let i = 0; i < 20; i++) updateCarGun();
    const spent = 100 - gunCar.gunAmmo;
    saveP(gunner);
    return spent;
  })()`);
  ok(burst(13) === 3, 'held fire for 13 frames shoots on frames 1, 7 and 13');
  ok(run(`(() => { loadP(gunner); gunCar.gunAmmo = 0; player.shootCd = 0; bullets.length = 0; mDownL = true; updateCarGun(); const n = bullets.length; saveP(gunner); return n; })()`) === 0, 'an empty gun does not fire');
  ok(run(`(() => { loadP(gunner); gunCar.gunAmmo = 100; player.shootCd = 0; bullets.length = 0; mDownL = true; violenceOn = false; updateCarGun(); violenceOn = true; const n = bullets.length; saveP(gunner); return n; })()`) === 0, 'peace mode blocks the gun');
}

console.log('5) the multiplayer input path fires the car gun on the server');
{
  const { run, id } = loadGunSim();
  run('gunCar.gunAmmo = 100; gunner.shootCd = 0;');
  run(`__sim.applyInput(${JSON.stringify(id)}, { b: 1 }); for (let i = 0; i < 13; i++) __sim.tick();`);
  ok(run('gunCar.gunAmmo') === 97, 'three bursts in 13 ticks with fire held');
  ok(run('gunner.car === gunCar && gunCar.health === 100'), 'the shooter never hurts their own car');
}

console.log('6) bullets of the car gun pass through the shooter car');
{
  const { run } = loadGunSim();
  const health = run(`(() => {
    loadP(gunner); gunCar.gunAmmo = 100; player.shootCd = 0; bullets.length = 0; mDownL = true; updateCarGun(); mDownL = false;
    for (let i = 0; i < 4; i++) updateBullets();
    saveP(gunner);
    return gunCar.health;
  })()`);
  ok(health === 100, 'own car keeps full health');
}

console.log('7) equipment stays with the car across drivers');
{
  const { run, id } = loadGunSim();
  const result = run(`(() => {
    gunCar.gunAmmo = 40; gunCar.oil = 2;
    simEnterExit(gunner);
    const out = { exited: gunner.car === null, ammo: gunCar.gunAmmo, oil: gunCar.oil };
    gunner.x = gunCar.x + 10; gunner.y = gunCar.y;
    simEnterExit(gunner);
    out.back = gunner.car === gunCar; out.ammoBack = gunCar.gunAmmo; out.oilBack = gunCar.oil;
    return out;
  })()`);
  ok(result.exited && result.ammo === 40 && result.oil === 2, 'leaving the car keeps the equipment on it');
  ok(result.back && result.ammoBack === 40 && result.oilBack === 2, 'getting back in finds the same equipment');
  const secondId = run(`__sim.addPlayer('Rival', 1)`);
  const rivalFires = run(`(() => {
    const rival = players.find(p => p.id === ${JSON.stringify(secondId)});
    rival.spawnProtT = 0; gunner.car = null; gunCar.driver = null;
    rival.x = gunCar.x; rival.y = gunCar.y; simEnterExit(rival);
    loadP(rival); player.shootCd = 0; bullets.length = 0; mDownL = true; updateCarGun();
    const shot = bullets.length; saveP(rival);
    return { drives: rival.car === gunCar, shot };
  })()`);
  ok(rivalFires.drives && rivalFires.shot === 1, 'another driver can use the gun left on the car');
}

console.log('8) the snapshot carries oil and rounds of the driven car');
{
  const { run, id } = loadGunSim();
  const payload = run(`gunCar.gunAmmo = 61; gunCar.oil = 1; __sim.snapshotFor(${JSON.stringify(id)}).me.car`);
  ok(payload.oil === 1 && payload.ga === 61, 'self snapshot exposes oil and gun rounds');
  const fresh = run(`gunCar.gunAmmo = 0; gunCar.oil = 0; __sim.snapshotFor(${JSON.stringify(id)}).me.car`);
  ok(fresh.oil === 0 && fresh.ga === 0, 'an unequipped car reports zeros');
}

console.log('9) HUD readout shows rounds and oil only while equipped');
{
  const hudSource = readSource('ui/ui-car-equipment.js');
  const context = vm.createContext({ t: (key, vars) => `${key}:${vars ? vars.n : ''}` });
  vm.runInContext(extractTopLevel(hudSource, 'carEquipmentText'), context);
  const text = (car, touch = true) => vm.runInContext(`carEquipmentText(${JSON.stringify(car)}, ${touch})`, context);
  ok(text(null) === '', 'on foot shows nothing');
  ok(text({ oil: 0, gunAmmo: 0 }) === '', 'an unequipped car shows nothing');
  ok(text({ oil: 0, gunAmmo: 87 }) === 'hud.carGun:87', 'rounds only');
  ok(text({ oil: 3, gunAmmo: 0 }) === 'hud.carOil:3', 'oil only');
  ok(text({ oil: 3, gunAmmo: 87 }) === 'hud.carGun:87  hud.carOil:3', 'both side by side');
  ok(text({ oil: 3, gunAmmo: 0 }, false) === 'hud.carOilKey:3', 'on keyboard the oil readout names its key');
  ok(readSource('ui/ui-car-equipment.js').includes('carEquipmentText(player.car, usingTouch)'), 'the HUD picks the readout by input device');
  const i18nSource = readSource('core/i18n.js');
  ok(i18nSource.includes("'hud.carOilKey': '🛢️ {n} · F / tasto destro'") && i18nSource.includes("'hud.carOilKey': '🛢️ {n} · F / right click'"), 'the keyboard oil readout shows F and right click in it and en');
}

console.log('10) the new file is wired into every sim file list');
{
  const worker = readSource('sim-worker.js');
  const html = readSource('../index.html');
  ok(runtime.SIM_FILES.includes('gameplay/gameplay-car-gun.js'), 'server sim lists it');
  ok(worker.includes("'gameplay/gameplay-car-gun.js'"), 'worker lists it');
  ok(html.includes('<script src="js/gameplay/gameplay-car-gun.js"></script>'), 'index.html loads it');
  ok(runtime.SIM_FILES.indexOf('gameplay/gameplay-car-gun.js') === runtime.SIM_FILES.indexOf('gameplay/gameplay-driving.js') + 1, 'it follows gameplay-driving.js');
}

console.log('11) the shooter sees their own car-gun tracers but not predicted own bullets');
{
  const { run, id } = loadGunSim();
  run('gunCar.gunAmmo = 100; gunner.shootCd = 0;');
  run(`__sim.applyInput(${JSON.stringify(id)}, { b: 1 }); __sim.tick();`);
  const snapshotBullets = run(`__sim.snapshotFor(${JSON.stringify(id)}).bul`);
  const ownGunBullets = snapshotBullets.filter(b => b.o === id);
  ok(ownGunBullets.length > 0 && ownGunBullets.every(b => b.cg === 1), 'the snapshot flags car-gun bullets of the shooter');
  const context = vm.createContext({});
  vm.runInContext(extractTopLevel(readSource('net/net-client.js'), 'netWorldBulletsFrom'), context);
  const mapped = incoming => vm.runInContext(`netWorldBulletsFrom(${JSON.stringify(incoming)}, ${JSON.stringify(id)})`, context);
  ok(mapped(snapshotBullets).length === snapshotBullets.length, 'the client keeps its own car-gun bullets');
  ok(mapped([{ x: 1, y: 2, a: 0, hostile: false, fl: 0, o: id }]).length === 0, 'the client still drops its own predicted foot bullets');
  ok(mapped([{ x: 1, y: 2, a: 0, hostile: false, fl: 0, o: 'other', cg: 1 }]).length === 1, 'rival car-gun bullets still show');
  ok(run('bullets.every(b => b.carGun === true)'), 'the server marks every car-gun bullet');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
