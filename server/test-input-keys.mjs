import vm from 'node:vm';
import { readUiSource, readNetSource, readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function fakeElement() {
  const classes = new Set(['hidden']);
  return {
    textContent: '', disabled: false, dataset: {},
    classList: {
      contains: name => classes.has(name),
      add: name => classes.add(name),
      toggle: (name, force) => {
        const on = force === undefined ? !classes.has(name) : force;
        if (on) classes.add(name); else classes.delete(name);
        return on;
      },
    },
  };
}

function keydownHandlerSource(source) {
  const start = source.indexOf("addEventListener('keydown'");
  const end = source.indexOf('\n});\n', start);
  if (start < 0 || end < 0) throw new Error('keydown handler not found in input.js');
  return source.slice(start, end + 4);
}

const elements = {};
const elementById = id => (elements[id] ||= fakeElement());
const listeners = {};
const context = {
  document: { getElementById: elementById },
  $: selector => elementById(selector.replace(/^#/, '')),
  addEventListener: (type, handler) => { listeners[type] = handler; },
  netActive: () => true,
  isShiftRun: () => false,
  t: key => key,
  engineGain: () => {},
  releaseHeldInput: () => {},
  renderPauseHeading: () => {},
  renderLadder: () => {},
  isPickerOpen: () => false,
  closeAllPickers: () => {},
  closeMapFull: () => {},
  openMapFull: () => {},
};
vm.createContext(context);
vm.runInContext(
  'let started = true, paused = false, mapFullOpen = false, runConfig = null, mDownL = false;\n' +
  'const keys = {};\n' +
  extractTopLevel(readNetSource(), 'ladderEl') + '\n' +
  extractTopLevel(readNetSource(), 'toggleLadder') + '\n' +
  ['PAUSE_PAGE_SECTIONS', 'currentPausePage', 'showPausePage', 'togglePause'].map(name => extractTopLevel(readUiSource(), name)).join('\n') + '\n' +
  keydownHandlerSource(readSource('ui/input.js')) + '\n' +
  'this.gameState = () => ({ paused });',
  context,
);

const keydown = listeners.keydown;
const press = code => {
  let defaultPrevented = false;
  keydown({ code, target: null, repeat: false, shiftKey: false, preventDefault: () => { defaultPrevented = true; } });
  return { defaultPrevented };
};
const ladderOpen = () => !elementById('ladder').classList.contains('hidden');
const pauseOpen = () => !elementById('pause').classList.contains('hidden');

console.log('Tab and Esc with the pause menu and the ladder');

const tabInGame = press('Tab');
ok(ladderOpen() && !context.gameState().paused, 'Tab in game opens the ladder without pausing');
ok(tabInGame.defaultPrevented, 'Tab in game does not move browser focus');
press('Escape');
ok(!ladderOpen() && !context.gameState().paused && !pauseOpen(), 'one Esc closes the ladder and returns to the game');

press('Escape');
ok(context.gameState().paused && pauseOpen(), 'Esc in game opens the pause menu');
const tabWhilePaused = press('Tab');
ok(!ladderOpen(), 'Tab while paused does not open the ladder');
ok(!tabWhilePaused.defaultPrevented, 'Tab while paused keeps browser focus navigation in the pause menu');
press('Escape');
ok(!context.gameState().paused && !pauseOpen() && !ladderOpen(), 'one Esc from the pause menu returns to the game');

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
