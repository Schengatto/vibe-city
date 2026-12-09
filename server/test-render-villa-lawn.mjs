import vm from 'node:vm';
import { readSource, readRenderSource, createRecordingContext } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const T = 32, WIDTH = 10, HEIGHT = 10;
const LAWN = 1, HEDGE = 2, POOL = 3;
const lawnSource = readSource('render/render-villa-lawn.js');
const recorder = createRecordingContext();
const lawnGrid = new Uint8Array(WIDTH * HEIGHT);
const lotGrid = new Uint16Array(WIDTH * HEIGHT);
for (let y = 1; y <= 7; y++) for (let x = 1; x <= 7; x++) {
  lawnGrid[y * WIDTH + x] = x === 1 || x === 7 || y === 1 || y === 7 ? HEDGE : LAWN;
  lotGrid[y * WIDTH + x] = 1;
}
for (const [x, y] of [[3, 3], [4, 3], [3, 4], [4, 4], [3, 5], [4, 5]]) lawnGrid[y * WIDTH + x] = POOL;
const helperCalls = [];
const context = vm.createContext({
  ctx: recorder.context, T, Math,
  gi: (x, y) => y * WIDTH + x,
  hash2: () => 0, tileRandom: () => () => 0, BROADLEAF_PALETTES: [[], [], ['#000']],
  drawGrass: (...args) => helperCalls.push(['drawGrass', args]),
  drawBroadleaf: (...args) => helperCalls.push(['drawBroadleaf', args]),
  spCityVillaLawnGrid: lawnGrid, spCityVillaLotGrid: lotGrid,
  SP_CITY_LAWN: LAWN, SP_CITY_HEDGE: HEDGE, SP_CITY_POOL: POOL,
});
vm.runInContext(lawnSource, context);
const colour = name => vm.runInContext(name, context);

function drawTile(x, y) {
  recorder.calls.length = 0;
  helperCalls.length = 0;
  vm.runInContext(`drawVillaLawnTile(${x * T}, ${y * T}, ${x}, ${y}, 0)`, context);
  let fill = null;
  const rects = [];
  for (const [name, args] of recorder.calls) {
    if (name === 'set:fillStyle') fill = args[0];
    if (name === 'fillRect') rects.push({ fill, x: args[0] - x * T, y: args[1] - y * T, width: args[2], height: args[3] });
  }
  return { rects, helpers: helperCalls.map(([name]) => name) };
}

console.log('--- lawn');
const lawn = drawTile(5, 5);
ok(lawn.helpers.includes('drawGrass') && lawn.helpers.includes('drawBroadleaf'), 'a lawn tile draws grass and a shrub');
ok(lawn.rects.length === 0, 'a lawn tile draws no hedge or pool');

console.log('--- hedge');
const hedgeColour = colour('VILLA_HEDGE_DARK');
const corner = drawTile(1, 1).rects.filter(rect => rect.fill === hedgeColour);
ok(corner.length === 2 && corner.some(rect => rect.width === T && rect.y === 0) && corner.some(rect => rect.height === T && rect.x === 0), 'a corner hedge draws its north and west strips only');
lotGrid[1 * WIDTH + 8] = 2;
lawnGrid[1 * WIDTH + 8] = HEDGE;
const shared = drawTile(7, 1).rects.filter(rect => rect.fill === hedgeColour);
ok(shared.some(rect => rect.height === T && rect.x > 0), 'a hedge facing another lot still draws its east strip');

console.log('--- pool');
const waterColour = colour('VILLA_POOL_WATER'), rimColour = colour('VILLA_POOL_RIM');
const poolCorner = drawTile(3, 3);
ok(poolCorner.helpers.includes('drawGrass') && !poolCorner.helpers.includes('drawBroadleaf'), 'a pool tile has no shrub');
ok(poolCorner.rects.some(rect => rect.fill === waterColour && rect.x === 0 && rect.y === 0 && rect.width === T && rect.height === T), 'pool water fills the whole tile');
const cornerRims = poolCorner.rects.filter(rect => rect.fill === rimColour);
ok(cornerRims.length === 2 && cornerRims.every(rect => rect.x === 0 && rect.y === 0), 'the pool corner draws coping on its outer north and west sides only');
const poolMiddle = drawTile(4, 4).rects.filter(rect => rect.fill === rimColour);
ok(poolMiddle.length === 1 && poolMiddle[0].x > 0 && poolMiddle[0].height === T, 'a pool edge tile draws coping only on its outer east side');

console.log('--- guards');
const declared = [...lawnSource.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map(match => match[1]);
const renderSource = readRenderSource();
const clashes = declared.filter(name => (renderSource.match(new RegExp(`^(?:function|const|let)\\s+${name}\\b`, 'gm')) || []).length !== 1);
ok(clashes.length === 0, `render-villa-lawn.js top-level names are unique in the render scripts${clashes.length ? ': ' + clashes.join(', ') : ''}`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
