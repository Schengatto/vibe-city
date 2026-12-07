import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const windowListeners = {}, canvasListeners = {};
const actionLog = [];
let networked = false;
const context = {
  addEventListener: (type, handler) => { windowListeners[type] = handler; },
  canvas: { addEventListener: (type, handler) => { canvasListeners[type] = handler; } },
  matchMedia: () => ({ matches: false }),
  document: { getElementById: () => null, body: { classList: { add: () => {} } } },
  netActive: () => networked,
  net: { mode: null },
  emoteState: { barOpen: false },
  WEAPONS: [{}, {}, {}, {}, {}, {}, {}],
  player: { x: 100, y: 100, car: null },
  camX: 0, camY: 0, vw: 800, vh: 600,
  started: true, paused: false, mapFullOpen: false,
  dcos: Math.cos, dsin: Math.sin,
  isPickerOpen: () => false,
  initAudio: () => {},
  toggleHelp: () => {},
  toggleWeaponPicker: () => {},
  toggleEmoteBar: () => {},
  weaponKey: index => actionLog.push(`weapon${index}`),
};
vm.createContext(context);
for (const file of ['ui/input.js', 'race/replay-codec.js', 'race/replay-pack.js', 'sim/sim-input.js']) vm.runInContext(readSource(file), context, { filename: file });
Object.assign(context, {
  toggleCar: () => actionLog.push('car'),
  hornOrSiren: () => actionLog.push('horn'),
  toggleMissions: () => actionLog.push('jobs'),
});
vm.runInContext('var simStateHash = () => inputRecorder.tick;', context);

const read = expression => vm.runInContext(expression, context);
const REPLAY_KIND = read('REPLAY_KIND');
const press = code => windowListeners.keydown({ code, repeat: false, shiftKey: false, target: null, preventDefault: () => {} });
const release = code => windowListeners.keyup({ code });
const mouseDown = () => canvasListeners.mousedown({ button: 0 });
const mouseUp = () => windowListeners.mouseup({ button: 0 });
const moveMouse = (x, y) => canvasListeners.mousemove({ clientX: x, clientY: y });
const capture = () => read('captureSimInput()');
const kindRecords = (records, kind) => records.filter(record => record.kind === REPLAY_KIND[kind]);
const resetTick = () => { read('mClicked = false; mDownL = false'); actionLog.length = 0; };

console.log('1) actions wait for the tick boundary');
read('startInputRecording({ view: [800, 600], touch: false })');
press('KeyE'); release('KeyE'); press('KeyE'); release('KeyE');
ok(actionLog.length === 0, 'E pressed twice between ticks runs nothing yet');
capture();
ok(same(actionLog, ['car', 'car']), 'both E presses run at the next capture, in order');
resetTick();
press('KeyE'); press('Digit2'); press('Space'); press('KeyM');
capture();
ok(same(actionLog, ['car', 'weapon1', 'horn', 'jobs']), 'mixed E, Digit2, Space and M keep their press order');
release('KeyE'); release('Digit2'); release('Space'); release('KeyM');

console.log('2) held directions are frozen per tick');
resetTick();
press('KeyW');
ok(!read("held('KeyW', 'ArrowUp')"), 'a key pressed mid-tick is not seen until the next capture');
capture();
ok(read("held('KeyW', 'ArrowUp')") && !read("held('KeyS')"), 'after capture the frozen frame reports W held');
release('KeyW');
ok(read("held('KeyW')"), 'a release mid-tick is not seen until the next capture');
capture();
ok(!read("held('KeyW')"), 'after capture the release is seen');

console.log('3) fire keeps its click edge');
resetTick();
context.player.car = { x: 300, y: 300 };
mouseDown(); mouseUp();
ok(!read('mClicked') && !read('mDownL'), 'a click between ticks does not touch sim state directly');
capture();
ok(read('mClicked') && !read('mDownL'), 'a click and release inside one tick still delivers the edge while driving');
resetTick();
capture();
ok(!read('mClicked'), 'the edge is consumed by one tick');
context.player.car = null;

console.log('4) aim is quantized and recorded only when read');
resetTick();
moveMouse(100, 200);
capture();
const aimQ = read('simFrame.aimQ');
ok(aimQ === Math.round(Math.PI / 2 * 256), 'the pointer angle from the actor is quantized to 1/256 rad');
ok(Math.abs(read('mouseWX()') - (100 + Math.cos(aimQ / 256) * 130)) < 1e-9 && Math.abs(read('mouseWY()') - (100 + Math.sin(aimQ / 256) * 130)) < 1e-9, 'mouseWX and mouseWY sit 130 px along the quantized aim');
moveMouse(200, 100);
capture();
capture();

console.log('5) view, touch and stream');
context.vw = 1024;
capture();
read('enterTouchMode()');
capture();
const recording = read('stopInputRecording()');
const aimRecords = kindRecords(recording.records, 'aim');
ok(aimRecords.length === 1 && aimRecords[0].value === aimQ, 'only the aim of the tick that read it is recorded');
ok(same(kindRecords(recording.records, 'view').map(record => record.value), [[1024, 600]]), 'a resize writes one view record');
ok(same(kindRecords(recording.records, 'touch').map(record => record.value), [1]), 'switching to touch writes one touch record');
ok(same(kindRecords(recording.records, 'dirs').map(record => record.value), [1, 0]), 'dirs are recorded only when they change');
ok(same(kindRecords(recording.records, 'action').map(record => record.value), [1, 1, 1, 11, 2, 3]), 'actions are recorded with their codes, in order');
ok(recording.ticks === 11 && same(recording.view, [800, 600]) && recording.touch === 0, 'stopInputRecording returns the tick count and the initial view and touch');
const decoded = read('decodeInputs')(read('encodeInputs')(recording.records));
ok(decoded.ok && same(decoded.records, recording.records), 'the recorded stream round trips through the codec');
ok(read('stopInputRecording()') === null, 'a second stop returns null');
ok(same(recording.hashes, [11]), 'a short recording ends with one hash taken at the last tick');

console.log('5b) state hash checkpoints');
const recordTicks = ticks => {
  read('startInputRecording({ view: [800, 600], touch: false })');
  for (let tick = 0; tick < ticks; tick++) capture();
  return read('stopInputRecording()');
};
for (const [ticks, expected] of [[1201, [600, 1200, 1201]], [1200, [600, 1200]], [599, [599]]]) {
  const hashes = recordTicks(ticks).hashes;
  ok(same(hashes, expected) && hashes.length === Math.ceil(ticks / 600), `${ticks} ticks give hashes at ${expected.join(', ')}`);
}

console.log('6) multiplayer stays live');
networked = true;
resetTick();
read('usingTouch = false');
press('KeyE');
ok(same(actionLog, ['car']), 'E runs at once in multiplayer');
press('KeyA');
ok(read("held('KeyA')"), 'held reads live keys in multiplayer');
release('KeyA');
moveMouse(40, 50);
ok(read('mouseWX()') === 40 && read('mouseWY()') === 50, 'mouseWX and mouseWY read the live pointer in multiplayer');
mouseDown();
ok(read('mDownL') && read('mClicked'), 'mousedown sets fire state at once in multiplayer');
windowListeners.blur();
ok(!read('mDownL') && !read('mClicked'), 'blur releases fire and drops the edge in multiplayer');
networked = false;

console.log('7) blur releases the touch sticks');
context.frame = 0;
const touchEvent = (type, touches) => canvasListeners[type]({ changedTouches: touches, preventDefault: () => {} });
touchEvent('touchstart', [{ identifier: 1, clientX: 100, clientY: 300 }, { identifier: 2, clientX: 600, clientY: 300 }]);
touchEvent('touchmove', [{ identifier: 1, clientX: 100, clientY: 200 }]);
read('applyTouchInput()');
ok(read('touchHeld.KeyW') && read('heldDirBits()') !== 0, 'left stick pushed up holds a direction');
windowListeners.blur();
ok(read('lStick.id === null && rStick.id === null'), 'blur clears both stick ids');
ok(!read('Object.values(touchHeld).some(Boolean)'), 'blur clears every touch-held direction');
read('applyTouchInput()');
ok(read('heldDirBits()') === 0, 'no direction is held after blur');
context.player.car = { x: 100, y: 100 };
touchEvent('touchstart', [{ identifier: 3, clientX: 100, clientY: 300 }]);
touchEvent('touchmove', [{ identifier: 3, clientX: 100, clientY: 200 }]);
read('applyTouchInput()');
ok(read('touchDrive.active'), 'left stick steers while driving');
windowListeners.blur();
ok(!read('touchDrive.active'), 'blur stops touch driving');
context.player.car = null;

console.log('space in the menus');
{
  const spacePrevented = () => {
    let prevented = false;
    windowListeners.keydown({ code: 'Space', repeat: true, shiftKey: false, target: null, preventDefault: () => { prevented = true; } });
    return prevented;
  };
  context.started = false;
  ok(!spacePrevented(), 'before the match starts Space keeps its default, so it activates the focused menu button');
  context.started = true;
  ok(spacePrevented(), 'during the match Space default is still blocked');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
