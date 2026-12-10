import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const DECK_END_REACH = 2 * 14;

function worldWithPalette(code) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(context);
  vm.runInContext(runtime.BUNDLE, context, { timeout: 30000 });
  for (const file of ['render/render-sp-city-district.js', 'render/render-district-palette.js']) vm.runInContext(readSource(file), context, { filename: file });
  return expression => vm.runInContext(expression, context);
}

const run = worldWithPalette('ISLAND');
const runCity = worldWithPalette('GABC12');

console.log('1) deck tiles near each bridge end use the palette of the land they touch');
const deckEnds = run(`spCityBridgeDecks.flatMap(deck => {
  const row = Math.floor((deck.y0 + deck.y1) / 2);
  const end = (deckTx, step) => {
    let landTx = deckTx + step;
    while (!spCityLandmassAt(landTx, row)) landTx += step;
    const deckTiles = [];
    for (let tx = deckTx; Math.abs(tx - deckTx) < ${DECK_END_REACH} && tx >= deck.x0 && tx <= deck.x1; tx -= step) deckTiles.push(districtOfTile(tx, row));
    return { label: deckTx + ',' + row, landZone: spCityZoneAt(landTx, row), landPalette: districtOfTile(landTx, row), deckTiles };
  };
  return [end(deck.x0, -1), end(deck.x1, 1)];
})`);
ok(deckEnds.length >= 10, `every deck has two ends (${deckEnds.length})`);
for (const end of deckEnds) {
  ok(end.landPalette === end.landZone, `land beside the deck end ${end.label} is painted with its own zone ${end.landZone}`);
  const deckNearEnd = end.deckTiles.slice(0, 8);
  ok(deckNearEnd.every(district => district === end.landZone), `deck end ${end.label} matches the land zone ${end.landZone} (got ${deckNearEnd.join(' ')})`);
}
const owner = deckEnds.find(end => end.label === '304,124');
ok(owner && owner.deckTiles.every(district => district === run('DOWNTOWN')), 'the deck at tile x 304 row 124 keeps the downtown palette into the bay');

console.log('2) the render grid keeps land cells and is cached');
const landCells = run(`(() => { let landCellsChanged = 0;
  for (let by = 0; by < DISTRICT_ROWS; by++) for (let bx = 0; bx < DISTRICT_COLS; bx++) {
    if (spCityCellCentreIsLand(bx, by)) landCellsChanged += renderDistrictAt(bx, by) !== districtAt(bx, by);
  }
  return { landCellsChanged }; })()`);
ok(landCells.landCellsChanged === 0, 'cells with a land centre keep their world district');
ok(run('renderDistrictAt(-1, 0) === MIXED && renderDistrictAt(DISTRICT_COLS, 0) === MIXED'), 'cells outside the grid stay MIXED');
ok(run('(() => { const before = spCityRenderDistricts; renderDistrictAt(3, 3); return before === spCityRenderDistricts; })()'), 'the render district grid is cached');

console.log('3) other maps keep the world district grid');
ok(runCity(`(() => { for (let y = 0; y < MAP_H; y += 5) for (let x = 0; x < MAP_W; x += 5) if (districtOfTile(x, y) !== districtAt(Math.floor(x / PERIOD), Math.floor(y / PERIOD))) return false; return true; })()`),
  'districtOfTile equals districtAt on a city map');
ok(runCity('spCityRenderDistricts === null'), 'a city map never builds the island render grid');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
