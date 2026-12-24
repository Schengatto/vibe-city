import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const near = (actual, expected) => Math.abs(actual - expected) < 1e-6;

const MOTION_SOURCE = [
  readSource('core/core.js').match(/^function angDiff.*$/m)[0],
  readSource('render/render-motion.js'),
].join('\n');
const LOOP_SOURCE = readSource('ui/ui-hud.js').slice(readSource('ui/ui-hud.js').indexOf('const LOGIC_STEP'));

function createMotionWorld({ netPlayers = null, simulate = () => {} } = {}) {
  const drawn = [];
  const sandbox = {
    Math, Number, Set, TAU: Math.PI * 2, camX: 0, camY: 0, started: true, paused: false, frame: 1, renderFails: false,
    player: { x: 100, y: 100, car: null }, cars: [], peds: [], bullets: [], rockets: [], parts: [], train: { segs: [] },
    net: { players: new Map(netPlayers || []), looseCars: new Map(), remoteCops: new Map() },
    netActive: () => netPlayers !== null, entityNearViewport: () => true,
    requestAnimationFrame: () => 0, performance: { now: () => 0 }, shouldRenderFrame: () => true,
  };
  for (const name of ['resetFrameMonitor', 'recordFrameInterval', 'updateCash', 'updateScore', 'updatePauseClock', 'updateGear', 'updateCarEquipment', 'updateActionDock', 'updateToast']) sandbox[name] = () => {};
  sandbox.update = () => simulate(sandbox);
  sandbox.render = () => {
    const { camX, camY, player, cars, train } = sandbox;
    drawn.push({ camX, camY, player: { ...player }, cars: cars.map(car => ({ ...car })), segments: train.segs.map(segment => ({ ...segment })) });
    if (sandbox.renderFails) throw new Error('draw failed');
  };
  vm.createContext(sandbox);
  vm.runInContext(`${MOTION_SOURCE}\n${LOOP_SOURCE}`, sandbox);
  return { sandbox, drawn, lastDrawn: () => drawn[drawn.length - 1] };
}

for (const hz of [30, 45, 60, 90, 120, 144]) {
  const world = createMotionWorld({ simulate: state => { state.camX += 5; } });
  for (let index = 0; index < 300; index++) world.sandbox.loop(1000 + index * 1000 / hz);
  const steps = world.drawn.slice(12).map((shot, index) => shot.camX - world.drawn[index + 11].camX);
  ok(steps.every(step => Math.abs(step - 300 / hz) < 0.01), `${hz} Hz: every drawn frame moves the camera by the same distance`);
}

for (const hz of [60, 90, 120]) {
  const world = createMotionWorld({ simulate: state => { state.camX = vm.runInContext('logicStepTime', state) * 0.3; } });
  for (let index = 0; index < 300; index++) world.sandbox.loop(1000 + index * 1000 / hz);
  const steps = world.drawn.slice(12).map((shot, index) => shot.camX - world.drawn[index + 11].camX);
  ok(steps.every(step => Math.abs(step - 300 / hz) < 0.01), `${hz} Hz: a body sampled at the step time moves evenly`);
}

{
  const { sandbox, lastDrawn } = createMotionWorld();
  const car = { x: 200, y: 300, angle: Math.PI - 0.1 };
  sandbox.cars.push(car);
  sandbox.captureMotion();
  car.x += 10; car.y -= 4; car.angle = -Math.PI + 0.1; sandbox.player.x += 6;
  sandbox.renderBetweenSteps(0.5);
  const shown = lastDrawn();
  ok(near(shown.cars[0].x, 205) && near(shown.cars[0].y, 298) && near(shown.player.x, 103), 'cars and player are drawn half way between two steps');
  ok(near(shown.cars[0].angle, Math.PI), 'the angle takes the short way across the half turn');
  ok(car.x === 210 && car.y === 296 && car.angle === -Math.PI + 0.1 && sandbox.player.x === 106, 'the simulation state is unchanged after drawing');
  ok(!('angle' in sandbox.player), 'a body without angle does not get one');
}

{
  const { sandbox, lastDrawn } = createMotionWorld();
  sandbox.captureMotion();
  sandbox.player.x += 500; sandbox.camX += 500;
  sandbox.cars.push({ x: 40, y: 40, angle: 1 });
  sandbox.renderBetweenSteps(0.5);
  ok(lastDrawn().player.x === 600 && lastDrawn().camX === 500, 'a teleport is drawn at the destination');
  ok(lastDrawn().cars[0].x === 40, 'a car created in the step is drawn where it is');
}

{
  const car = { x: 0, y: 0, angle: 0 };
  const { sandbox, lastDrawn } = createMotionWorld({ netPlayers: [['a', { x: 0, y: 0, car }]] });
  sandbox.cars.push(car);
  sandbox.net.looseCars.set('a', car);
  sandbox.captureMotion();
  car.x = 10;
  sandbox.renderBetweenSteps(0.5);
  ok(near(lastDrawn().cars[0].x, 5) && car.x === 10, 'a car found in more than one list is blended and restored once');
}

{
  const { sandbox, lastDrawn } = createMotionWorld();
  const before = { cx: 0, cy: 0, y: 0, angle: 0 }, after = { cx: 8, cy: 2, y: 2, angle: 0 };
  sandbox.train.segs.push(before);
  sandbox.captureMotion();
  sandbox.train.segs[0] = after;
  sandbox.renderBetweenSteps(0.25);
  ok(near(lastDrawn().segments[0].cx, 2) && near(lastDrawn().segments[0].y, 0.5), 'train segments are blended');
  ok(sandbox.train.segs[0] === after && after.cx === 8, 'the train keeps its own segments');
}

{
  const { sandbox } = createMotionWorld();
  sandbox.captureMotion();
  sandbox.player.x += 10; sandbox.camX += 10; sandbox.renderFails = true;
  let failed = false;
  try { sandbox.renderBetweenSteps(0.5); } catch { failed = true; }
  ok(failed && sandbox.player.x === 110 && sandbox.camX === 10, 'a failed draw still restores the simulation state');
}

{
  const scripts = [...readSource('../index.html').matchAll(/<script src="js\/([^"]+)"/g)].map(match => match[1]);
  ok(scripts.indexOf('render/render-frame.js') < scripts.indexOf('render/render-motion.js') && scripts.indexOf('render/render-motion.js') < scripts.indexOf('ui/ui-hud.js'), 'render-motion.js loads after render-frame.js and before ui-hud.js');
}

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
