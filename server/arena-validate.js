'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { loadPureScript } = require('./pure-scripts.js');

const { parseArenaJson, ARENA_MAX_BYTES } = loadPureScript('arena/arena-rules.js', ['parseArenaJson', 'ARENA_MAX_BYTES']);

const ARENA_TEXT_MAX_CHARS = 2 * ARENA_MAX_BYTES;
const ARENA_MAX_REPORTED_ERRORS = 20;
const MAX_PENDING_CITY_CHECKS = 4;
const CITY_CHECK_TIMEOUT_MS = 10000;
const CITY_WORKER_PATH = path.join(__dirname, 'arena-city-worker.js');

const pendingChecks = new Map();
let cityWorker = null;
let watchdogTimer = null;
let nextRequestId = 1;

function reportableErrors(errors) {
  return JSON.parse(JSON.stringify(errors.slice(0, ARENA_MAX_REPORTED_ERRORS)));
}

function validateArenaText(text) {
  if (typeof text === 'string' && text.length > ARENA_TEXT_MAX_CHARS) return { ok: false, error: 'too_large' };
  const parsed = parseArenaJson(text);
  if (!parsed.ok) return { ok: false, error: 'invalid_arena', errors: reportableErrors(parsed.errors) };
  return { ok: true, json: parsed.json, id: parsed.id, def: JSON.parse(parsed.json) };
}

function rearmWatchdog() {
  clearTimeout(watchdogTimer);
  watchdogTimer = pendingChecks.size ? setTimeout(discardCityWorker, CITY_CHECK_TIMEOUT_MS) : null;
}

function discardCityWorker() {
  const worker = cityWorker;
  cityWorker = null;
  const resolvers = [...pendingChecks.values()];
  pendingChecks.clear();
  rearmWatchdog();
  resolvers.forEach(resolve => resolve({ ok: false, error: 'check_failed' }));
  return worker ? worker.terminate() : Promise.resolve();
}

function cityResult(message) {
  if (message.failed || !Array.isArray(message.errors)) return { ok: false, error: 'check_failed' };
  if (!message.errors.length) return { ok: true };
  return { ok: false, error: 'invalid_arena', errors: reportableErrors(message.errors) };
}

function settleCheck(message) {
  const resolve = pendingChecks.get(message.requestId);
  if (!resolve) return;
  pendingChecks.delete(message.requestId);
  rearmWatchdog();
  resolve(cityResult(message));
}

function startCityWorker() {
  const worker = new Worker(CITY_WORKER_PATH);
  const failIfCurrent = () => { if (cityWorker === worker) discardCityWorker(); };
  worker.on('message', settleCheck);
  worker.on('error', failIfCurrent);
  worker.on('exit', failIfCurrent);
  worker.unref();
  return worker;
}

function checkArenaCity(json) {
  if (pendingChecks.size >= MAX_PENDING_CITY_CHECKS) return Promise.resolve({ ok: false, error: 'busy' });
  cityWorker = cityWorker || startCityWorker();
  const requestId = nextRequestId++;
  const result = new Promise(resolve => pendingChecks.set(requestId, resolve));
  if (!watchdogTimer) rearmWatchdog();
  cityWorker.postMessage({ requestId, json });
  return result;
}

function _terminateCityWorker() {
  return discardCityWorker();
}

module.exports = {
  validateArenaText, checkArenaCity, _terminateCityWorker,
  ARENA_TEXT_MAX_CHARS, ARENA_MAX_REPORTED_ERRORS, MAX_PENDING_CITY_CHECKS, CITY_CHECK_TIMEOUT_MS,
};
