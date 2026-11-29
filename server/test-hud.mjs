import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const domElements = {};
let domWrites = 0;
const domElement = id => domElements[id] ??= {
  textContent: '',
  classes: new Set(),
  classList: {
    toggle(name, force) { domWrites++; if (force) domElements[id].classes.add(name); else domElements[id].classes.delete(name); },
    contains: name => domElements[id].classes.has(name),
  },
};
const context = {
  dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
  document: { getElementById: domElement },
  t: key => key,
  WEAPONS: [{ icon: '👊' }, { icon: '🔫' }],
  player: { car: null, x: 0, y: 0, weaponIdx: 0 },
  cars: [],
  usingTouch: true,
  netActive: () => false,
  peaceMode: () => false,
};
vm.createContext(context);
const hud = vm.runInContext(
  readSource('hud.js') +
  '\n({ CAR_ENTER_RADIUS, CAR_BUTTON_HIDE_DELAY_MS, nearestEnterableCar, isEmergencyVehicle, dockSlotsFor, carButtonVisible, pickerWeapons, nextOwnedWeapon, updateActionDock });',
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

const hudState = () => vm.runInContext('dockCarTarget', context);
const hiddenNow = id => domElement(id).classes.has('hidden');
const freeCar = (x, extra = {}) => ({ x, y: 0, driver: null, ...extra });
{
  const car = freeCar(30);
  context.cars = [car];
  context.player = { car: null, x: 0, y: 0, weaponIdx: 1 };
  hud.updateActionDock(1000);
  ok(!hiddenNow('btnCar') && domElement('btnCar').classes.has('primary'), 'car button shows primary within 52 px');
  ok(hudState() === car, 'dock car target is the nearest free car');
  ok(domElement('btnCarLabel').textContent === 'hud.enter', 'car button reads Enter on foot');
  ok(!hiddenNow('btnWeapon') && domElement('btnWeaponIcon').textContent === '🔫', 'weapon button shows the equipped weapon icon on foot');
  ok(hiddenNow('btnHorn') && hiddenNow('btnEmote'), 'horn and emoji are hidden on foot in single player');
  ok(hiddenNow('enterPrompt'),'enter prompt stays hidden on touch');
  const writesBefore = domWrites;
  hud.updateActionDock(1016);
  ok(domWrites === writesBefore, 'an unchanged dock writes nothing to the DOM');
  car.x = 60;
  hud.updateActionDock(1200);
  ok(!hiddenNow('btnCar') && hudState() === car, 'car button survives 200 ms outside the radius');
  hud.updateActionDock(1400);
  ok(hiddenNow('btnCar') && hudState() === null, 'car button hides 400 ms after leaving the radius');
  car.x = 30;
  hud.updateActionDock(2000);
  ok(!hiddenNow('btnCar'), 'car button comes back at once on return');
}
{
  context.usingTouch = false;
  context.cars = [freeCar(30)];
  hud.updateActionDock(3000);
  ok(!hiddenNow('enterPrompt'), 'desktop shows the enter prompt near a car');
  context.cars = [];
  hud.updateActionDock(4000);
  ok(hiddenNow('enterPrompt'), 'desktop hides the enter prompt away from cars');
  context.usingTouch = true;
}
{
  const fireTruck = freeCar(0, { livery: 'fire', driver: 'player' });
  context.cars = [fireTruck];
  context.player = { car: fireTruck, x: 0, y: 0, weaponIdx: 0 };
  hud.updateActionDock(5000);
  ok(domElement('btnCarLabel').textContent === 'hud.exit', 'car button reads Exit while driving');
  ok(domElement('btnHornIcon').textContent === '🚨' && !hiddenNow('btnHorn'), 'fire truck shows the siren icon');
  ok(hiddenNow('btnWeapon'), 'weapon button hides while driving');
  ok(domElement('actionDock').classes.has('carLead'), 'dock marks the car as lead slot');
  ok(hudState() === null, 'no ring target while driving');
  const sedan = freeCar(0, { driver: 'player' });
  context.player.car = sedan;
  hud.updateActionDock(5100);
  ok(domElement('btnHornIcon').textContent === '📣', 'ordinary car shows the horn icon');
  sedan.isTank = true;
  hud.updateActionDock(5200);
  ok(!hiddenNow('btnWeapon'), 'tank keeps the weapon button');
  context.player.car = null;
  context.netActive = () => true;
  hud.updateActionDock(6000);
  ok(!hiddenNow('btnEmote'), 'emoji button shows in multiplayer');
  context.netActive = () => false;
  context.peaceMode = () => true;
  hud.updateActionDock(7000);
  ok(hiddenNow('btnWeapon'), 'peace mode hides the weapon button');
}

const dockHtml = readSource('../index.html');
const dockMarkup = dockHtml.slice(dockHtml.indexOf('<div id="actionDock">'), dockHtml.indexOf('<div id="start">'));
const touchUiStart = dockHtml.indexOf('<div id="touchUI">');
const enterPromptAt = dockHtml.indexOf('<div id="enterPrompt"');
ok(touchUiStart > 0 && dockHtml.indexOf('id="actionDock"') > touchUiStart, 'action dock lives inside the touch UI');
for (const id of ['btnCar', 'btnWeapon', 'btnHorn', 'btnEmote']) ok(dockMarkup.includes(`id="${id}"`), `#${id} is in the action dock`);
const beforePrompt = dockHtml.slice(touchUiStart, enterPromptAt);
ok(enterPromptAt > touchUiStart && beforePrompt.split('<div').length === beforePrompt.split('</div>').length, 'enter prompt sits outside the touch UI');
ok(readSource('ui.js').includes('updateActionDock(t)'), 'the loop refreshes the dock');
ok(readSource('render.js').includes('#ffd23a') && readSource('render.js').includes('drawDockCarRing();'), 'world draw rings the dock car target');
const i18nSource = readSource('i18n.js');
for (const key of ['hud.enter', 'hud.exit', 'hud.horn', 'hud.enterPrompt']) ok(i18nSource.split(`'${key}'`).length === 3, `${key} exists in it and en`);

const glueSource = readSource('server-sim-glue.js');
ok(glueSource.includes('bd = 52'), 'server keeps its enter radius at 52');
ok(readSource('hud.js').includes('CAR_ENTER_RADIUS = 52'), 'client enter radius matches the server');
const htmlSource = readSource('../index.html');
const hudTag = htmlSource.indexOf('js/hud.js');
ok(hudTag > 0 && hudTag < htmlSource.indexOf('js/emotes.js') && hudTag < htmlSource.indexOf('js/input.js'), 'index.html loads hud.js before emotes.js and input.js');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
