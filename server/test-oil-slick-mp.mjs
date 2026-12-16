import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';
import { readSource } from './render-test-kit.mjs';
const require = createRequire(import.meta.url);
const { loadPureScript } = require('./pure-scripts.js');
const { createRoomSim } = runtime;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

console.log('7) the action code and input fields are wired');
{
  const codec = loadPureScript('race/replay-codec.js', ['SIM_ACTION', 'isSimActionCode']);
  ok(codec.SIM_ACTION.oil === 4 && codec.isSimActionCode(4) === true, 'SIM_ACTION.oil is a valid action code');
  ok(codec.isSimActionCode(5) === false && codec.isSimActionCode(3) === true, 'neighbouring codes keep their validity');
  ok(readSource('sim/sim-input.js').includes('[SIM_ACTION.oil]: () => dropOilFromPlayerCar()'), 'the action runner drops oil');
  ok(readSource('ui/input.js').includes("if (e.button === 2 && started && !paused) { initAudio(); queueSimAction(SIM_ACTION.oil); }"), 'the right mouse button queues the oil action');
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
