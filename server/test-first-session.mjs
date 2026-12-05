import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import { makeChecker, plain } from './career-goals-kit.mjs';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

const { ok, finish } = makeChecker();
const indexHtml = fs.readFileSync(path.join(runtime.JS_DIR, '..', 'index.html'), 'utf8');

const STORE_SETUP = `
  var storage = new Map();
  var store = { get: (key, fallback) => storage.has(key) ? storage.get(key) : fallback, set: (key, value) => storage.set(key, value) };
`;

function createContext(setup) {
  const context = vm.createContext({ Object, Math, console });
  vm.runInContext(STORE_SETUP + setup, context);
  return { context, run: code => vm.runInContext(code, context), storeValue: key => plain(vm.runInContext(`storage.get('${key}')`, context)) };
}

console.log('first run');
const firstRun = createContext(`
  var reloads = 0, location = { hash: '', reload() { reloads++; } };
  var playerName = 'Ada';
  var makeSizedRoomCode = () => 'ABC123';
`);
firstRun.run(readSource('ui/first-run.js'));
ok(JSON.stringify(plain(firstRun.run("firstRunIntent('ABC123', 'Ada')"))) === JSON.stringify({ code: 'ABC123', mins: 10, violence: true, dayNight: false, name: 'Ada', mutators: [] }), 'firstRunIntent shape');
firstRun.run('startFirstRunMatch()');
ok(firstRun.storeValue('spIntent').code === 'ABC123', 'startFirstRunMatch writes spIntent');
ok(JSON.stringify(firstRun.storeValue('firstHints')) === '{"step":0}', 'startFirstRunMatch starts the hints at step 0');
ok(firstRun.run('location.hash') === 'room=ABC123' && firstRun.run('reloads') === 1, 'startFirstRunMatch sets the room hash and reloads once');

function confirmNameRun({ storedName, challengePending }) {
  const { run } = createContext(`
    var playerName = ${JSON.stringify(storedName)}, calls = [];
    var $ = () => ({ value: 'Ada', focus() {} });
    var validatePlayerName = value => ({ ok: true, name: value });
    var showNameError = () => calls.push('error');
    var storePlayerName = name => { playerName = name; };
    var routeToChallengeLink = () => ${challengePending};
    var startFirstRunMatch = () => calls.push('firstRun');
    var showMenu = () => calls.push('menu');
    var statsTrack = event => calls.push(event);
  `);
  run(extractTopLevel(readSource('ui/ui-name.js'), 'confirmName'));
  run('confirmName()');
  return run('calls.join()');
}
ok(confirmNameRun({ storedName: '', challengePending: false }) === 'name_set,firstRun', 'first run without challenge link counts name_set and starts the match');
ok(confirmNameRun({ storedName: 'Bob', challengePending: false }) === 'name_set,menu', 'returning player counts name_set and goes to the menu');
ok(confirmNameRun({ storedName: '', challengePending: true }) === 'name_set', 'pending challenge link wins on first run after counting name_set');

console.log('first hints');
const elements = () => ({ '#firstHint': { hidden: true }, '#firstHintText': { textContent: '' }, '#firstHintClose': {} });
function hintsSession({ hints, touch = false, multiplayer = false }) {
  const session = createContext(`
    var elements = ${JSON.stringify(elements())};
    var $ = selector => elements[selector];
    var t = key => key;
    var usingTouch = ${touch};
    var netActive = () => ${multiplayer};
    var runConfig = null, survivalRun = null;
    var matchElapsedFrames = 0;
    storage.set('firstHints', ${JSON.stringify(hints)});
  `);
  session.run(readSource('core/game-events.js'));
  session.run(readSource('ui/first-hints.js'));
  session.run('gameEvents.enabled = true');
  session.text = () => session.run("elements['#firstHintText'].textContent");
  session.visible = () => !session.run("elements['#firstHint'].hidden");
  session.emit = type => session.run(`gameEvents.emit('${type}', {})`);
  return session;
}

const walkthrough = hintsSession({ hints: { step: 0 } });
ok(walkthrough.run('firstHintsBegin()') === true && walkthrough.visible() && walkthrough.text() === 'firstHint.car', 'step 0 shows the car hint');
walkthrough.run('usingTouch = true; firstHintsRender()');
ok(walkthrough.text() === 'firstHint.carTouch', 'touch re-render shows the touch car hint');
walkthrough.emit('vehicle:enter');
ok(walkthrough.storeValue('firstHints').step === 1 && walkthrough.text() === 'firstHint.job', 'vehicle:enter moves to the job hint');
walkthrough.emit('job:start');
ok(walkthrough.storeValue('firstHints').step === 2 && walkthrough.text() === 'firstHint.finish', 'job:start moves to the finish hint');
walkthrough.emit('job:complete');
ok(JSON.stringify(walkthrough.storeValue('firstHints')) === '{"done":true}' && !walkthrough.visible(), 'job:complete finishes and hides the box');

const skipping = hintsSession({ hints: { step: 0 } });
skipping.run('firstHintsBegin()');
skipping.emit('job:start');
skipping.emit('vehicle:enter');
ok(skipping.storeValue('firstHints').step === 2, 'steps only move forward');

const dismissed = hintsSession({ hints: { step: 1 } });
dismissed.run('firstHintsBegin()');
dismissed.run('firstHintsDismiss()');
ok(JSON.stringify(dismissed.storeValue('firstHints')) === '{"done":true}' && !dismissed.visible(), 'dismiss stores done and hides');
ok(dismissed.run('firstHintsBegin()') === false, 'begin is false after dismiss');

ok(hintsSession({ hints: null }).run('firstHintsBegin()') === false, 'returning player never sees hints');
const online = hintsSession({ hints: { step: 1 }, multiplayer: true });
ok(online.run('firstHintsBegin()') === false, 'no hints in multiplayer');
online.emit('job:start');
ok(online.storeValue('firstHints').step === 1, 'multiplayer events leave the store unchanged');
for (const activeRun of ["runConfig = { mode: 'survival' }", "survivalRun = { active: true }"]) {
  const inRun = hintsSession({ hints: { step: 0 } });
  inRun.run(activeRun);
  ok(inRun.run('firstHintsBegin()') === false && !inRun.visible(), `no hints shown while a run is active (${activeRun.split(' ')[0]})`);
  inRun.emit('vehicle:enter');
  ok(JSON.stringify(inRun.storeValue('firstHints')) === '{"step":0}' && !inRun.visible(), `run events leave the hints untouched (${activeRun.split(' ')[0]})`);
}
ok(hintsSession({ hints: { step: 1 } }).run('firstHintsBegin()') === true, 'reload mid-hints resumes');
const resumed = hintsSession({ hints: { step: 1 } });
resumed.run('firstHintsBegin()');
ok(resumed.text() === 'firstHint.job', 'reload mid-hints shows the saved step');
const hidden = hintsSession({ hints: { step: 1 } });
hidden.run('firstHintsBegin()');
hidden.run('firstHintsHide()');
ok(!hidden.visible() && hidden.storeValue('firstHints').step === 1, 'hide keeps the saved step');

console.log('source guards');
const matchSource = readSource('ui/ui-match.js');
const endGameBody = extractTopLevel(matchSource, 'endGame');
const startMatchBody = extractTopLevel(matchSource, 'startMatch');
ok(startMatchBody.includes('if (resume || !firstHintsBegin()) toast('), 'startMatch shows the welcome toast only without hints');
ok(endGameBody.includes('firstHintsHide()'), 'endGame hides the hints');
const hintMarkup = indexHtml.match(/<div id="firstHint"[^>]*>/)[0];
ok(hintMarkup.includes('role="status"') && !hintMarkup.includes('aria-modal'), 'hint box is a status region, not modal');
ok(/body\.touch \.first-hint \{[^}]*max-width:calc\(100vw - \d+px\)/.test(indexHtml), 'touch hint stays left of the minimap column');
ok(indexHtml.indexOf('js/ui/first-run.js') > indexHtml.indexOf('js/ui/ui-match.js') && indexHtml.indexOf('js/ui/first-hints.js') > indexHtml.indexOf('js/ui/first-run.js'), 'scripts load after ui-match in order');
const italianCopy = readSource('core/i18n.js').split("\n  en: {")[0].split('\n').filter(line => line.includes("'firstHint."));
ok(italianCopy.length === 5 && italianCopy.every(line => !/turn[oi]/i.test(line)), 'Italian hint copy has five lines without turno/turni');

finish();
