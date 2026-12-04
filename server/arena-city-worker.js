'use strict';

const path = require('node:path');
const vm = require('node:vm');
const { parentPort } = require('node:worker_threads');
const { BUNDLE, JS_DIR } = require('./sim-runtime.js');

const { makeSimStubs } = require(path.join(JS_DIR, 'sim/sim-stubs.js'));

const ROOM_CODE = 'ARENA0';
const VIEW_SIZE = 900;
const RUN_TIMEOUT_MS = 5000;
const MAX_CITY_ERRORS = 20;
const CITY_SCRIPT = new vm.Script(BUNDLE, { filename: 'arena-city-bundle.js' });

function cityErrorsJson(json) {
  const context = vm.createContext(makeSimStubs(ROOM_CODE, VIEW_SIZE, { setTimeout, clearTimeout, setInterval, clearInterval }));
  context.ARENA_JSON = json;
  CITY_SCRIPT.runInContext(context, { timeout: RUN_TIMEOUT_MS });
  return vm.runInContext(`JSON.stringify(arenaCityErrors().slice(0, ${MAX_CITY_ERRORS}))`, context, { timeout: RUN_TIMEOUT_MS });
}

parentPort.on('message', ({ requestId, json }) => {
  try {
    parentPort.postMessage({ requestId, errors: JSON.parse(cityErrorsJson(json)) });
  } catch {
    parentPort.postMessage({ requestId, failed: true });
  }
});
