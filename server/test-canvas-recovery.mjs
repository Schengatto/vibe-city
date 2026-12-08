import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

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
  const sandbox = {
    canvas: mainCanvas, cityMini: minimapCanvas, document: page,
    worldChunks: new Map([['0,0', {}], ['1,0', {}]]),
    materialPatterns: new Map([['brick', {}]]),
    carSprites: new Map([['car|0', {}]]),
    minimapBakes: 0,
  };
  sandbox.bakeCityMinimap = () => { sandbox.minimapBakes++; };
  vm.createContext(sandbox);
  vm.runInContext(readSource('render/render-canvas-recovery.js'), sandbox);
  return { sandbox, mainCanvas, minimapCanvas, page };
}

const recovered = sandbox => sandbox.worldChunks.size === 0 && sandbox.materialPatterns.size === 0 && sandbox.carSprites.size === 0 && sandbox.minimapBakes === 1;

console.log('Cached canvas recovery');
{
  const { sandbox, mainCanvas } = loadRecovery();
  mainCanvas.fire('contextrestored');
  ok(recovered(sandbox), 'main canvas context restore drops world chunks, patterns and car sprites, rebakes the minimap');
}
{
  const { sandbox, minimapCanvas } = loadRecovery();
  minimapCanvas.fire('contextrestored');
  ok(recovered(sandbox), 'minimap canvas context restore rebuilds every cache');
}
{
  const { sandbox, page } = loadRecovery();
  page.fire('visibilitychange');
  ok(recovered(sandbox), 'returning to a visible page rebuilds every cache');
}
{
  const { sandbox, page } = loadRecovery();
  page.hidden = true;
  page.fire('visibilitychange');
  ok(sandbox.worldChunks.size === 2 && sandbox.materialPatterns.size === 1 && sandbox.carSprites.size === 1 && sandbox.minimapBakes === 0, 'hiding the page keeps the caches');
}
{
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');
  const minimapAt = html.indexOf('js/render/render-minimap.js'), recoveryAt = html.indexOf('js/render/render-canvas-recovery.js');
  ok(minimapAt > 0 && recoveryAt > minimapAt, 'recovery script loads after the minimap bake');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
