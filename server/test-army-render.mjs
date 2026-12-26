import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const readSource = file => fs.readFileSync(path.join(runtime.JS_DIR, file), 'utf8');
const armySources = ['world', 'render'].flatMap(folder =>
  fs.readdirSync(path.join(runtime.JS_DIR, folder)).filter(name => name.includes('army')).map(name => `${folder}/${name}`));

ok(armySources.length >= 8, `${armySources.length} army source files found`);
for (const file of armySources) ok(!/helipad|heliport|helicopter/i.test(readSource(file)), `${file}: no landing pad`);

const RECORD_TEXTS = `(() => {
  const texts = [];
  const ctx = new Proxy({ textAlign: 'left', textBaseline: 'alphabetic' }, {
    get(state, name) {
      if (name === 'fillText') return (text, x, y) => texts.push({ text, x, y, align: state.textAlign, baseline: state.textBaseline });
      return name in state ? state[name] : () => {};
    },
  });
  const camX = 0, camY = 0;
  ${readSource('render/render-army-yard.js')}
  ${readSource('render/render-army.js')}
  const base = landmarks.find(landmark => landmark.type === 'army'), hq = base.layout.headquarters;
  drawArmyCompound(base);
  return JSON.stringify({ texts, hqCentre: { x: (hq.x0 + hq.x1 + 1) / 2 * T, y: (hq.y0 + hq.y1 + 1) / 2 * T } });
})()`;

function checkDrawnTexts(code, expectedTexts) {
  const context = vm.createContext(stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(runtime.BUNDLE, context, { timeout: 60000 });
  const { texts, hqCentre } = JSON.parse(vm.runInContext(RECORD_TEXTS, context));
  ok(texts.map(({ text }) => text).join('') === expectedTexts, `${code}: the only signs on the ground are ${expectedTexts}`);
  ok(texts.every(({ align, baseline }) => align === 'center' && baseline === 'middle'), `${code}: every sign is centred`);
  ok(texts.some(({ text, x, y }) => text === '★' && x === hqCentre.x && y === hqCentre.y + 1), `${code}: the star is in the middle of the headquarters roof`);
}

checkDrawnTexts('PABC12', '1231234★★');
checkDrawnTexts('ISLAND', '1231234★★');
checkDrawnTexts('PSHIFT', '★★');

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
