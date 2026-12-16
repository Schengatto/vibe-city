import fs from 'node:fs';
import vm from 'node:vm';
import { readUiSource, readNetSource, readSource, readRenderSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

let domWrites = 0;
const fakeElement = () => {
  const element = {
    classes: new Set(), children: [], style: {}, listeners: {}, className: '', innerHTML: '',
    classList: {
      toggle(name, force) { domWrites++; if (force) element.classes.add(name); else element.classes.delete(name); },
      contains: name => element.classes.has(name),
    },
    appendChild(child) { element.children.push(child); },
    addEventListener(type, handler) { element.listeners[type] = handler; },
  };
  let text = '';
  Object.defineProperty(element, 'textContent', { get: () => text, set: value => { text = value; element.children.length = 0; } });
  return element;
};
const domElements = {};
const domElement = id => domElements[id] ??= fakeElement();

let fakeClock = 0;
const pendingTimers = new Set();
const advanceTimers = ms => {
  fakeClock += ms;
  for (const timer of [...pendingTimers]) if (timer.at <= fakeClock) { pendingTimers.delete(timer); timer.fn(); }
};
const weaponCalls = [];
let vestCalls = 0;
const ALL_OWNED_OFF = [true, false, false, false, false, false, false];
const context = {
  dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
  document: { getElementById: domElement, createElement: fakeElement, querySelector: () => null },
  t: key => key,
  WEAPONS: ['👊', '🔫', '⚡', '💥', '💣', '🔥', '🚀'].map((icon, index) => ({ icon, price: [0, 10, 30, 50, 80, 100, 500][index], melee: index === 0 })),
  player: { car: null, x: 0, y: 0, weaponIdx: 0, owned: ALL_OWNED_OFF.slice() },
  cars: [],
  draggableGetawayCar: () => context.draggableCar || null,
  netNearestRivalCar: () => context.rivalCar || null,
  usingTouch: true,
  netActive: () => false,
  peaceMode: () => false,
  inRaceRun: () => !!context.racing,
  nearGunshop: () => null,
  atGarage: () => null,
  queueWeaponKey: index => weaponCalls.push(index),
  vestKey: () => { vestCalls++; },
  ARMOR_MAX: 100,
  VEST_PRICE: 60,
  setTimeout: (fn, ms) => { const timer = { fn, at: fakeClock + ms }; pendingTimers.add(timer); return timer; },
  clearTimeout: timer => pendingTimers.delete(timer),
};
vm.createContext(context);
const hud = vm.runInContext(
  readSource('ui/hud.js') + '\n' + readSource('ui/emotes.js') +
  '\n({ CAR_ENTER_RADIUS, CAR_BUTTON_HIDE_DELAY_MS, PICKER_AUTOCLOSE_MS, WEAPON_WHEEL_STEP_MS, nearestEnterableCar, isEmergencyVehicle, dockSlotsFor, carButtonVisible, pickerWeapons, nextOwnedWeapon, updateActionDock,' +
  ' resetActionDock, isPickerOpen, setPickerOpen, closeAllPickers, toggleWeaponPicker, updateWeaponButton, cycleWeapon, cycleWeaponByWheel, emoteState, toggleEmoteBar });',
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
  const networkedWorldCar = carAt(10, { driver: 'net' });
  ok(hud.nearestEnterableCar([networkedWorldCar, far], 0, 0, 52) === networkedWorldCar, 'multiplayer world car (driver net) is enterable');
  const ownCar = carAt(10, { driver: 'player' });
  ok(hud.nearestEnterableCar([ownCar, far], 0, 0, 52) === far, 'the car the player already drives is skipped');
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
same(hud.dockSlotsFor({ inCar: true, racing: true }), { car: null, horn: false, weapon: false, emote: false }, 'racing hides the exit and horn buttons');
ok(hud.dockSlotsFor({ inCar: false, nearCar: true, racing: true }).car === 'enter', 'racing on foot still offers entering a nearby car');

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
  const getawayCar = freeCar(40, { driver: 'crook' });
  context.cars = [];
  context.draggableCar = getawayCar;
  context.player = { car: null, x: 0, y: 0, weaponIdx: 1 };
  hud.updateActionDock(500);
  ok(!hiddenNow('btnCar') && hudState() === getawayCar, 'car button targets a getaway car whose driver can be dragged out');
  context.draggableCar = null;
  hud.closeAllPickers();
  vm.runInContext('resetActionDock()', context);
}
{
  const rivalCar = freeCar(40, { driver: 'net' });
  context.cars = [];
  context.rivalCar = rivalCar;
  context.player = { car: null, x: 0, y: 0, weaponIdx: 1 };
  hud.updateActionDock(600);
  ok(!hiddenNow('btnCar') && hudState() === rivalCar, 'car button targets a rival player car that can be stolen');
  context.rivalCar = null;
  hud.closeAllPickers();
  vm.runInContext('resetActionDock()', context);
}
{
  context.cars = [];
  context.racing = true;
  context.player = { car: freeCar(0, { driver: 'player' }), x: 0, y: 0, weaponIdx: 1 };
  hud.updateActionDock(800);
  ok(hiddenNow('btnCar') && hiddenNow('btnHorn'), 'dock hides the exit and horn buttons while racing');
  context.racing = false;
  hud.updateActionDock(816);
  ok(!hiddenNow('btnCar') && !hiddenNow('btnHorn'), 'dock shows the exit and horn buttons in a car outside a race');
  context.player = { car: null, x: 0, y: 0, weaponIdx: 1 };
  hud.closeAllPickers();
  vm.runInContext('resetActionDock()', context);
}
{
  const car = freeCar(30);
  context.cars = [car];
  context.player = { car: null, x: 0, y: 0, weaponIdx: 1 };
  hud.updateActionDock(1000);
  ok(!hiddenNow('btnCar') && domElement('btnCar').classes.has('primary'), 'car button shows primary within 52 px');
  ok(hudState() === car, 'dock car target is the nearest free car');
  ok(domElement('btnCarLabel').textContent === 'hud.enter', 'car button reads Enter on foot');
  ok(!hiddenNow('weaponSlot'), 'weapon slot shows on foot');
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
  ok(hiddenNow('weaponSlot'), 'weapon slot hides while driving');
  ok(domElement('actionDock').classes.has('carLead'), 'dock marks the car as lead slot');
  ok(hudState() === null, 'no ring target while driving');
  const sedan = freeCar(0, { driver: 'player' });
  context.player.car = sedan;
  hud.updateActionDock(5100);
  ok(domElement('btnHornIcon').textContent === '📣', 'ordinary car shows the horn icon');
  sedan.isTank = true;
  hud.updateActionDock(5200);
  ok(!hiddenNow('weaponSlot'), 'tank keeps the weapon slot');
  context.player.car = null;
  context.netActive = () => true;
  hud.updateActionDock(6000);
  ok(!hiddenNow('btnEmote'), 'emoji button shows in multiplayer');
  context.netActive = () => false;
  context.peaceMode = () => true;
  hud.updateActionDock(7000);
  ok(hiddenNow('weaponSlot'), 'peace mode hides the weapon slot');
  context.peaceMode = () => false;
}

const ownedThree = [true, true, true, false, false, false, false];
const pickerIcons = () => domElement('weaponPicker').children.map(entry => entry.innerHTML);
const tap = entry => entry.listeners.mousedown({ preventDefault() {}, stopPropagation() {} });
ok(hud.PICKER_AUTOCLOSE_MS === 4000 && hud.WEAPON_WHEEL_STEP_MS === 120, 'picker closes after 4000 ms, wheel steps every 120 ms');
{
  context.player = { car: null, x: 0, y: 0, weaponIdx: 0, owned: ownedThree.slice() };
  hud.toggleEmoteBar();
  ok(hud.emoteState.barOpen && hud.isPickerOpen('emote') && domElement('emoteBar').classes.has('open'), 'emoji bar opens through the registry');
  hud.toggleWeaponPicker();
  ok(hud.isPickerOpen('weapon') && domElement('weaponPicker').classes.has('open'), 'weapon picker opens');
  ok(!hud.isPickerOpen('emote') && hud.emoteState.barOpen === false && !domElement('emoteBar').classes.has('open'), 'opening the weapon picker closes the emoji bar');
  ok(pendingTimers.size === 1, 'a single auto-close timer serves every picker');
  advanceTimers(3999);
  ok(hud.isPickerOpen('weapon'), 'weapon picker still open at 3999 ms');
  advanceTimers(1);
  ok(!hud.isPickerOpen('weapon') && !domElement('weaponPicker').classes.has('open'), 'weapon picker auto-closes at 4000 ms');
  hud.toggleEmoteBar();
  advanceTimers(3000);
  hud.toggleWeaponPicker();
  advanceTimers(3000);
  ok(hud.isPickerOpen('weapon'), 'switching picker restarts the auto-close timer');
  hud.setPickerOpen('emote', true);
  hud.closeAllPickers();
  ok(!hud.isPickerOpen('weapon') && !hud.isPickerOpen('emote') && !hud.emoteState.barOpen && pendingTimers.size === 0, 'closeAllPickers closes both and clears the timer');
}
{
  context.player = { car: null, x: 0, y: 0, weaponIdx: 1, owned: ownedThree.slice() };
  hud.toggleWeaponPicker();
  same(pickerIcons(), ['👊', '🔫', '⚡'], 'picker with three owned weapons shows three entries');
  ok(domElement('weaponPicker').style.gridTemplateColumns === 'repeat(3, 44px)', 'grid columns follow the entry count');
  ok(domElement('weaponPicker').children[1].className === 'equipped', 'equipped weapon is highlighted');
  hud.closeAllPickers();
  context.nearGunshop = () => ({ type: 'gunshop' });
  hud.toggleWeaponPicker();
  ok(pickerIcons().length === 7 && domElement('weaponPicker').style.gridTemplateColumns === 'repeat(4, 44px)', 'gunshop picker lists all seven weapons in four columns');
  ok(pickerIcons()[1] === '🔫' && pickerIcons()[3] === '💥<span class="price">$50</span>', 'gunshop shows prices only on weapons not owned');
  weaponCalls.length = 0;
  tap(domElement('weaponPicker').children[3]);
  same(weaponCalls, [3], 'tapping an entry goes through weaponKey');
  ok(!hud.isPickerOpen('weapon'), 'tapping an entry closes the picker');
  context.netActive = () => true;
  context.player.armor = 0;
  hud.toggleWeaponPicker();
  ok(pickerIcons().length === 8 && pickerIcons()[7] === '🦺<span class="price">$60</span>', 'multiplayer gunshop picker sells the vest after the weapons');
  tap(domElement('weaponPicker').children[7]);
  ok(vestCalls === 1 && !hud.isPickerOpen('weapon'), 'tapping the vest goes through vestKey and closes the picker');
  context.player.armor = 100;
  hud.toggleWeaponPicker();
  ok(pickerIcons()[7] === '🦺' && domElement('weaponPicker').children[7].className === 'equipped', 'a full vest shows as worn, without a price');
  hud.closeAllPickers();
  context.nearGunshop = () => null;
  hud.toggleWeaponPicker();
  ok(!pickerIcons().includes('🦺'), 'the vest is only on sale at the gunshop');
  hud.closeAllPickers();
  context.netActive = () => false;
  context.nearGunshop = () => ({ type: 'gunshop' });
  hud.toggleWeaponPicker();
  ok(pickerIcons().length === 7, 'single player has no vest entry');
  hud.closeAllPickers();
  context.nearGunshop = () => null;
}
{
  const netSource = readNetSource();
  const glueSource = readSource('sim/server-sim-glue.js');
  ok(netSource.includes('if (Array.isArray(me.own)) player.owned = me.own.slice();') && glueSource.includes('own: me.owned.slice()'), 'guests receive the owned list from the server snapshot');
  context.player = { car: null, x: 0, y: 0, weaponIdx: 3, owned: ALL_OWNED_OFF.slice() };
  hud.toggleWeaponPicker();
  same(pickerIcons(), ['👊', '💥'], 'guest picker lists owned weapons plus the server-equipped one');
  hud.closeAllPickers();
  context.player.owned = [true, false, false, true, false, false, false];
  context.player.weaponIdx = 0;
  hud.toggleWeaponPicker();
  same(pickerIcons(), ['👊', '💥'], 'guest picker lists a weapon bought on the server after the snapshot syncs it');
  hud.closeAllPickers();
}
{
  weaponCalls.length = 0;
  context.player = { car: null, x: 0, y: 0, weaponIdx: 2, owned: ownedThree.slice() };
  hud.cycleWeapon(1);
  same(weaponCalls, [0], 'cycling forward from the SMG wraps to fists');
  hud.cycleWeapon(-1);
  same(weaponCalls, [0, 1], 'cycling backward from the SMG picks the pistol');
  context.player = { car: null, x: 0, y: 0, weaponIdx: 0, owned: ALL_OWNED_OFF.slice() };
  hud.cycleWeapon(1);
  same(weaponCalls, [0, 1], 'cycling with only fists owned does nothing');
  context.player = { car: null, x: 0, y: 0, weaponIdx: 0, owned: ownedThree.slice() };
  weaponCalls.length = 0;
  hud.cycleWeaponByWheel(100, 10000);
  hud.cycleWeaponByWheel(100, 10119);
  same(weaponCalls, [1], 'wheel steps at most once per 120 ms');
  hud.cycleWeaponByWheel(-100, 10120);
  hud.cycleWeaponByWheel(0, 20000);
  same(weaponCalls, [1, 2], 'wheel up steps backward and a zero delta does nothing');
}
{
  context.peaceMode = () => true;
  weaponCalls.length = 0;
  hud.cycleWeapon(1);
  hud.cycleWeaponByWheel(100, 30000);
  hud.toggleWeaponPicker();
  ok(weaponCalls.length === 0, 'peace mode: Q and wheel never call weaponKey');
  ok(!hud.isPickerOpen('weapon'), 'peace mode: the weapon picker never opens');
  context.peaceMode = () => false;
}
{
  context.player = { car: null, x: 0, y: 0, weaponIdx: 1, owned: ownedThree.slice(), ammo: [0, 36, 0] };
  hud.updateWeaponButton();
  ok(domElement('btnWeaponIcon').textContent === '🔫' && !hiddenNow('btnWeaponBadge'), 'weapon button shows the equipped icon and the ammo badge');
  ok(domElement('btnWeaponBadge').textContent === '36', 'the badge shows the remaining ammo');
  context.player.ammo[1] = 35;
  hud.updateWeaponButton();
  ok(domElement('btnWeaponBadge').textContent === '35', 'the badge follows the spent ammo');
  context.player.weaponIdx = 0;
  hud.updateWeaponButton();
  ok(domElement('btnWeaponIcon').textContent === '👊' && hiddenNow('btnWeaponBadge'), 'fists hide the ammo badge');
}
{
  const car = freeCar(30);
  context.cars = [car];
  context.netActive = () => true;
  context.player = { car: null, x: 0, y: 0, weaponIdx: 0, owned: ownedThree.slice() };
  hud.updateActionDock(40000);
  hud.toggleWeaponPicker();
  hud.updateActionDock(40016);
  ok(hiddenNow('btnEmote'), 'open weapon picker hides the emoji button');
  context.player.car = car;
  hud.updateActionDock(40032);
  ok(!hud.isPickerOpen('weapon') && hiddenNow('weaponSlot'), 'entering a car closes the weapon picker');
  hud.toggleEmoteBar();
  context.player.car = null;
  hud.updateActionDock(40048);
  ok(!hud.emoteState.barOpen, 'leaving a car closes the emoji bar');
  context.netActive = () => false;
}
{
  const car = freeCar(30);
  context.cars = [car];
  context.player = { car: null, x: 0, y: 0, weaponIdx: 0, owned: ownedThree.slice() };
  hud.updateActionDock(50000);
  ok(hudState() === car, 'match has a dock car target before it ends');
  hud.toggleWeaponPicker();
  hud.resetActionDock();
  ok(hudState() === null && vm.runInContext('dockCarSeenAt', context) === -Infinity, 'match end clears the dock car target and its timestamp');
  ok(!hud.isPickerOpen('weapon'), 'match end closes the pickers');
  car.x = 60;
  const writesAfterReset = domWrites;
  hud.updateActionDock(50100);
  ok(hiddenNow('btnCar') && hudState() === null, 'a car left from the previous match does not linger');
  ok(domWrites > writesAfterReset, 'the first tick after a match end rewrites the dock');
}
{
  context.cars = [];
  context.player = { car: null, x: 0, y: 0, weaponIdx: 0, owned: ownedThree.slice() };
  hud.updateActionDock(60000);
  hud.resetActionDock();
  hud.toggleWeaponPicker();
  hud.updateActionDock(60100);
  ok(!hud.isPickerOpen('weapon'), 'the first tick after a reset closes pickers again');
  const dockCaches = vm.runInContext('[dockHiddenCache, dockTextCache, dockFlags]', context);
  ok(dockCaches[0].weaponSlot === false && !('weaponSlot' in dockCaches[1]) && !('weaponSlot' in dockCaches[2]), 'hidden flags live only in the hidden cache');
  ok(dockCaches[2].inCar === false && !('inCar' in dockCaches[0]) && !('inCar' in dockCaches[1]), 'dock flags live apart from the DOM caches');
  ok(vm.runInContext('typeof dockState', context) === 'undefined', 'the shared dockState object is gone');
  ok(readSource('ui/hud.js').trimEnd().split('\n').length <= 200, 'hud.js does not grow past 200 lines');
}

const jsDir = new URL('../js/', import.meta.url);
const sourcesWithWeaponBar = fs.readdirSync(jsDir, { recursive: true }).filter(name => name.endsWith('.js') && /wpnBar|updateWpnBar/i.test(fs.readFileSync(new URL(name, jsDir), 'utf8')));
ok(sourcesWithWeaponBar.length === 0, 'no js file mentions #wpnBar or updateWpnBar' + (sourcesWithWeaponBar.length ? ': ' + sourcesWithWeaponBar.join(', ') : ''));
ok(!/wpnBar|wbtn/.test(readSource('../index.html')), 'index.html has no #wpnBar markup or CSS');
const inputSource = readSource('ui/input.js');
ok(inputSource.includes("bindBtn('btnWeapon', toggleWeaponPicker);"), 'weapon button toggles the picker');
ok(inputSource.indexOf('if (paused) return;') < inputSource.indexOf("e.code === 'KeyQ' && !e.repeat && started") && inputSource.includes('cycleWeapon(e.shiftKey ? -1 : 1)'), 'Q and Shift+Q cycle after the pause check, only in a match');
ok(inputSource.includes("canvas.addEventListener('wheel', e => { if (started && !paused) cycleWeaponByWheel(e.deltaY, performance.now()); }"), 'canvas wheel cycles weapons in a running match');
ok(!/1-[45]/.test(inputSource), 'input.js has no stale weapon digit comment');
const uiSource = readUiSource();
const endGameBody = uiSource.slice(uiSource.indexOf('function endGame('), uiSource.indexOf('function startMatch('));
ok(endGameBody.includes('resetActionDock();'), 'endGame resets the action dock');
ok(uiSource.slice(uiSource.indexOf('function updateWeapon()'), uiSource.indexOf('function updateGear()')).includes('updateWeaponButton();'), 'updateWeapon refreshes the weapon button');

const dockHtml = readSource('../index.html');
const dockMarkup = dockHtml.slice(dockHtml.indexOf('<div id="actionDock">'), dockHtml.indexOf('<div id="start">'));
const touchUiStart = dockHtml.indexOf('<div id="touchUI">');
const enterPromptAt = dockHtml.indexOf('<div id="enterPrompt"');
ok(touchUiStart > 0 && dockHtml.indexOf('id="actionDock"') > touchUiStart, 'action dock lives inside the touch UI');
for (const id of ['btnCar', 'btnWeapon', 'btnHorn', 'btnEmote']) ok(dockMarkup.includes(`id="${id}"`), `#${id} is in the action dock`);
const beforePrompt = dockHtml.slice(touchUiStart, enterPromptAt);
ok(enterPromptAt > touchUiStart && beforePrompt.split('<div').length === beforePrompt.split('</div>').length, 'enter prompt sits outside the touch UI');
ok(readUiSource().includes('updateActionDock(t)'), 'the loop refreshes the dock');
ok(readRenderSource().includes('#ffd23a') && readRenderSource().includes('drawDockCarRing();'), 'world draw rings the dock car target');
const i18nSource = readSource('core/i18n.js');
ok(i18nSource.includes("'shop.titleTouch': '🛒 ARMERIA — apri 🔫 Armi e tocca un\\'arma per comprarla'") && i18nSource.includes("'shop.titleTouch': '🛒 GUN SHOP — open 🔫 Weapons and tap one to buy it'"), 'gunshop touch title points at the weapon button in both languages');
for (const key of ['hud.enter', 'hud.exit', 'hud.horn', 'hud.enterPrompt', 'hud.weapons']) ok(i18nSource.split(`'${key}'`).length === 3, `${key} exists in it and en`);

const glueSource = readSource('sim/server-sim-glue.js');
ok(glueSource.includes('bd = 52'), 'server keeps its enter radius at 52');
ok(readSource('ui/hud.js').includes('CAR_ENTER_RADIUS = 52'), 'client enter radius matches the server');
const htmlSource = readSource('../index.html');
const hudTag = htmlSource.indexOf('js/ui/hud.js');
ok(hudTag > 0 && hudTag < htmlSource.indexOf('js/ui/emotes.js') && hudTag < htmlSource.indexOf('js/ui/input.js'), 'index.html loads hud.js before emotes.js and input.js');
ok(htmlSource.indexOf('id="weaponPicker"') > htmlSource.indexOf('id="btnWeapon"') && htmlSource.indexOf('id="weaponPicker"') < hudTag, 'weapon picker sits next to its button, before hud.js');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
