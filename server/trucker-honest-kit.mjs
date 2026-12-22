import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { HONEST_DRIVER_SOURCE } from './trucker-honest-driver.mjs';

const require = createRequire(import.meta.url);
process.env.BOARDS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-trucker-honest-')), 'boards.json');
const { validateRun } = require('./run-validate.js');
require('./validators');

const SHIFT_ROOM_CODE = 'PSHIFT';
const CLIENT_FILES = ['missions/job-score.js', 'runs/combo.js', 'runs/run.js', 'runs/run-log.js', 'missions/shift.js', 'missions/shift-vehicle.js', 'runs/combo-run.js'];
const UI_STUB_NAMES = ['armMissionForCar', 'updateScore', 'updateShiftHud', 'showShiftGoMessage', 'scorePop'];
const SHIFT_CONFIG = { mode: 'shift', job: 'trucker', minutes: 5, roomCode: SHIFT_ROOM_CODE, mutators: [] };
const STARTED_AT = Date.UTC(2026, 11, 22, 12);
const FULL_SHIFT_MS = SHIFT_CONFIG.minutes * 60 * 1000;
const SUBMIT_DELAY_MS = 5000;

function peacefulStorage(code) {
  return key => (key === 'vibeCity.spIntent' ? JSON.stringify({ code, violence: false }) : null);
}

export function createHonestGame({ peaceful = false } = {}) {
  const context = stubs.makeSimStubs(SHIFT_ROOM_CODE, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  if (peaceful) context.localStorage.getItem = peacefulStorage(SHIFT_ROOM_CODE);
  vm.createContext(context);
  vm.runInContext(runtime.BUNDLE, context, { timeout: 60000 });
  for (const file of CLIENT_FILES) {
    vm.runInContext(fs.readFileSync(new URL(`../js/${file}`, import.meta.url), 'utf8'), context, { filename: file });
  }
  const evaluate = expression => vm.runInContext(expression, context);
  evaluate(`for (const name of ${JSON.stringify(UI_STUB_NAMES)}) globalThis[name] = () => {};`);
  evaluate(HONEST_DRIVER_SOURCE);
  const call = (method, ...args) => JSON.parse(evaluate(`JSON.stringify(honest.${method}(...${JSON.stringify(args)}))`) ?? 'null');
  return {
    evaluate,
    call,
    isPeaceful: () => evaluate('PEACE_CITY'),
    begin: () => call('begin', SHIFT_CONFIG),
    haul: (options = {}) => call('haul', options),
    idle: frames => call('idle', frames),
    placeLorryAt: point => call('placeLorryAt', point),
    dropOrderAndBoardAgain: () => call('dropOrderAndBoardAgain'),
    warehouseDoors: () => call('warehouseDoors'),
    journal: () => JSON.parse(evaluate('JSON.stringify(honest.journal)')),
    finishRun: () => ({ log: call('finishAtFullTime'), score: evaluate('runState.score') }),
  };
}

export function validateHonestLog({ log, score }) {
  const run = { mode: 'shift', job: 'trucker', roomCode: SHIFT_ROOM_CODE, mutators: [], startedAt: STARTED_AT, nonce: 'nonce' };
  const verdict = validateRun({ run, log, name: 'FEDE', now: STARTED_AT + FULL_SHIFT_MS + SUBMIT_DELAY_MS });
  return { verdict, scoreMatches: verdict.ok === true && verdict.value === score };
}
