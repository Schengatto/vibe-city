import vm from 'node:vm';
import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource } from './render-test-kit.mjs';
const require = createRequire(import.meta.url);
const { loadPureScript } = require('./pure-scripts.js');
const { BUNDLE, createRoomSim } = runtime;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function loadOilSim() {
  const context = vm.createContext(stubs.makeSimStubs('OIL001', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(BUNDLE, context, { timeout: 5000 });
  const run = expr => vm.runInContext(expr, context);
  const id = run(`__sim.addPlayer('Driver', 0)`);
  run(`var driver = players.find(p => p.id === ${JSON.stringify(id)});
       var spawnX = driver.x, spawnY = driver.y;
       function spawnCar(role, dx, dy) { const c = makeCar(spawnX + dx, spawnY + dy, role); c.angle = 0; cars.push(c); return c; }`);
  return { run, id };
}

console.log('1) dropping oil spends charges and lays puddles behind the car');
{
  const { run } = loadOilSim();
  ok(run('JSON.stringify(OIL_SLICK) === JSON.stringify({ radius: 18, life: 1800, grace: 90, skidFrames: 45 })'), 'OIL_SLICK matches the spec');
  const result = run(`(() => {
    oilSlicks.length = 0;
    const car = spawnCar('parked', 0, 0); car.angle = 0.8; car.oil = 3;
    const dropped = [dropOil(car), dropOil(car), dropOil(car), dropOil(car)];
    const first = oilSlicks[0];
    return { dropped, oil: car.oil, count: oilSlicks.length, dx: first.x - car.x, dy: first.y - car.y,
             expectDx: -Math.cos(0.8) * 30, expectDy: -Math.sin(0.8) * 30, life: first.life, grace: first.graceT, owner: first.ownerCar === car,
             ids: new Set(oilSlicks.map(s => s.id)).size };
  })()`);
  ok(JSON.stringify(result.dropped) === '[true,true,true,false]', 'three drops succeed, the fourth fails');
  ok(result.oil === 0 && result.count === 3, 'oil is spent and three puddles exist');
  ok(Math.abs(result.dx - result.expectDx) < 1e-6 && Math.abs(result.dy - result.expectDy) < 1e-6, 'the puddle lies one car length behind the car');
  ok(result.life === 1800 && result.grace === 90 && result.owner && result.ids === 3, 'puddles have life, grace, owner and unique ids');
  ok(run('dropOil(null) === false && dropOil({ oil: 0 }) === false'), 'no car or no oil drops nothing');
}

console.log('2) the dropper is immune to its own fresh puddle');
{
  const { run } = loadOilSim();
  const result = run(`(() => {
    oilSlicks.length = 0;
    const car = spawnCar('police', 0, 0); car.oil = 1; dropOil(car);
    const slick = oilSlicks[0];
    car.x = slick.x; car.y = slick.y;
    for (let i = 0; i < 80; i++) updateOilSlicks();
    const duringGrace = car.skidT | 0;
    for (let i = 0; i < 20; i++) updateOilSlicks();
    return { duringGrace, afterGrace: car.skidT, lastOilId: car.lastOilId, slickId: slick.id };
  })()`);
  ok(result.duringGrace === 0, 'no skid while the grace runs');
  ok(result.afterGrace > 0 && result.lastOilId === result.slickId, 'the same car skids once the grace is over');
}

console.log('3) a chasing police car skids and stops steering');
{
  const { run } = loadOilSim();
  const result = run(`(() => {
    oilSlicks.length = 0; wanted = 3;
    let steerCalls = 0; const realSteer = steerToward; steerToward = (...args) => { steerCalls++; return realSteer(...args); };
    const other = spawnCar('parked', 0, 0); other.oil = 1; dropOil(other); other.x -= 500;
    const slick = oilSlicks[0]; slick.graceT = 0;
    const cop = spawnCar('police', 0, 0); cop.x = slick.x; cop.y = slick.y; cop.speed = 3; cop.maxSpeed = 3;
    updateOilSlicks();
    const skidT = cop.skidT, speedBefore = cop.speed;
    let skidFrames = 0;
    while (cop.skidT > 0 && skidFrames < 100) { updatePoliceCar(cop); skidFrames++; }
    const steerDuringSkid = steerCalls;
    updatePoliceCar(cop);
    const steerAfter = steerCalls;
    updateOilSlicks();
    const again = cop.skidT | 0;
    steerToward = realSteer;
    return { skidT, skidFrames, steerDuringSkid, steerAfter, again, speedAfter: cop.speed, speedBefore, yawSign: Math.sign(cop.skidDir) };
  })()`);
  ok(result.skidT === 45, 'skidT is set to 45 frames on the puddle');
  ok(result.steerDuringSkid === 0 && result.skidFrames === 45, 'no steering for the 45 skid frames');
  ok(result.steerAfter === 1, 'steering resumes when the skid is over');
  ok(result.speedAfter < result.speedBefore, 'speed decays during the skid');
  ok(result.again === 0, 'a car skids at most once per puddle');
}

console.log('4) traffic derails, parked cars and pedestrians are untouched');
{
  const { run } = loadOilSim();
  const result = run(`(() => {
    oilSlicks.length = 0;
    const slick = { id: 500, x: spawnX + 5, y: spawnY + 5, life: 1800, ownerCar: null, graceT: 0 };
    oilSlicks.push(slick);
    const parked = spawnCar('parked', 5, 5);
    const traffic = spawnCar('traffic', 5, 5); traffic.edge = 0; traffic.t = 0.5; traffic.speed = 2; traffic.kvx = 0; traffic.kvy = 0;
    const ped = makePed(spawnX + 5, spawnY + 5, 'civ'); peds.push(ped);
    const pedBefore = JSON.stringify({ x: ped.x, y: ped.y, ko: ped.ko });
    updateOilSlicks();
    return { parkedSkid: parked.skidT | 0, parkedLast: parked.lastOilId, derailed: traffic.derailT > 0, yaw: traffic.yaw,
             pedSame: pedBefore === JSON.stringify({ x: ped.x, y: ped.y, ko: ped.ko }), pedSkid: ped.skidT, pedLast: ped.lastOilId };
  })()`);
  ok(result.parkedSkid === 0 && result.parkedLast === undefined, 'a parked car is not affected');
  ok(result.derailed && result.yaw !== 0, 'rail traffic derails and spins');
  ok(result.pedSame && result.pedSkid === undefined && result.pedLast === undefined, 'a pedestrian on a puddle is unaffected');
}

console.log('5) puddles expire after 1800 frames');
{
  const { run } = loadOilSim();
  const counts = run(`(() => {
    oilSlicks.length = 0;
    const car = spawnCar('parked', 0, 0); car.oil = 1; dropOil(car);
    for (let i = 0; i < 1799; i++) updateOilSlicks();
    const before = oilSlicks.length;
    updateOilSlicks();
    return [before, oilSlicks.length];
  })()`);
  ok(counts[0] === 1 && counts[1] === 0, 'the puddle is alive at 1799 frames and gone at 1800');
}

console.log('6) the player car skids in single player and its own client in multiplayer');
{
  const { run } = loadOilSim();
  const result = run(`(() => {
    oilSlicks.length = 0;
    const car = spawnCar('player', 0, 0); car.driver = 'player'; car.speed = 5;
    oilSlicks.push({ id: 700, x: car.x, y: car.y, life: 1800, ownerCar: null, graceT: 0 });
    updateOilSlicks();
    const serverSkip = car.skidT | 0;
    MP = null;
    updateOilSlicks();
    const spSkid = car.skidT;
    const steps = [];
    for (let i = 0; i < 45; i++) steps.push(carSkidding(car));
    const done = carSkidding(car);
    MP = players;
    car.lastOilId = undefined; car.skidT = 0;
    loadP(driver); player.car = car;
    oilSlicks.length = 0;
    oilSlicks.push({ id: 701, x: car.x, y: car.y, life: 1800, ownerCar: null, graceT: 1 });
    skidLocalCarOnSlicks();
    const ownGrace = car.skidT | 0;
    oilSlicks[0].graceT = 0;
    skidLocalCarOnSlicks();
    saveP(driver);
    return { serverSkip, spSkid, allSkidding: steps.every(Boolean), done, ownGrace, localSkid: car.skidT, speed: car.speed };
  })()`);
  ok(result.serverSkip === 0, 'the multiplayer server leaves player-driven cars to their own client');
  ok(result.spSkid === 45, 'single player skids the player car');
  ok(result.allSkidding && result.done === false, 'carSkidding is true for exactly 45 frames');
  ok(result.speed < 5, 'speed decays while skidding');
  ok(result.ownGrace === 0 && result.localSkid === 45, 'the client skids its own car, except on its own fresh puddle');
}

console.log('7) the action code and input fields are wired');
{
  const codec = loadPureScript('race/replay-codec.js', ['SIM_ACTION', 'isSimActionCode']);
  ok(codec.SIM_ACTION.oil === 4 && codec.isSimActionCode(4) === true, 'SIM_ACTION.oil is a valid action code');
  ok(codec.isSimActionCode(5) === false && codec.isSimActionCode(3) === true, 'neighbouring codes keep their validity');
  ok(readSource('sim/sim-input.js').includes('[SIM_ACTION.oil]: () => dropOilFromPlayerCar()'), 'the action runner drops oil');
  ok(/RTC_INPUT_NUMBER_FIELDS = \[[^\]]*'oil'/.test(readSource('net/rtc.js')), 'oil is an RTC input field');
  ok(/FORWARDED_INPUT_NUMBER_FIELDS = \[[^\]]*'oil'/.test(readSource('../server/server-config.js')), 'oil is a forwarded input field');
  const files = [['gameplay/gameplay-oil-slick.js', runtime.SIM_FILES], ['gameplay/gameplay-impact-response.js', runtime.SIM_FILES]];
  ok(files[0][1].indexOf(files[0][0]) === files[1][1].indexOf(files[1][0]) + 1, 'the sim bundle loads it after impact response');
  ok(readSource('sim-worker.js').includes("'gameplay/gameplay-impact-response.js', 'gameplay/gameplay-oil-slick.js'"), 'the worker lists it');
  const html = readSource('../index.html');
  ok(html.includes('<script src="js/gameplay/gameplay-oil-slick.js"></script>') && html.includes('<script src="js/render/render-oil-slicks.js"></script>'), 'index.html loads both files');
  ok(html.includes('id="btnOil"'), 'the touch button exists');
}

console.log('8) multiplayer: an oil input drops a puddle that the snapshot lists');
{
  const sim = createRoomSim('OIL002');
  const driverId = sim.addPlayer('Driver', 0), watcherId = sim.addPlayer('Watcher', 1);
  const driver = sim._player(driverId);
  sim.tick();
  const car = sim._cars().find(c => c.role === 'parked') || sim._cars()[0];
  car.driver = 'player'; car.role = 'player'; car.owner = driverId; car.oil = 2; car.speed = 0; car.angle = 0;
  driver.car = car; driver.x = car.x; driver.y = car.y;
  const watcher = sim._player(watcherId);
  watcher.x = car.x + 12; watcher.y = car.y + 12;
  sim.applyInput(driverId, { oil: 1 });
  sim.tick();
  const view = sim.snapshotFor(driverId);
  ok(car.oil === 1 && view.oils.length === 1, 'the oil input spends one charge and adds one puddle');
  ok(view.oils[0].g === 1 && sim.snapshotFor(watcherId).oils[0].g === 0, 'only the dropper sees the grace flag');
  sim.tick();
  ok(car.oil === 1 && sim.snapshotFor(driverId).oils.length === 1, 'one press drops exactly one puddle');
  sim.applyInput(driverId, { oil: 1 });
  sim.tick();
  ok(car.oil === 0 && sim.snapshotFor(driverId).oils.length === 2, 'a second press drops the second charge');
  sim.applyInput(driverId, { oil: 1 });
  sim.tick();
  ok(sim.snapshotFor(driverId).oils.length === 2, 'an empty car drops nothing');
  ok(Number.isInteger(view.oils[0].id) && Number.isFinite(view.oils[0].x) && Number.isFinite(view.oils[0].y), 'puddle entries carry id, x and y');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
