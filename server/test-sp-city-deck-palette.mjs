import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource, readRenderSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const RENDER = readRenderSource();
const RENDER_FILES = ['render/render-sp-city-district.js', 'render/render-district-palette.js', 'render/render-sp-city-deck.js', 'render/render-roads.js'];
const EXTRACTED = ['SW_BAND', 'LANTERN_STRING_SPACING', 'streetFurnitureCache', 'chinaLanternStrings', 'edgeLanternStrings'];
const MAX_CHANNEL_STEP = 8, MAX_ALPHA_STEP = 0.02;

function worldWithPalette(code) {
  const recorder = createRecordingContext();
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(context);
  vm.runInContext(runtime.BUNDLE, context, { timeout: 30000 });
  context.recordingContext = recorder.context;
  vm.runInContext(`ctx = recordingContext; vw = 1280; vh = 800;\n${EXTRACTED.map(name => extractTopLevel(RENDER, name)).join('\n')}`, context);
  for (const file of RENDER_FILES) vm.runInContext(readSource(file), context, { filename: file });
  return { recorder, run: expression => vm.runInContext(expression, context) };
}

const island = worldWithPalette('ISLAND'), run = island.run;
const city = worldWithPalette('GABC12'), runCity = city.run;

const sameColour = (a, b) => a.length === b.length && a.every((channel, index) => Math.abs(channel - b[index]) < 0.001);
const colourStep = (a, b) => ({ channel: Math.max(...[0, 1, 2].map(index => Math.abs(a[index] - b[index]))), alpha: Math.abs(a[3] - b[3]) });

console.log('1) each deck blends from the land palette at one end to the land palette at the other');
const decks = run(`spCityBridgeDecks.map(deck => {
  const row = Math.floor((deck.y0 + deck.y1) / 2), keys = ['road', 'sidewalk', 'roadWear'];
  const parsed = palette => keys.map(key => spCityParseColour(palette[key]));
  const land = tx => ({ zone: spCityZoneAt(tx, row), district: districtOfTile(tx, row), colours: parsed(DISTRICT_PALETTE[districtOfTile(tx, row)]) });
  const tiles = Array.from({ length: deck.x1 - deck.x0 + 1 }, (_, column) => parsed(spCityDeckTilePalette(deck.x0 + column, row)));
  const rowsAgree = [deck.y0, deck.y1].every(ty => spCityDeckTilePalette(deck.x0 + 3, ty) === spCityDeckTilePalette(deck.x0 + 3, row));
  return JSON.stringify({ label: deck.x0 + ',' + row, west: land(deck.x0 - 1), east: land(deck.x1 + 1), tiles, rowsAgree });
})`).map(JSON.parse);
ok(decks.length >= 5, `the map has its bridge decks (${decks.length})`);
for (const deck of decks) {
  ok(deck.west.district === deck.west.zone && deck.east.district === deck.east.zone, `land beyond deck ${deck.label} is painted with its own zones ${deck.west.zone}/${deck.east.zone}`);
  ok(deck.tiles[0].every((colour, key) => sameColour(colour, deck.west.colours[key])), `deck ${deck.label} starts with the west land palette`);
  ok(deck.tiles.at(-1).every((colour, key) => sameColour(colour, deck.east.colours[key])), `deck ${deck.label} ends with the east land palette`);
  const steps = deck.tiles.slice(1).flatMap((tile, column) => tile.map((colour, key) => colourStep(colour, deck.tiles[column][key])));
  const worstChannel = Math.max(...steps.map(step => step.channel)), worstAlpha = Math.max(...steps.map(step => step.alpha));
  ok(worstChannel <= MAX_CHANNEL_STEP && worstAlpha <= MAX_ALPHA_STEP, `deck ${deck.label} changes smoothly between tiles (max ${worstChannel} per channel, ${worstAlpha.toFixed(3)} alpha)`);
  ok(deck.rowsAgree, `deck ${deck.label} uses one palette per column across its rows`);
}
const owner = decks.find(deck => deck.label === '304,124');
ok(owner && owner.west.zone === run('DOWNTOWN'), 'the deck at tile x 304 row 124 starts with the downtown palette');
ok(run('spCityDeckPalettesOfMap() === spCityDeckPalettesOfMap()'), 'deck palettes are computed once per map');
ok(run('spCityDeckTilePalette(0, 0) === null'), 'tiles off the decks have no deck palette');

console.log('2) decks carry no district decorations');
const lanterns = run('JSON.stringify({ all: chinaLanternStrings().length, onDeck: chinaLanternStrings().filter(string => spCityDeckAtPoint(string.x, string.y)).length })');
ok(JSON.parse(lanterns).all > 0 && JSON.parse(lanterns).onDeck === 0, `no lantern string hangs over a deck (${lanterns})`);
ok(decks.find(deck => deck.label.startsWith('311,')).west.zone === run('RESIDENTIAL'), 'the deck at tile x 311 starts in a residential district');
island.recorder.calls.length = 0;
run(`camX = 325 * T - vw / 2; camY = 505 * T - vh / 2; drawSpCityDeckRoads(edges)`);
const strokeStyles = island.recorder.calls.filter(([name]) => name === 'set:strokeStyle').map(([, [value]]) => value);
ok(strokeStyles.length === 3 && !strokeStyles.includes(run('RESIDENTIAL_VERGE_COLOR')), `the residential deck strokes sidewalk, kerb and road only (${strokeStyles.length} layers)`);
const stops = island.recorder.calls.filter(([name]) => name === 'addColorStop').map(([, args]) => args[1]);
ok(stops.includes(run('DISTRICT_PALETTE[RESIDENTIAL].sidewalk')) && stops.length === 4, 'deck sidewalk and road are gradients between the end palettes');
island.recorder.calls.length = 0;
run('paintByDistrict(() => ctx.fill())');
const names = island.recorder.calls.map(([name, args]) => name === 'clip' ? `clip:${args[0]}` : name);
const deckRegion = run('JSON.stringify((region => [region.x - camX, region.y - camY, region.w, region.h])(spCityDeckRegion(spCityBridgeDecks.find(deck => deck.x0 === 311))))');
const clippedRects = island.recorder.calls.slice(0, names.indexOf('clip:evenodd')).filter(([name]) => name === 'rect').map(([, args]) => JSON.stringify(args));
ok(names.indexOf('clip:evenodd') >= 0 && names.indexOf('clip:evenodd') < names.indexOf('fill'), 'district painting clips the decks out first');
ok(clippedRects.includes(deckRegion), 'the clipped-out region is the deck in view');
ok(names.at(-1) === 'restore', 'the deck clip is released after district painting');

console.log('3) the render grid keeps land cells and is cached');
const landCellsChanged = run(`(() => { let changed = 0;
  for (let by = 0; by < DISTRICT_ROWS; by++) for (let bx = 0; bx < DISTRICT_COLS; bx++) {
    if (spCityCellCentreIsLand(bx, by)) changed += renderDistrictAt(bx, by) !== districtAt(bx, by);
  }
  return changed; })()`);
ok(landCellsChanged === 0, 'cells with a land centre keep their world district');
ok(run('renderDistrictAt(-1, 0) === MIXED && renderDistrictAt(DISTRICT_COLS, 0) === MIXED'), 'cells outside the grid stay MIXED');
ok(run('(() => { const before = spCityRenderDistricts; renderDistrictAt(3, 3); return before === spCityRenderDistricts; })()'), 'the render district grid is cached');

console.log('4) other maps keep the world district grid and plain district painting');
ok(runCity(`(() => { for (let y = 0; y < MAP_H; y += 5) for (let x = 0; x < MAP_W; x += 5) if (districtOfTile(x, y) !== districtAt(Math.floor(x / PERIOD), Math.floor(y / PERIOD))) return false; return true; })()`),
  'districtOfTile equals districtAt on a city map');
ok(runCity('spCityRenderDistricts === null'), 'a city map never builds the island render grid');
city.recorder.calls.length = 0;
runCity('paintByDistrict(() => ctx.fill())');
ok(!city.recorder.calls.some(([name, args]) => name === 'clip' && args[0] === 'evenodd') && runCity('spCityDeckPalettes === null'), 'a city map paints districts without deck clipping or deck palettes');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
