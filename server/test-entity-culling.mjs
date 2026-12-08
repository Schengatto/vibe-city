import vm from 'node:vm';
import { readSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const FRAME_SOURCE = readSource('render/render-frame.js');
const RENDER_SOURCE = extractTopLevel(FRAME_SOURCE, 'render');
const CULLING_SOURCE = ['renderEnts', 'ENTITY_CULL_PADDING', 'entityNearViewport'].map(name => extractTopLevel(FRAME_SOURCE, name)).join('\n');
const VIEW = { camX: 1000, camY: 2000, vw: 400, vh: 800 };
const SCREEN_CENTER = { x: VIEW.camX + VIEW.vw / 2, y: VIEW.camY + VIEW.vh / 2 };

function calledGlobals(source) {
  const names = new Set([...source.matchAll(/(?<![.\w])([A-Za-z_]\w*)\(/g)].map(match => match[1]));
  for (const keyword of ['if', 'for', 'function', 'render', 'entityNearViewport', 'rgba']) names.delete(keyword);
  return [...names];
}

function loadRenderFrame(cars, peds) {
  const drawnCars = [], drawnPeds = [];
  const sandbox = {
    Math, ...VIEW, ctx: createRecordingContext().context,
    cars, peds, player: { car: cars[0], x: SCREEN_CENTER.x, y: SCREEN_CENTER.y },
    chinaGate: null, flashT: 0, missionLineFrameText: '',
  };
  for (const name of calledGlobals(RENDER_SOURCE)) sandbox[name] = () => {};
  Object.assign(sandbox, { netActive: () => false, drawCar: car => drawnCars.push(car), drawPed: ped => drawnPeds.push(ped) });
  vm.createContext(sandbox);
  vm.runInContext(CULLING_SOURCE + '\n' + RENDER_SOURCE, sandbox);
  return { sandbox, drawnCars, drawnPeds, padding: vm.runInContext('ENTITY_CULL_PADDING', sandbox) };
}

console.log('entityNearViewport');
const { sandbox: cullSandbox, padding } = loadRenderFrame([], []);
const near = entity => cullSandbox.entityNearViewport(entity);
const car = { w: 60, h: 30 };
const carReach = car.w + padding;
ok(near({ ...car, ...SCREEN_CENTER }), 'an entity at the centre of the screen is drawn');
ok(near({ ...car, x: VIEW.camX - carReach + 1, y: SCREEN_CENTER.y }), 'an entity whose sprite still reaches the left edge is drawn');
ok(!near({ ...car, x: VIEW.camX - carReach - 1, y: SCREEN_CENTER.y }), 'an entity past the left edge plus its size and padding is culled');
ok(near({ ...car, x: VIEW.camX + VIEW.vw + carReach - 1, y: SCREEN_CENTER.y }), 'an entity just inside the right reach is drawn');
ok(!near({ ...car, x: VIEW.camX + VIEW.vw + carReach + 1, y: SCREEN_CENTER.y }), 'an entity past the right reach is culled');
ok(!near({ ...car, x: SCREEN_CENTER.x, y: VIEW.camY - carReach - 1 }), 'an entity past the top reach is culled');
ok(!near({ ...car, x: SCREEN_CENTER.x, y: VIEW.camY + VIEW.vh + carReach + 1 }), 'an entity past the bottom reach is culled');
ok(near({ x: VIEW.camX - padding + 1, y: SCREEN_CENTER.y }), 'an entity without size keeps the padding margin');
ok(!near({ x: VIEW.camX - padding - 1, y: SCREEN_CENTER.y }), 'an entity without size is culled past the padding');
const truck = { w: 200, h: 60 };
ok(near({ ...truck, x: VIEW.camX - truck.w, y: SCREEN_CENTER.y }), 'a long vehicle is kept while its body can reach the screen');

console.log('render() culls off-screen cars and peds');
const visibleCar = { role: 'traffic', w: 60, h: 30, ...SCREEN_CENTER };
const farCar = { role: 'traffic', w: 60, h: 30, x: VIEW.camX + 5000, y: VIEW.camY };
const playerCar = { role: 'player', w: 60, h: 30, ...SCREEN_CENTER };
const visiblePed = { role: 'ped', ...SCREEN_CENTER };
const farPed = { role: 'ped', x: VIEW.camX - 3000, y: VIEW.camY + 100 };
const frame = loadRenderFrame([playerCar, visibleCar, farCar], [visiblePed, farPed]);
vm.runInContext('render()', frame.sandbox);
ok(frame.drawnCars.includes(visibleCar) && frame.drawnCars.includes(playerCar), 'cars on screen are drawn');
ok(!frame.drawnCars.includes(farCar), 'cars far off screen are not drawn');
ok(frame.drawnPeds.includes(visiblePed), 'peds on screen are drawn');
ok(!frame.drawnPeds.includes(farPed), 'peds far off screen are not drawn');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
