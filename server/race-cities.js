'use strict';

const path = require('node:path');
const vm = require('node:vm');
const { loadPureScript } = require('./pure-scripts');

const SIM_VIEW_RADIUS = 900;
const BUNDLE_TIMEOUT_MS = 5000;
const SOLID_TILES_ON_RACE_MAP = '[BUILDING, TREE, WATER, PROP]';
const SOLID_TILES_ON_OLD_TRACK = '[BUILDING]';

const log = (...parts) => console.log(new Date().toISOString(), '[race-cities]', ...parts);

const { RACE_CATALOGUE } = loadPureScript('race/race-track.js', ['RACE_CATALOGUE']);
const { raceMapFor } = loadPureScript('race/race-maps.js', ['raceMapFor']);
const { canonicalArenaJson } = loadPureScript('arena/arena-def.js', ['canonicalArenaJson']);
const RACE_CODES = Object.freeze(Array.from(RACE_CATALOGUE, entry => String(entry.code)));

const builtCities = new Map();
let buildPromise = null;

function plainCopy(value) { return JSON.parse(JSON.stringify(value)); }

function raceArenaJson(code) {
  const raceMap = raceMapFor(code);
  return raceMap ? canonicalArenaJson(raceMap.arena) : undefined;
}

function bundleContext(code) {
  const { BUNDLE, JS_DIR } = require('./sim-runtime');
  const { makeSimStubs } = require(path.join(JS_DIR, 'sim/sim-stubs.js'));
  const context = makeSimStubs(code, SIM_VIEW_RADIUS, { setTimeout, clearTimeout, setInterval, clearInterval });
  const arenaJson = raceArenaJson(code);
  if (arenaJson) context.ARENA_JSON = arenaJson;
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: BUNDLE_TIMEOUT_MS });
  return context;
}

function tileGrid(cityView, columns, rows) {
  const tiles = new Uint8Array(columns * rows);
  for (let tileIndex = 0; tileIndex < tiles.length; tileIndex++) {
    tiles[tileIndex] = cityView.tileAt(tileIndex % columns, Math.floor(tileIndex / columns));
  }
  return tiles;
}

function buildRaceCity(index) {
  const code = RACE_CODES[index];
  const context = bundleContext(code);
  const cityView = context.__sim.cityView();
  const track = context.raceTrack(cityView, code, index);
  if (!track) throw new Error(`no track for ${code}#${index}`);
  const solidTiles = raceMapFor(code) ? SOLID_TILES_ON_RACE_MAP : SOLID_TILES_ON_OLD_TRACK;
  const grid = plainCopy(vm.runInContext(`({ tilePx: T, columns: MAP_W, rows: MAP_H, solidTiles: ${solidTiles} })`, context));
  return {
    code,
    index,
    track: plainCopy(track),
    view: { worldW: cityView.worldW, worldH: cityView.worldH, ...grid, tiles: tileGrid(cityView, grid.columns, grid.rows) },
  };
}

function storeRaceCity(index) {
  try {
    builtCities.set(index, buildRaceCity(index));
  } catch (error) {
    log('build failed', RACE_CODES[index], error && error.message);
  }
}

function buildRaceCities(schedule = setImmediate) {
  if (buildPromise) return buildPromise;
  buildPromise = new Promise(resolve => {
    const buildFrom = index => {
      if (index >= RACE_CODES.length) {
        log(builtCities.size, 'of', RACE_CODES.length, 'race cities ready');
        return resolve(builtCities.size);
      }
      storeRaceCity(index);
      schedule(() => buildFrom(index + 1));
    };
    schedule(() => buildFrom(0));
  });
  return buildPromise;
}

function raceCity(index) { return builtCities.get(index) || null; }

module.exports = { buildRaceCities, buildRaceCity, raceCity, bundleContext, raceArenaJson, RACE_CODES };
