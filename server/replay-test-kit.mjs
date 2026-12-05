import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createReplayContext, unpackReplayPayload } = require('./replay-runtime.js');
const { makeSimStubs } = require('../js/sim/sim-stubs.js');

const NOOP = () => {};
const AIM_REACH = 1000;
const CLIENT_TIMERS = { setTimeout: () => 0, clearTimeout: NOOP, setInterval: () => 0, clearInterval: NOOP };
const CLIENT_UI_STUBS = { emoteState: { barOpen: false }, isPickerOpen: () => false, toggleHelp: NOOP, mapFullOpen: false };

export const TAXI_BOOT = Object.freeze({
  roomCode: 'TAXI01', peace: false, minutes: 5, police: true, mutators: [], mode: 'shift', job: 'taxi',
  challengeId: null, rules: 4, view: [1280, 720], touch: 0,
});

export function bootWith(overrides) {
  return { ...TAXI_BOOT, mutators: [], view: [...TAXI_BOOT.view], ...overrides };
}

function listenerRegistry() {
  const listeners = {};
  const add = (type, handler) => { (listeners[type] = listeners[type] || []).push(handler); };
  const dispatch = (type, event) => { for (const handler of listeners[type] || []) handler(event); };
  return { add, dispatch };
}

function clientOverrides(boot, windowEvents, canvasEvents) {
  const stubs = makeSimStubs(boot.roomCode, 900, CLIENT_TIMERS);
  const plainElement = stubs.document.getElementById('plain');
  const canvasElement = { ...plainElement, addEventListener: canvasEvents.add };
  const document = { ...stubs.document, getElementById: id => id === 'game' ? canvasElement : plainElement };
  return { addEventListener: windowEvents.add, document, ...CLIENT_UI_STUBS };
}

export function createClientSim(boot) {
  const windowEvents = listenerRegistry(), canvasEvents = listenerRegistry();
  const context = createReplayContext(boot, clientOverrides(boot, windowEvents, canvasEvents));
  context.__replay.boot(boot);
  const read = expression => vm.runInContext(expression, context);
  read('simFrameFeed = null');
  const keyEvent = code => ({ code, repeat: false, shiftKey: false, target: null, preventDefault: NOOP });
  return {
    context,
    read,
    press: code => windowEvents.dispatch('keydown', keyEvent(code)),
    release: code => windowEvents.dispatch('keyup', keyEvent(code)),
    mouseDown: () => canvasEvents.dispatch('mousedown', { button: 0 }),
    mouseUp: () => windowEvents.dispatch('mouseup', { button: 0 }),
    aim: angle => canvasEvents.dispatch('mousemove', {
      clientX: read('simActor().x - camX') + Math.cos(angle) * AIM_REACH,
      clientY: read('simActor().y - camY') + Math.sin(angle) * AIM_REACH,
    }),
    resize: (width, height) => read(`vw = ${width}; vh = ${height}`),
    tick: () => context.__replay.tick([]),
    ended: () => context.__replay.ended(),
    result: () => context.__replay.result(),
  };
}

const comboMultiplierNow = read => read('comboRun ? comboRun.multiplier : 1');

function cutRecording(read, maxMultiplier) {
  const score = read('runState.score');
  return { score, maxMultiplier, recording: read('stopInputRecording()') };
}

export function runClientScript(boot, script, frames) {
  const client = createClientSim(boot);
  let maxMultiplier = 1;
  for (let tick = 0; tick < frames; tick++) {
    for (const step of script.get(tick) || []) step(client);
    client.tick();
    maxMultiplier = Math.max(maxMultiplier, comboMultiplierNow(client.read));
  }
  return cutRecording(client.read, maxMultiplier);
}

function groupByTick(records) {
  const grouped = new Map();
  for (const record of records) grouped.set(record.t, [...(grouped.get(record.t) || []), record]);
  return grouped;
}

export function replayPrefix(boot, records, frames, betweenTicks = NOOP) {
  const context = createReplayContext(boot);
  context.__replay.boot(boot);
  const read = expression => vm.runInContext(expression, context);
  const grouped = groupByTick(records);
  let maxMultiplier = 1;
  for (let tick = 0; tick < frames; tick++) {
    context.__replay.tick(grouped.get(tick) || []);
    betweenTicks(read, tick);
    maxMultiplier = Math.max(maxMultiplier, comboMultiplierNow(read));
  }
  return cutRecording(read, maxMultiplier);
}

export function loadReplayFixture(name) {
  const fixture = JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
  const unpacked = unpackReplayPayload(fixture.replay);
  if (!unpacked.ok) throw new Error(`fixture ${name}: ${unpacked.reason} ${unpacked.detail}`);
  return { ...unpacked, expect: fixture.expect };
}
