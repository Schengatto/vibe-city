import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

console.log('1) wiring');
const html = read('index.html');
const tags = [...html.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]);
const order = ['js/runs/inmatch-run.js', 'js/missions/phone-fetch.js', 'js/ui/phone-ring-schedule.js', 'js/audio/phone-voice.js', 'js/ui/phone-typewriter.js', 'js/ui/phone-call.js'];
ok(order.every(file => tags.includes(file)), 'every phone script has a tag');
ok(order.every((file, i) => i === 0 || tags.indexOf(file) > tags.indexOf(order[i - 1])), 'scripts load in dependency order');
ok(tags.indexOf('js/audio/phone-voice.js') > tags.indexOf('js/audio/audio.js'), 'phone-voice.js loads after audio.js');
ok(tags.indexOf('js/ui/phone-call.js') > tags.indexOf('js/ui/input.js'), 'phone-call.js loads after input.js');
ok(/<button id="btnPause"[^>]*>[^<]*<\/button>\s*<button id="btnPhone"/.test(html), '#btnPhone sits right after #btnPause in #hudLeft');
ok(!/#btnPhone\s*\{[^}]*display:none/.test(html), '#btnPhone is not hidden on desktop by CSS');
for (const id of ['phoneCall', 'phoneCallTitle', 'phoneCallActions', 'phoneCallText', 'phoneCallPrimary', 'phoneCallSecondary'])
  ok(html.includes(`id="${id}"`), `markup has #${id}`);
ok(/bindBtn\('btnPhone', togglePhoneCall\)/.test(read('js/ui/phone-call.js')), 'the button is bound with bindBtn');
ok(/e\.code === 'KeyP'[^\n]*togglePhoneCall\(\)/.test(read('js/ui/input.js')), 'KeyP toggles the phone');
ok(/tickPhoneCall\(\)/.test(read('js/gameplay/gameplay-loop.js')), 'the gameplay loop ticks the phone');
ok(!/'KeyP'/.test(read('js/sim/sim-input.js')), 'KeyP is free of sim input bindings');

const voiceContext = vm.createContext({ started: true, paused: false, setInterval, clearInterval });
const nodes = [];
const makeParam = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
const makeNode = kind => {
  const node = { kind, connections: [], frequency: makeParam(), gain: makeParam(), Q: makeParam(), type: '' };
  node.connect = target => { node.connections.push(target); return target; };
  node.start = () => {}; node.stop = () => {};
  node.getChannelData = () => new Float32Array(8);
  nodes.push(node);
  return node;
};
voiceContext.AC = {
  currentTime: 10, sampleRate: 8000,
  createOscillator: () => makeNode('osc'), createBiquadFilter: () => makeNode('filter'), createGain: () => makeNode('gain'),
  createBufferSource: () => makeNode('noise'), createBuffer: () => makeNode('buffer'),
};
voiceContext.MASTER = { kind: 'master' };
voiceContext.dest = () => voiceContext.MASTER;
voiceContext.tone = () => { voiceContext.tones = (voiceContext.tones || 0) + 1; };
vm.runInContext(read('js/audio/phone-voice.js'), voiceContext, { filename: 'phone-voice.js' });

console.log('2) voice');
let seed = 7;
const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const shortText = 'Hello';
const longText = 'I have a call for you: taxi, 5 minutes, glass cars. Are you in?';
const shortMs = voiceContext.playPhoneVoice(shortText, rng);
const shortOscillators = nodes.filter(node => node.kind === 'osc').length;
ok(shortOscillators === 6, 'short text still gets the minimum 6 syllables');
nodes.length = 0;
const longMs = voiceContext.playPhoneVoice(longText, rng);
const longOscillators = nodes.filter(node => node.kind === 'osc');
ok(longOscillators.length === Math.round(longText.length / 4), 'long text gets length/4 syllables');
ok(longMs > shortMs && longMs >= 6 * (80 + 20), 'duration grows with the text and respects the minimum timing');
ok(longOscillators.every(node => node.type === 'square' || node.type === 'sawtooth'), 'syllables use square or sawtooth sources');
const formants = nodes.filter(node => node.kind === 'filter' && node.type === 'bandpass');
ok(formants.length === longOscillators.length && formants.every(node => node.frequency.value >= 300 && node.frequency.value <= 3400), 'each syllable has a bandpass inside 300-3400 Hz');
const telephoneBand = nodes.filter(node => node.kind === 'filter' && node.type !== 'bandpass');
ok(telephoneBand.some(node => node.type === 'highpass' && node.frequency.value === 300) && telephoneBand.some(node => node.type === 'lowpass' && node.frequency.value === 3400), 'a fixed telephone band is applied');
ok(nodes.some(node => node.kind === 'noise'), 'a noise bed is present');
ok(telephoneBand.some(node => node.connections.includes(voiceContext.MASTER)), 'the output goes through dest()');
ok(vm.runInContext('(() => { const saved = AC; AC = null; const result = playPhoneVoice("x"); AC = saved; return result; })()', voiceContext) === 0, 'no audio context means silence');

console.log('3) ring tone');
voiceContext.tones = 0;
const stopRing = voiceContext.playPhoneRing();
ok(voiceContext.tones === 4, 'the ring plays one four-beep burst at once');
stopRing();
ok(typeof stopRing === 'function', 'playPhoneRing returns a stop function');

console.log('4) controller');
const store = new Map();
const calls = { fetches: [], cancels: [], aborts: 0, toasts: [], voices: [], rings: 0, ringStops: 0, handlers: {}, events: {} };
const makeElement = () => {
  const classes = new Set(['hidden']);
  return { textContent: '', onclick: null, classList: {
    add: name => classes.add(name), remove: name => classes.delete(name),
    contains: name => classes.has(name), toggle: (name, force) => (force ? classes.add(name) : classes.delete(name)),
  } };
};
const elements = Object.fromEntries(['phoneCall', 'phoneCallTitle', 'phoneCallActions', 'phoneCallText', 'phoneCallPrimary', 'phoneCallSecondary', 'btnPhone', 'btnPhoneBadge'].map(id => [id, makeElement()]));
const ui = vm.createContext({
  setInterval, clearInterval, started: true, paused: false, wanted: 0, matchElapsedFrames: 0, IS_ISLAND: true, ACTIVE_ARENA_ID: null,
  survivalRun: null, runConfig: null, phoneFetch: null, netActive: () => false, isInMatchRun: () => false,
  t: (key, params) => key + (params ? JSON.stringify(params) : ''),
  toast: message => calls.toasts.push(message),
  $: selector => elements[selector.slice(1)],
  document: { getElementById: id => elements[id] },
  store: { get: (key, fallback) => (store.has(key) ? store.get(key) : fallback), set: (key, value) => store.set(key, value) },
  startPhoneFetch: mission => { calls.fetches.push(mission); return ui.fetchResult; },
  cancelPhoneFetch: reason => calls.cancels.push(reason),
  abortInMatchRun: () => { calls.aborts++; },
  playPhoneRing: () => { calls.rings++; return () => { calls.ringStops++; }; },
  playPhoneVoice: text => { calls.voices.push(text); return 100; },
  bindBtn: (id, handler) => { calls.handlers[id] = handler; },
  gameEvents: { on: (name, handler) => { calls.events[name] = handler; } },
});
ui.fetchResult = true;
const run = code => vm.runInContext(code, ui);
for (const file of ['js/challenges/challenge-def.js', 'js/challenges/phone-missions-def.js', 'js/challenges/phone-progress.js', 'js/ui/phone-ring-schedule.js', 'js/ui/phone-typewriter.js'])
  vm.runInContext(read(file), ui, { filename: file });
vm.runInContext("const PHONE_PROGRESS_KEY = 'phoneMissions'; const readPhoneProgress = day => phoneProgressForDay(store.get(PHONE_PROGRESS_KEY, null), day);", ui);
vm.runInContext(read('js/ui/phone-call.js'), ui, { filename: 'phone-call.js' });
const advanceTo = frame => { for (let f = run('matchElapsedFrames') + 1; f <= frame; f++) { ui.matchElapsedFrames = f; run('tickPhoneCall()'); } };
const phase = () => run('phoneRing.phase');
const isOpen = () => !elements.phoneCall.classList.contains('hidden');

ok(typeof calls.handlers.btnPhone === 'function' && typeof calls.events['phone:missionEnd'] === 'function', 'button and mission end event are bound');
advanceTo(1);
ok(phase() === 'waiting', 'the first tick in solo free play arms the schedule');
ok(!elements.btnPhone.classList.contains('hidden'), 'the phone button is visible in free play');
ok(elements.btnPhoneBadge.textContent === '3' && !elements.btnPhoneBadge.classList.contains('hidden'), 'the badge shows the missions left today');
ui.wanted = 2;
advanceTo(600);
ok(phase() === 'waiting' && calls.rings === 0, 'the phone stays quiet while wanted');
ui.wanted = 0;
advanceTo(640);
ok(phase() === 'ringing' && calls.rings === 1, 'the phone rings once wanted clears');
ok(elements.btnPhone.classList.contains('ringing'), 'the button shows the ringing state');

calls.handlers.btnPhone();
ok(phase() === 'call' && isOpen() && calls.ringStops === 1, 'answering opens the offer and stops the ring');
ok(calls.voices.length === 1 && /phone\.offer/.test(calls.voices[0]), 'the voice speaks the offer text');
const offerText = calls.voices[0];
ok(elements.phoneCallText.textContent.length < offerText.length, 'the offer text starts untyped');
await sleep(300);
ok(elements.phoneCallText.textContent === offerText, 'the offer text is fully typed once the voice duration has passed');
ok(/shift\.job\./.test(offerText) && /mut\./.test(offerText), 'the offer names the job and the mutator');

ui.fetchResult = false;
elements.phoneCallPrimary.onclick();
ok(phase() === 'waiting' && !isOpen() && calls.toasts.includes('phone.noVehicle'), 'a failed fetch start toasts and falls back to waiting');

run("phoneRing = { phase: 'waiting', dueAt: 0, ringEndsAt: 0 }");
advanceTo(704);
calls.handlers.btnPhone();
elements.phoneCallSecondary.onclick();
const declinedList = run("readPhoneProgress(phoneDayId(Date.now())).declined");
ok(declinedList.length === 1 && phase() === 'waiting' && !isOpen(), 'declining stores the decline and waits');

run("phoneRing = { phase: 'waiting', dueAt: 0, ringEndsAt: 0 }");
advanceTo(768);
calls.handlers.btnPhone();
ui.fetchResult = true;
elements.phoneCallPrimary.onclick();
ok(phase() === 'busy' && !isOpen() && calls.fetches.length === 2, 'accepting starts the fetch and goes busy');
ok(calls.fetches[1].id.startsWith('call:'), 'the accepted mission is the offered one');

ui.phoneFetch = { mission: calls.fetches[1], car: {} };
calls.handlers.btnPhone();
ok(isOpen() && elements.phoneCallText.textContent === 'phone.busy.fetch', 'the button shows the busy panel during a fetch');
elements.phoneCallPrimary.onclick();
ok(calls.cancels.join() === 'cancel' && !isOpen(), 'cancel mission cancels the fetch');
calls.events['phone:missionEnd']({ reason: 'cancel' });
ok(phase() === 'waiting' && run('phoneRing.dueAt') === run('phoneNowMs()') + 120000, 'the mission end event re-arms the phone 2 minutes later');
ui.phoneFetch = null;

run("phoneRing = { phase: 'busy', dueAt: 0, ringEndsAt: 0 }");
ui.runConfig = { inMatch: true };
ui.isInMatchRun = () => true;
calls.handlers.btnPhone();
ok(elements.phoneCallText.textContent === 'phone.busy.run', 'the busy panel names the running mission');
elements.phoneCallPrimary.onclick();
ok(calls.aborts === 1, 'cancel during a run aborts the in-match run');
ui.runConfig = null;

ui.started = false;
run('tickPhoneCall()');
ok(phase() === 'idle' && elements.btnPhone.classList.contains('hidden'), 'leaving free play resets the phone and hides the button');
ui.started = true;
ui.matchElapsedFrames = 5;
run("phoneRing = { phase: 'waiting', dueAt: 999999, ringEndsAt: 0 }");
run('tickPhoneCall()');
ok(phase() === 'idle' || run('phoneRing.dueAt') < 999999, 'a rewound frame counter resets the schedule');

console.log('5) badge and quit through endGame');
run("store.set(PHONE_PROGRESS_KEY, { day: phoneDayId(Date.now()), done: [0, 1, 2], declined: [], bests: {} }); syncPhoneBadge();");
ok(elements.btnPhoneBadge.classList.contains('hidden'), 'the badge hides when every mission is done');

const quitElements = Object.fromEntries(['phoneCall', 'phoneCallTitle', 'phoneCallActions', 'phoneCallText', 'phoneCallPrimary', 'phoneCallSecondary', 'btnPhone', 'btnPhoneBadge'].map(id => [id, makeElement()]));
const activeIntervals = new Set();
const noop = () => {};
let quitTones = 0;
const quitUi = vm.createContext({
  setInterval: (fn, ms) => { const id = setInterval(fn, ms); activeIntervals.add(id); return id; },
  clearInterval: id => { activeIntervals.delete(id); clearInterval(id); },
  AC: voiceContext.AC, dest: voiceContext.dest, tone: () => { quitTones++; },
  started: true, paused: false, wanted: 0, matchElapsedFrames: 0, IS_ISLAND: true, ACTIVE_ARENA_ID: null,
  survivalRun: null, runConfig: null, phoneFetch: null, netActive: () => false, isInMatchRun: () => false,
  t: key => key, toast: noop, $: selector => quitElements[selector.slice(1)], document: { getElementById: id => quitElements[id] },
  store: { get: (key, fallback) => fallback, set: noop }, bindBtn: noop, gameEvents: { on: noop },
  startPhoneFetch: () => true, cancelPhoneFetch: noop, abortInMatchRun: noop,
  statsTrack: noop, autosaveFreePlay: noop, careerPlayFlush: noop, resetActionDock: noop, firstHintsHide: noop,
  engineGain: noop, saveScore: () => 1, showFreePlayResult: noop, sfx: { coin: noop },
});
for (const file of ['js/challenges/challenge-def.js', 'js/challenges/phone-missions-def.js', 'js/challenges/phone-progress.js',
  'js/ui/phone-ring-schedule.js', 'js/audio/phone-voice.js', 'js/ui/phone-typewriter.js'])
  vm.runInContext(read(file), quitUi, { filename: file });
vm.runInContext("const PHONE_PROGRESS_KEY = 'phoneMissions'; const readPhoneProgress = day => phoneProgressForDay(store.get(PHONE_PROGRESS_KEY, null), day);", quitUi);
vm.runInContext(read('js/ui/phone-call.js'), quitUi, { filename: 'phone-call.js' });
const matchSource = read('js/ui/ui-match.js').replace(/\r\n/g, '\n');
const endGameStart = matchSource.indexOf('function endGame(reason) {');
vm.runInContext(matchSource.slice(endGameStart, matchSource.indexOf('\n}\n', endGameStart) + 2), quitUi, { filename: 'ui-match.js' });
const quitRun = code => vm.runInContext(code, quitUi);
const ringUntil = frameLimit => {
  quitUi.matchElapsedFrames = 0;
  quitRun('phoneLastFrame = 0');
  for (let frame = 1; frame <= frameLimit && quitRun('phoneRing.phase') !== 'ringing'; frame++) { quitUi.matchElapsedFrames = frame; quitRun('tickPhoneCall()'); }
};
const quitPanelOpen = () => !quitElements.phoneCall.classList.contains('hidden');

ringUntil(700);
ok(quitRun('phoneRing.phase') === 'ringing' && activeIntervals.size === 1, 'a ringing phone owns one ring interval');
quitRun("endGame('quit')");
ok(quitUi.started === false && quitRun('phoneRing.phase') === 'idle' && activeIntervals.size === 0, 'quitting while ringing resets the phone and stops the ring interval');

quitUi.started = true;
ringUntil(700);
quitRun('togglePhoneCall()');
ok(quitPanelOpen() && activeIntervals.size === 1, 'an answered call opens the panel and types the offer');
quitRun("endGame('quit')");
ok(!quitPanelOpen() && activeIntervals.size === 0 && quitRun('phoneRing.phase') === 'idle', 'quitting mid-call closes the panel and stops every interval');

quitUi.started = false;
quitRun('phoneRing = { phase: "ringing", dueAt: 0, ringEndsAt: 99999 }');
const tonesBefore = quitTones;
quitRun('phoneRingBurst()');
ok(quitTones === tonesBefore, 'a ring burst never plays once the match has ended');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
