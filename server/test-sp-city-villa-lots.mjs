import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE } = runtime;
const OLD_GRID_VILLA_COUNT = 7;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = stubs.makeSimStubs('ISLAND', 900, { setTimeout, clearTimeout, setInterval, clearInterval });
vm.createContext(context);
vm.runInContext(BUNDLE, context, { timeout: 30000 });
const read = expression => vm.runInContext(expression, context);

console.log('--- Coral Key villa lots follow the road blocks');
const lots = read(`(() => {
  const forbidden = new Set([ROAD, SIDEWALK, ALLEY]);
  const lotTiles = lot => {
    const tiles = [];
    for (let y = lot.ya; y <= lot.yb; y++) for (let x = lot.xa; x <= lot.xb; x++) tiles.push(gi(x, y));
    return tiles;
  };
  const owners = new Map();
  let offCoral = 0, onStreet = 0, overlapping = 0;
  spCityVillaLots.forEach((lot, lotIndex) => {
    for (const index of lotTiles(lot)) {
      if (spCityLand[index] !== SP_CITY_LANDMASS.coral) offCoral++;
      if (forbidden.has(grid[index])) onStreet++;
      if (owners.has(index)) overlapping++;
      owners.set(index, lotIndex);
    }
  });
  const villas = bldgs.filter(building => building.lot && building.style === 'villa');
  const villaLots = villas.map(villa => owners.get(gi(villa.x0, villa.y0))), builtLots = new Set(villaLots.filter(lotIndex => lotIndex !== undefined));
  return { lotCount: spCityVillaLots.length, villaCount: villas.length, outsideLots: villaLots.filter(lotIndex => lotIndex === undefined).length, builtLots: builtLots.size, offCoral, onStreet, overlapping };
})()`);
console.log(`  ${lots.villaCount} villas on ${lots.lotCount} lots`);
ok(lots.lotCount > 0 && lots.builtLots / lots.lotCount >= 0.7, `at least 70% of the villa lots get a villa (${lots.builtLots}/${lots.lotCount})`);
ok(lots.villaCount > OLD_GRID_VILLA_COUNT, `more villas than the ${OLD_GRID_VILLA_COUNT} of the old lot grid (${lots.villaCount})`);
ok(lots.outsideLots === 0, `no villa stands outside a lot (${lots.outsideLots})`);
ok(lots.offCoral === 0, `every villa lot lies on Coral Key land (${lots.offCoral} tiles off it)`);
ok(lots.onStreet === 0, `no villa lot covers a road, sidewalk or alley tile (${lots.onStreet} tiles)`);
ok(lots.overlapping === 0, `villa lots do not overlap (${lots.overlapping} shared tiles)`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
