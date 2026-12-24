'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { performance } = require('node:perf_hooks');
const { SIM_FILES } = require('./sim-runtime');
const { replayBootError, replayTickCap, REPLAY_VIEW_MIN, REPLAY_VIEW_MAX } = require('./replay-boot');
const { loadPureScript } = require('./pure-scripts');

const { unpackReplay } = loadPureScript('race/replay-pack.js', ['unpackReplay']);
const { REPLAY_KIND } = loadPureScript('race/replay-codec.js', ['REPLAY_KIND']);

const REPLAY_DIRS = [path.resolve(__dirname, 'sim'), path.resolve(__dirname, '..', 'js')];
const REPLAY_JS_DIR = REPLAY_DIRS.find(dir => fs.existsSync(path.join(dir, 'sim/replay-glue.js')));
const REPLAY_SKIPPED_SIM_FILES = ['net/snapshot-codec.js', 'net/snapshot-delta.js', 'sim/sim-player-carjack.js', 'sim/world-digest.js', 'sim/server-sim-glue.js'];
const REPLAY_INPUT_FILES = ['ui/hud.js', 'ui/input.js', 'race/replay-codec.js', 'race/replay-pack.js', 'sim/sim-input.js'];
const REPLAY_BOOT_FILES = ['challenges/challenge-def.js', 'challenges/challenge-results.js', 'core/import-validators.js'];
const REPLAY_RUN_FILES = ['missions/job-score.js', 'runs/combo.js', 'runs/run.js', 'missions/shift.js', 'missions/shift-vehicle.js', 'runs/combo-run.js', 'challenges/challenge-run.js'];
const REPLAY_GLUE_FILE = 'sim/replay-glue.js';
const REPLAY_BUDGET_MS = 20000;
const REPLAY_CHECKPOINT_EVERY = 60;
const REPLAY_VIEW_SIZE = 900;
const NO_RECORDS = Object.freeze([]);
const NOOP = () => {};
const wallClockMs = () => performance.now();
const REPLAY_TIMERS = { setTimeout: () => 0, clearTimeout: NOOP, setInterval: () => 0, clearInterval: NOOP };
const REPLAY_UI_STUBS = { toggleWeaponPicker: NOOP, toggleEmoteBar: NOOP, updateScore: NOOP };

function replayFileList() {
  const simFiles = SIM_FILES.filter(file => !REPLAY_SKIPPED_SIM_FILES.includes(file));
  const afterEntities = simFiles.indexOf('world/entities.js') + 1;
  return [...REPLAY_BOOT_FILES, ...simFiles.slice(0, afterEntities), ...REPLAY_INPUT_FILES, ...simFiles.slice(afterEntities), ...REPLAY_RUN_FILES, REPLAY_GLUE_FILE];
}

const REPLAY_FILES = replayFileList();
const replayScripts = new Map();
const REPLAY_TEST_READER = 'globalThis.__replayRead = expression => eval(expression);';

function replayBundleSource({ testReader = false } = {}) {
  if (!REPLAY_JS_DIR) throw new Error('replay-runtime: sim sources not found in ' + REPLAY_DIRS.join(' | '));
  const bundle = REPLAY_FILES.map(file => fs.readFileSync(path.join(REPLAY_JS_DIR, file), 'utf8')).join('\n;\n');
  const body = testReader ? bundle + '\n;\n' + REPLAY_TEST_READER : bundle;
  return '(function(){const Math=globalThis.Math;\n' + body + '\n})();';
}

function compiledReplayScript(testReader) {
  if (!replayScripts.has(testReader)) replayScripts.set(testReader, new vm.Script(replayBundleSource({ testReader }), { filename: 'replay-bundle.js' }));
  return replayScripts.get(testReader);
}

function replayLocalStorage(boot) {
  const spIntent = JSON.stringify({ code: boot.roomCode, violence: !boot.peace });
  return { getItem: key => key === 'vibeCity.spIntent' ? spIntent : null, setItem: NOOP, removeItem: NOOP };
}

const loadSimStubs = () => require(path.join(REPLAY_JS_DIR, 'sim/sim-stubs.js'));

function warmReplayRuntime() {
  compiledReplayScript(false);
  loadSimStubs();
}

function createReplayContext(boot, { testReader = false, ...contextOverrides } = {}) {
  const { makeSimStubs } = loadSimStubs();
  const context = makeSimStubs(boot.roomCode, REPLAY_VIEW_SIZE, REPLAY_TIMERS);
  Object.assign(context, REPLAY_UI_STUBS, { localStorage: replayLocalStorage(boot) }, contextOverrides);
  vm.createContext(context);
  compiledReplayScript(testReader).runInContext(context, { timeout: 5000 });
  return context;
}

function replayShapeError(detail) {
  return Object.assign(new Error('replay_shape: ' + detail), { reason: 'replay_shape', detail });
}

function createReplaySim(header, { contextOverrides } = {}) {
  const boot = header && header.boot;
  const shapeError = replayBootError(boot);
  if (shapeError) throw replayShapeError(shapeError);
  const context = createReplayContext(boot, { ...contextOverrides, testReader: false });
  context.__replay.boot(boot);
  return context.__replay;
}

function recordsByTick(records) {
  const grouped = new Map();
  for (const record of records) {
    if (!grouped.has(record.t)) grouped.set(record.t, []);
    grouped.get(record.t).push(record);
  }
  return grouped;
}

const budgetFailure = detail => ({ ok: false, reason: 'replay_budget', detail });

function runReplayTicks(sim, records, limits) {
  const grouped = recordsByTick(records);
  for (let tick = 0; tick < limits.frames && !sim.ended(); tick++) {
    if (tick % limits.checkpointEvery === 0 && limits.cpuMs() - limits.startedAt > limits.budgetMs) return budgetFailure('wall_budget');
    sim.tick(grouped.get(tick) || NO_RECORDS);
  }
  const result = sim.result();
  return { ok: true, hashes: result.hashes, score: result.score, runEnd: result.runEnd, ticks: result.ticks, ms: limits.cpuMs() - limits.startedAt };
}

const isViewSide = side => Number.isInteger(side) && side >= REPLAY_VIEW_MIN && side <= REPLAY_VIEW_MAX;
const isViewValue = value => Array.isArray(value) && value.length === 2 && value.every(isViewSide);
const hasViewOutOfLimits = records => records.some(record => record.kind === REPLAY_KIND.view && !isViewValue(record.value));

function replayRun(header, records, options = {}) {
  const cpuMs = options.cpuMs || wallClockMs;
  const startedAt = options.startedAt ?? cpuMs();
  const boot = header && header.boot;
  const shapeError = replayBootError(boot);
  if (shapeError) return { ok: false, reason: 'replay_shape', detail: shapeError };
  if (!Number.isInteger(header.frames) || header.frames < 1) return { ok: false, reason: 'replay_shape', detail: 'frames' };
  if (hasViewOutOfLimits(records)) return { ok: false, reason: 'replay_shape', detail: 'view_record' };
  const tickCap = options.tickCap ?? replayTickCap(boot);
  if (header.frames > tickCap) return budgetFailure('frames_over_cap');
  const limits = { frames: header.frames, startedAt, cpuMs, budgetMs: options.budgetMs || REPLAY_BUDGET_MS, checkpointEvery: options.checkpointEvery || REPLAY_CHECKPOINT_EVERY };
  try {
    return runReplayTicks(createReplaySim(header), records, limits);
  } catch (error) {
    return { ok: false, reason: 'replay_error', detail: String(error && error.message) };
  }
}

const replayInflateRaw = (bytes, maxBytes) => zlib.inflateRawSync(bytes, { maxOutputLength: maxBytes });
const unpackReplayPayload = replay => unpackReplay(replay, { inflateRaw: replayInflateRaw });

module.exports = { warmReplayRuntime, createReplaySim, createReplayContext, replayRun, recordsByTick, replayBundleSource, unpackReplayPayload, REPLAY_FILES, REPLAY_BUDGET_MS, REPLAY_JS_DIR };
