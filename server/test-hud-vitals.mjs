import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const fakeElement = () => {
  const classes = new Set();
  return {
    classes, style: {},
    classList: { toggle(name, force) { if (force) classes.add(name); else classes.delete(name); } },
  };
};
const elements = { '#health': fakeElement(), '#healthBar': fakeElement(), '#armor': fakeElement(), '#armorBar': fakeElement() };
const context = {
  $: selector => elements[selector] ?? null,
  clamp: (value, min, max) => Math.max(min, Math.min(max, value)),
  ARMOR_MAX: 100,
  player: { health: 100, armor: 0 },
};
vm.createContext(context);
const hudSource = readSource('ui/ui-hud.js');
vm.runInContext(extractTopLevel(hudSource, 'LOW_HEALTH_BLINK_BELOW') + '\n' + extractTopLevel(hudSource, 'updateHealth') + '\nthis.updateHealth = updateHealth;', context);

const setVitals = (health, armor) => { context.player = { health, armor }; context.updateHealth(); };

setVitals(100, 0);
ok(elements['#healthBar'].style.width === '100%', 'full health fills the health bar');
ok(!elements['#health'].classes.has('low'), 'full health does not blink');
ok(elements['#armor'].classes.has('hidden'), 'armor bar is hidden without armor');

setVitals(24, 60);
ok(elements['#health'].classes.has('low'), 'health below 25 blinks');
ok(!elements['#armor'].classes.has('hidden') && elements['#armorBar'].style.width === '60%', 'armor bar shows the armor amount');

setVitals(25, 100);
ok(!elements['#health'].classes.has('low'), 'health at 25 stops blinking');

setVitals(-10, 150);
ok(elements['#healthBar'].style.width === '0%' && elements['#armorBar'].style.width === '100%', 'bar widths are clamped');

const indexHtml = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');
const vitalsBlock = indexHtml.match(/<div id="vitals">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/);
ok(vitalsBlock && vitalsBlock[1].indexOf('id="health"') < vitalsBlock[1].indexOf('id="armor"'), 'armor bar sits right below the health bar inside #vitals');

console.log(`\nhud vitals: ${pass} ok, ${fail} fail`);
process.exit(fail ? 1 : 0);
