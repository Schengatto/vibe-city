import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { readSource, readRenderSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const ROOT = path.join(import.meta.dirname, '..');
const guideCalls = [];
const state = { phase: 'idle', cargo: 'fragile', integrity: 73.4, bay: { x: 10, y: 20 }, dest: { x: 300, y: 400 } };
const sandbox = vm.createContext({
  trucker: state,
  truckerActive: () => state.phase !== 'idle',
  truckerTarget: () => state.phase === 'load' ? state.bay : state.phase === 'haul' ? state.dest : null,
  truckerCargoName: () => 'cargo:' + state.cargo,
  t: (key, params) => params ? key + JSON.stringify(params) : key,
  drawGuide: (target, color, label) => guideCalls.push({ target, color, label }),
});
vm.runInContext(readSource('render/render-trucker.js'), sandbox);
const draw = phase => { state.phase = phase; guideCalls.length = 0; vm.runInContext('drawTruckerGuide()', sandbox); return guideCalls; };

console.log('--- guide per phase');
ok(draw('idle').length === 0, 'idle draws nothing');
const loadCalls = draw('load');
ok(loadCalls.length === 1 && loadCalls[0].target === state.bay, 'load points at the bay');
ok(loadCalls[0].color === '#ffd23a', 'load guide is yellow');
ok(loadCalls[0].label === 'trucker.load', 'load label is the trucker.load text');
const haulCalls = draw('haul');
ok(haulCalls.length === 1 && haulCalls[0].target === state.dest, 'haul points at the destination');
ok(haulCalls[0].color === '#ff9a2e', 'haul guide is orange');
ok(haulCalls[0].label.includes('"integrity":73'), 'haul label carries the rounded integrity percentage');
ok(haulCalls[0].label.includes('cargo:fragile'), 'haul label carries the cargo name');
state.timer = 601; state.urgent = false;
ok(draw('haul')[0].label === 'trucker.deliver{"cargo":"cargo:fragile","integrity":73,"s":11}', 'haul label shows the seconds left rounded up');
state.urgent = true;
ok(draw('haul')[0].label.startsWith('trucker.deliverUrgent'), 'urgent haul uses the urgent label');
state.timer = -5;
ok(draw('haul')[0].label.includes('"s":0'), 'late haul shows zero seconds');
state.urgent = false;
ok(vm.runInContext('truckerGuideColor()', sandbox) === '#ff9a2e', 'minimap colour follows the haul phase');
state.phase = 'load';
ok(vm.runInContext('truckerGuideColor()', sandbox) === '#ffd23a', 'minimap colour follows the load phase');

console.log('--- wiring');
ok(/^\s*drawTruckerGuide\(\);$/m.test(readSource('render/render-frame.js')), 'frame loop calls drawTruckerGuide');
ok(/if \(truckerActive\(\)\) \{ const t = truckerTarget\(\); if \(t\) dot\(t\.x, t\.y, truckerGuideColor\(\), 2\.6\); \}/.test(readSource('render/render-minimap.js')), 'minimap draws the trucker target dot');
ok(readRenderSource().includes('function drawTruckerGuide()'), 'render-trucker.js is loaded by index.html');

console.log('--- strings');
const STR = new Function('localStorage', 'navigator', 'document',
  readSource('core/i18n.js') + '\n;return STR;')({ getItem: () => null, setItem() {} }, { language: 'it' }, undefined);
const usedKeys = new Set();
const walk = dir => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.js') && entry.name !== 'i18n.js') {
      for (const match of fs.readFileSync(full, 'utf8').matchAll(/'(trucker\.[a-zA-Z.]+[a-zA-Z])'/g)) usedKeys.add(match[1]);
    }
  }
};
walk(path.join(ROOT, 'js'));
ok(usedKeys.size >= 12, 'js/ references the trucker keys (' + usedKeys.size + ')');
const cargoKinds = ['normal', 'fragile', 'explosive'];
for (const kind of cargoKinds) usedKeys.add('trucker.cargo.' + kind);
const missing = [...usedKeys].filter(key => !STR.it[key] || !STR.en[key]);
ok(missing.length === 0, 'every trucker key used in js/ exists in IT and EN ' + missing.join(','));
const italianKeys = Object.keys(STR.it).filter(key => key.startsWith('trucker.'));
ok(italianKeys.every(key => !/\bturn[oi]\b/i.test(STR.it[key])), 'IT trucker strings avoid turno/turni');
const unusedKeys = Object.keys(STR.en).filter(key => key.startsWith('trucker.') && !usedKeys.has(key));
ok(unusedKeys.length === 0, 'no unused trucker key ' + unusedKeys.join(','));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
