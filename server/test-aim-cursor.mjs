import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

console.log('1) css');
const html = read('index.html');
ok(/#game \{[^}]*cursor:none/.test(html), '#game hides the system cursor by default');
ok(/#game\.system-cursor \{[^}]*cursor:default/.test(html), '#game.system-cursor shows the system cursor');
ok(/#btnPhone \{[^}]*cursor:pointer/.test(html), '#btnPhone shows a pointer cursor');

console.log('2) drawAim toggles the system cursor');
const classes = new Set();
let classWrites = 0;
const strokes = [];
const context = vm.createContext({
  canvas: { classList: { toggle(name, on) { classWrites++; if (on) classes.add(name); else classes.delete(name); } } },
  player: { car: null },
  usingTouch: false,
  rStick: { id: null },
  mouseX: 100, mouseY: 80,
  TAU: Math.PI * 2,
  ctx: new Proxy({}, { get: (target, name) => name === 'stroke' ? () => strokes.push(1) : (target[name] ?? (() => {})), set: (target, name, value) => { target[name] = value; return true; } }),
});
vm.runInContext(read('js/render/render-effects.js'), context);
const drawAim = () => vm.runInContext('drawAim()', context);

drawAim();
ok(!classes.has('system-cursor'), 'on foot the cursor stays hidden behind the crosshair');
ok(strokes.length > 0, 'on foot the crosshair is drawn');

context.player.car = { isTank: false };
strokes.length = 0;
drawAim();
ok(classes.has('system-cursor'), 'driving a normal car shows the system cursor');
ok(strokes.length === 0, 'driving a normal car draws no crosshair');
const writesWhileDriving = classWrites;
drawAim(); drawAim();
ok(classWrites === writesWhileDriving, 'the class is written only when the state changes');

context.player.car = { isTank: true, gunCd: 0 };
drawAim();
ok(!classes.has('system-cursor'), 'in a tank the cursor is hidden again behind the tank aim');

context.player.car = null;
drawAim();
ok(!classes.has('system-cursor'), 'leaving the car hides the cursor again');

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
