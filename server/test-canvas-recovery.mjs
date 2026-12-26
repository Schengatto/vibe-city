import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const REGISTRY_SOURCE = readSource('render/canvas-cache-registry.js');
const JS_DIR = path.join(import.meta.dirname, '..', 'js');
const CACHE_FILES = ['render/render-world.js', 'render/render-building-materials.js', 'render/render-car-sprites.js',
  'render/render-minimap.js', 'render/render-sp-city-sea.js', 'world/daynight.js', 'world/daynight-static-layer.js'];

function fakeEventTarget() {
  const listeners = {};
  return {
    listeners,
    addEventListener: (type, listener) => { (listeners[type] = listeners[type] || []).push(listener); },
    fire: type => (listeners[type] || []).forEach(listener => listener()),
  };
}

function loadRecovery() {
  const mainCanvas = fakeEventTarget(), minimapCanvas = fakeEventTarget(), page = fakeEventTarget();
  page.hidden = false;
  const sandbox = { canvas: mainCanvas, cityMini: minimapCanvas, document: page, resetCalls: [] };
  vm.createContext(sandbox);
  vm.runInContext(REGISTRY_SOURCE, sandbox);
  vm.runInContext("registerCanvasCacheReset(() => resetCalls.push('chunks')); registerCanvasCacheReset(() => resetCalls.push('minimap'));", sandbox);
  vm.runInContext(readSource('render/render-canvas-recovery.js'), sandbox);
  return { sandbox, mainCanvas, minimapCanvas, page };
}

const recovered = sandbox => sandbox.resetCalls.join() === 'chunks,minimap';

console.log('Cached canvas recovery');
{
  const { sandbox, mainCanvas } = loadRecovery();
  mainCanvas.fire('contextrestored');
  ok(recovered(sandbox), 'main canvas context restore runs every registered cache reset');
}
{
  const { sandbox, minimapCanvas } = loadRecovery();
  minimapCanvas.fire('contextrestored');
  ok(recovered(sandbox), 'minimap canvas context restore runs every registered cache reset');
}
{
  const { sandbox, page } = loadRecovery();
  page.fire('visibilitychange');
  ok(recovered(sandbox), 'returning to a visible page runs every registered cache reset');
}
{
  const { sandbox, page } = loadRecovery();
  page.hidden = true;
  page.fire('visibilitychange');
  ok(sandbox.resetCalls.length === 0, 'hiding the page keeps the caches');
}
{
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');
  const scriptAt = file => html.indexOf(`<script src="js/${file}"></script>`);
  const registryAt = scriptAt('render/canvas-cache-registry.js');
  ok(registryAt > scriptAt('core/core.js') && CACHE_FILES.every(file => scriptAt(file) > registryAt), 'registry script loads before every cache file');
  ok(scriptAt('render/render-canvas-recovery.js') > scriptAt('render/render-minimap.js'), 'recovery script loads after the minimap bake');
}

console.log('Canvas cache owners register a reset');
const canvasFactoryFiles = ['render', 'world'].flatMap(folder => fs.readdirSync(path.join(JS_DIR, folder), { recursive: true })
  .filter(file => file.endsWith('.js')).map(file => `${folder}/${file.replace(/\\/g, '/')}`))
  .filter(file => readSource(file).includes("createElement('canvas')"));
ok(canvasFactoryFiles.length >= CACHE_FILES.length, 'guard finds the canvas cache files');
for (const file of canvasFactoryFiles) ok(readSource(file).includes('registerCanvasCacheReset('), `${file} registers a canvas cache reset`);

function loadCacheOwner(file, cacheName) {
  const source = readSource(file);
  const registration = source.split('\n').find(line => line.startsWith('registerCanvasCacheReset('));
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(`${REGISTRY_SOURCE}\n${extractTopLevel(source, cacheName)}\n${registration}`, sandbox);
  return expression => vm.runInContext(expression, sandbox);
}

for (const [file, cacheName] of [['render/render-world.js', 'worldChunks'], ['render/render-building-materials.js', 'materialPatterns'], ['render/render-car-sprites.js', 'carSprites']]) {
  const run = loadCacheOwner(file, cacheName);
  ok(run(`${cacheName}.set('key', {}); canvasCacheResets.forEach(reset => reset()); ${cacheName}.size`) === 0, `${cacheName} is cleared on recovery`);
}
{
  const run = loadCacheOwner('render/render-sp-city-sea.js', 'spCitySeaState');
  ok(run('spCitySeaState.canvas = {}; spCitySeaState.sandRequested = true; canvasCacheResets.forEach(reset => reset()); spCitySeaState.canvas === null && spCitySeaState.sandRequested'),
    'sea canvas is dropped on recovery so drawSpCitySeaPatch rebuilds it');
}
{
  const run = loadCacheOwner('world/daynight.js', 'nightLightSprites');
  const allNull = run('for (const name in nightLightSprites) nightLightSprites[name] = {}; canvasCacheResets.forEach(reset => reset()); Object.values(nightLightSprites).every(sprite => sprite === null)');
  ok(allNull, 'every night light sprite is dropped on recovery so the ensure function rebuilds them');
}
{
  const run = loadCacheOwner('world/daynight-static-layer.js', 'nightStaticLayer');
  ok(run('nightStaticLayer.canvas = {}; canvasCacheResets.forEach(reset => reset()); nightStaticLayer.canvas === null'),
    'the static night light layer is dropped on recovery so the next night frame bakes it again');
}
ok(readSource('render/render-minimap.js').includes('registerCanvasCacheReset(bakeCityMinimap);'), 'minimap registers its rebake');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
