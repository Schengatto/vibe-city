import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = { dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by) };
vm.createContext(context);
const hud = vm.runInContext(
  readSource('hud.js') +
  '\n({ CAR_ENTER_RADIUS, CAR_BUTTON_HIDE_DELAY_MS, nearestEnterableCar, isEmergencyVehicle, dockSlotsFor, carButtonVisible, pickerWeapons, nextOwnedWeapon });',
  context
);
const plain = value => JSON.parse(JSON.stringify(value));
const same = (actual, expected, msg) => ok(JSON.stringify(plain(actual)) === JSON.stringify(expected), msg);

ok(hud.CAR_ENTER_RADIUS === 52, 'enter radius is 52');
ok(hud.CAR_BUTTON_HIDE_DELAY_MS === 300, 'car button hide delay is 300 ms');

const carAt = (x, extra = {}) => ({ x, y: 0, driver: null, ...extra });
{
  const near = carAt(30), far = carAt(40);
  ok(hud.nearestEnterableCar([far, near], 0, 0, 52) === near, 'nearest of two cars wins');
  ok(hud.nearestEnterableCar([carAt(52)], 0, 0, 52) === null, 'car exactly at the radius is out of reach');
  const taken = carAt(10, { driver: 'npc' });
  ok(hud.nearestEnterableCar([taken, far], 0, 0, 52) === far, 'driven car is skipped for the next free one');
  ok(hud.nearestEnterableCar([], 0, 0, 52) === null, 'empty list gives null');
}

ok(hud.isEmergencyVehicle({ wasPolice: true }) === true, 'former police car is emergency');
ok(hud.isEmergencyVehicle({ livery: 'ambulance' }) === true, 'ambulance is emergency');
ok(hud.isEmergencyVehicle({ livery: 'fire' }) === true, 'fire truck is emergency');
ok(hud.isEmergencyVehicle({ livery: 'army' }) === false, 'army livery is not emergency');

same(hud.dockSlotsFor({ inCar: false, nearCar: true, multiplayer: true }), { car: 'enter', horn: false, weapon: true, emote: true }, 'on foot near a car in multiplayer');
same(hud.dockSlotsFor({ inCar: false, nearCar: false, multiplayer: false }), { car: null, horn: false, weapon: true, emote: false }, 'on foot alone');
same(hud.dockSlotsFor({ inCar: true, multiplayer: true }), { car: 'exit', horn: true, weapon: false, emote: true }, 'in a car in multiplayer');
ok(hud.dockSlotsFor({ inCar: true, tank: true }).weapon === true, 'tank keeps the weapon button');
ok(hud.dockSlotsFor({ peace: true, inCar: false }).weapon === false, 'peace mode hides the weapon button');
ok(hud.dockSlotsFor({ pickerOpen: true, multiplayer: true, inCar: false }).emote === false, 'open picker hides the emote button');

ok(hud.carButtonVisible(false, 1000, 1299) === true, 'car button lingers inside the delay');
ok(hud.carButtonVisible(false, 1000, 1300) === false, 'car button hides at the delay');
ok(hud.carButtonVisible(true, 0, 9999) === true, 'car button shows while near');

const someOwned = [true, true, true, false, false, false, false];
same(hud.pickerWeapons(someOwned, false), [0, 1, 2], 'picker lists owned weapons');
same(hud.pickerWeapons(someOwned, true), [0, 1, 2, 3, 4, 5, 6], 'picker lists all weapons at a shop');
same(hud.pickerWeapons([true, false, false, false, false, false, false], false), [0], 'picker lists only fists when nothing else is owned');

const scattered = [true, false, true, false, true, false, false];
ok(hud.nextOwnedWeapon(scattered, 0, 1) === 2, 'next owned weapon forward');
ok(hud.nextOwnedWeapon(scattered, 4, 1) === 0, 'next owned weapon wraps forward');
ok(hud.nextOwnedWeapon(scattered, 0, -1) === 4, 'next owned weapon wraps backward');
ok(hud.nextOwnedWeapon([true, false, false, false, false, false, false], 0, 1) === 0, 'only fists keeps the current weapon');

const glueSource = readSource('server-sim-glue.js');
ok(glueSource.includes('bd = 52'), 'server keeps its enter radius at 52');
ok(readSource('hud.js').includes('CAR_ENTER_RADIUS = 52'), 'client enter radius matches the server');
const htmlSource = readSource('../index.html');
const hudTag = htmlSource.indexOf('js/hud.js');
ok(hudTag > 0 && hudTag < htmlSource.indexOf('js/emotes.js') && hudTag < htmlSource.indexOf('js/input.js'), 'index.html loads hud.js before emotes.js and input.js');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
