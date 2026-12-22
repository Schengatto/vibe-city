import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource, readUiSource } from './render-test-kit.mjs';

const { BUNDLE, JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const readScript = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');

function createGame(roomCode, arenaId = null) {
  const storage = new Map();
  const context = stubs.makeSimStubs(roomCode, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  context.localStorage = {
    getItem: key => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  context.ACTIVE_ARENA_ID = arenaId;
  context.runConfig = null;
  context.survivalRun = null;
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: 30000 });
  vm.runInContext(readScript('core/save.js'), context, { filename: 'core/save.js' });
  return { run: expression => vm.runInContext(expression, context), context, storage };
}

console.log('1) the saved free play');
{
  const game = createGame('ISLAND');
  ok(game.run('savedFreePlay()') === null, 'no save: nothing to resume');
  game.run('started = true; autosaveFreePlay()');
  const resumed = game.run('savedFreePlay()');
  ok(resumed && resumed.code === 'ISLAND', 'an autosave of the island is resumable');
  game.run("store.set('save', { v: SAVE_VERSION + 1, code: ISLAND_CODE })");
  ok(game.run('savedFreePlay()') === null, 'a save from another version is ignored');
  game.run("store.set('save', { v: SAVE_VERSION, code: 'GABC12' })");
  ok(game.run('savedFreePlay()') === null, 'a save of another city is not a free play save');
  game.run("store.set('save', { v: SAVE_VERSION, code: ISLAND_CODE })");
  game.run('deleteSave()');
  ok(game.run('savedFreePlay()') === null && game.run('hasSave()') === false, 'reset (deleteSave) leaves nothing to resume');
  ok(JSON.stringify(game.run('FREE_PLAY_NEW_GAME')) === JSON.stringify({ mins: 0, violence: true, dayNight: true, mutators: [] }), 'a new free play is untimed, with violence, day/night and no mutators');
}

console.log('2) what gets autosaved');
{
  const idle = createGame('ISLAND');
  idle.run('started = false; autosaveFreePlay()');
  ok(idle.run('savedFreePlay()') === null, 'nothing is saved before the game has started');

  const island = createGame('ISLAND');
  island.run('started = true; cash = 750; autosaveFreePlay()');
  ok(island.run('savedFreePlay().cash') === 750, 'a running island game is saved with its state');

  const city = createGame('GABC12');
  city.run('started = true; autosaveFreePlay()');
  ok(city.run('hasSave()') === false, 'a game on another city never overwrites the free play save');

  const arena = createGame('ISLAND', 'arena-id');
  arena.run('started = true; autosaveFreePlay()');
  ok(arena.run('hasSave()') === false, 'an arena room is not autosaved');

  const timedRun = createGame('ISLAND');
  timedRun.run('started = true; runConfig = { mode: "race" }; autosaveFreePlay()');
  ok(timedRun.run('hasSave()') === false, 'a race or shift run is not autosaved');
}

console.log('3) autosave triggers');
{
  const game = createGame('ISLAND');
  const intervals = [];
  const listeners = { pagehide: [], visibilitychange: [] };
  game.context.setInterval = (callback, delay) => intervals.push({ callback, delay });
  game.context.window = { addEventListener: (type, callback) => listeners[type].push(callback) };
  game.context.document = { hidden: false, addEventListener: (type, callback) => listeners[type].push(callback) };
  vm.runInContext(readScript('core/autosave.js'), game.context, { filename: 'core/autosave.js' });
  ok(intervals.length === 1 && intervals[0].delay === 10000, 'a 10 second interval is registered');
  game.run('started = true');
  intervals[0].callback();
  ok(game.run('hasSave()') === true, 'the interval saves the running game');
  game.run('deleteSave()');
  listeners.pagehide[0]();
  ok(game.run('hasSave()') === true, 'closing the page saves the running game');
  game.run('deleteSave()');
  listeners.visibilitychange[0]();
  ok(game.run('hasSave()') === false, 'a visible page does not trigger a save on visibility change');
  game.context.document.hidden = true;
  listeners.visibilitychange[0]();
  ok(game.run('hasSave()') === true, 'hiding the tab saves the running game');
}

console.log('4) wiring');
{
  const html = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
  const ui = readUiSource();
  ok(html.indexOf('js/core/save.js') < html.indexOf('js/core/autosave.js'), 'autosave.js loads after save.js');
  const endGameBody = readSource('ui/ui-match.js');
  ok(/if \(reason === 'quit'\) autosaveFreePlay\(\);\n\s*started = false;/.test(endGameBody), 'quitting saves before the game stops');
  const replaySource = readSource('ui/result-screen.js');
  ok(/function replayFreePlay\(\) \{\n\s*if \(IS_ISLAND && !ACTIVE_ARENA_ID\) \{ startFreePlay\(\); return; \}/.test(replaySource), 'play again on the island resumes the save instead of starting over');
  ok(!html.includes('id="pauseSave"') && !html.includes('id="loadBtn"') && !ui.includes('saveGame()'), 'no manual save or load control is left');
}

console.log('5) reset progress in settings');
{
  const html = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
  const ui = readUiSource();
  const settingsMarkup = html.slice(html.indexOf('<div id="settingsPanel"'), html.indexOf('<div id="boardPanel"'));
  ok(/<button id="setResetProgress" type="button" class="btn-quiet danger" data-i18n="set\.reset">/.test(settingsMarkup), 'settings has a reset progress button');
  const confirmBody = ui.slice(ui.indexOf('function confirmProgressReset()'), ui.indexOf('\n}', ui.indexOf('function confirmProgressReset()')));
  ok(confirmBody.indexOf('armProgressReset(true)') < confirmBody.indexOf('deleteSave()'), 'the first tap only arms the button, the second one deletes the save');
  const armBody = ui.slice(ui.indexOf('function armProgressReset('), ui.indexOf('\n}', ui.indexOf('function armProgressReset(')));
  ok(armBody.includes('button.disabled = !hasSave()') && armBody.includes('PROGRESS_RESET_CONFIRM_MS'), 'the button is disabled without a save and the confirmation times out');
  ok(ui.includes("onClick('setResetProgress', confirmProgressReset);") && /onClick\('settingsBtn'[\s\S]*?armProgressReset\(false\);[\s\S]*?showPanel\('settingsPanel'\)/.test(ui), 'opening settings disarms the button');
  const i18n = readSource('core/i18n.js');
  const keys = ['set.progress', 'set.progressLabel', 'set.reset', 'set.resetConfirm', 'set.resetHint', 'set.resetDone'];
  ok(keys.every(key => i18n.split(`'${key}':`).length === 3), 'every reset key exists in it and en');
}

console.log('6) resume and new game cards');
{
  const game = createGame('ISLAND');
  const setupSource = readSource('ui/ui-sp-setup.js');
  const resumeCard = { hidden: null, classList: { toggle: (name, force) => { resumeCard.hidden = force; } } };
  const newGameSubtitle = { attributes: {}, textContent: '', setAttribute(name, value) { this.attributes[name] = value; }, getAttribute(name) { return this.attributes[name]; } };
  const elements = { spResumeBtn: resumeCard, spNewGameSub: newGameSubtitle };
  const fakeLocation = { hash: '', reloads: 0, reload() { this.reloads++; } };
  Object.assign(game.context, { $: selector => elements[selector.slice(1)], t: key => 'text:' + key, playerName: 'Tester', location: fakeLocation });
  game.run(setupSource.slice(0, setupSource.indexOf("onClick('playBtn'")));

  game.run('syncFreePlayCards()');
  ok(resumeCard.hidden === true, 'no save: the resume card is hidden');
  game.run('startNewFreePlay()');
  const freshIntent = game.run("store.get('spIntent', null)");
  ok(fakeLocation.reloads === 1 && fakeLocation.hash === 'room=ISLAND' && freshIntent && freshIntent.seedNonce, 'no save: new game starts a fresh island at once');

  game.run("store.set('spIntent', null); started = true; autosaveFreePlay()");
  fakeLocation.reloads = 0;
  game.run('syncFreePlayCards()');
  ok(resumeCard.hidden === false, 'with a save: the resume card is shown');
  ok(newGameSubtitle.textContent === 'text:spHub.newGameSub', 'opening the hub shows the plain new game subtitle');
  game.run('startNewFreePlay()');
  ok(fakeLocation.reloads === 0 && game.run('savedFreePlay()') !== null, 'with a save: the first tap on new game only arms it');
  ok(newGameSubtitle.textContent === 'text:spHub.newGameConfirm', 'the armed card asks for a second tap');
  game.run('syncFreePlayCards()');
  game.run('startNewFreePlay()');
  ok(fakeLocation.reloads === 0, 'reopening the hub disarms new game');
  game.run('startNewFreePlay()');
  ok(fakeLocation.reloads === 1 && game.run('savedFreePlay()') === null && game.run("store.get('spIntent', null)") !== null, 'the second tap deletes the save and starts a fresh island');

  game.run("store.set('spIntent', null); autosaveFreePlay()");
  fakeLocation.reloads = 0;
  game.run('startFreePlay()');
  ok(fakeLocation.reloads === 1 && game.run("store.get('loadIntent', null)") === true && game.run('savedFreePlay()') !== null, 'resume loads the save');
  game.run('armNewGame(false)');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
