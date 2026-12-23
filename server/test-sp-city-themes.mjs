import fs from 'node:fs';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = stubs.makeSimStubs('ISLAND', 900, { setTimeout, clearTimeout, setInterval, clearInterval });
vm.createContext(context);
vm.runInContext(BUNDLE, context, { timeout: 30000 });
const read = expression => vm.runInContext(expression, context);

console.log('--- constants');
ok(read('HOTEL_KIND') === 4 && read('VILLA_KIND') === 5, 'HOTEL_KIND is 4 and VILLA_KIND is 5');
ok(read('DISTRICT_KINDS[HOTEL] === HOTEL_KIND && DISTRICT_KINDS[VILLA] === VILLA_KIND && DISTRICT_KINDS[GOLF_COURSE] === -1'), 'districts map to the new kinds');
ok(read('Array.isArray(HOTEL_COLORS) && HOTEL_COLORS.length >= 6'), 'HOTEL_COLORS is a palette');

console.log('--- golf');
const golf = read(`(() => {
  const counts = { total: 0, [WATER]: 0, [SAND]: 0, [TREE]: 0, [GRASS]: 0, [BUILDING]: 0 };
  for (let index = 0; index < grid.length; index++) {
    if (spCityLand[index] !== SP_CITY_LANDMASS.golf) continue;
    counts.total++;
    if (counts[grid[index]] !== undefined) counts[grid[index]]++;
  }
  return { counts, water: WATER, sand: SAND, tree: TREE, grass: GRASS, building: BUILDING };
})()`);
const share = tile => golf.counts[tile] / golf.counts.total;
ok(golf.counts.total > 5000, `golf land exists (${golf.counts.total} tiles)`);
ok(golf.counts[golf.building] === 0, 'no BUILDING tile on golf land');
ok(share(golf.water) >= 0.03 && share(golf.water) <= 0.10, `golf WATER share ${(share(golf.water) * 100).toFixed(1)}% is 3 to 10%`);
ok(share(golf.tree) >= 0.02 && share(golf.tree) <= 0.05, `golf TREE share ${(share(golf.tree) * 100).toFixed(1)}% is 2 to 5%`);
ok(share(golf.sand) > 0.01 && share(golf.grass) > 0.5, `golf has bunkers (${(share(golf.sand) * 100).toFixed(1)}%) and mostly fairway`);
ok(read('spCityGolfTile(100, 200) === spCityGolfTile(100, 200)'), 'spCityGolfTile is deterministic');
const bridgeCrossing = read(`(() => {
  let crossed = 0, broken = 0;
  for (const j of spCityBridgeRows) {
    const ty = Math.floor(rowY[j] / T);
    for (let tx = 0; tx < MAP_W; tx++) {
      if (spCityLandmassAt(tx, ty) !== SP_CITY_LANDMASS.golf) continue;
      crossed++;
      if (grid[ty * MAP_W + tx] !== ROAD) broken++;
    }
  }
  return { crossed, broken };
})()`);
ok(bridgeCrossing.crossed > 20, `a bridge row crosses golf (${bridgeCrossing.crossed} tiles)`);
ok(bridgeCrossing.broken === 0, `the bridge-row road crosses golf unbroken (${bridgeCrossing.broken} broken tiles)`);

console.log('--- hotels');
const hotels = read(`(() => {
  const inHotel = bldgs.filter(b => b.district === HOTEL);
  return {
    count: inHotel.length,
    wrongKind: inHotel.filter(b => b.kind !== HOTEL_KIND).length,
    wrongColour: inHotel.filter(b => !HOTEL_COLORS.includes(b.col)).length,
    wrongStyle: inHotel.filter(b => b.style !== 'hotel').length,
    lifts: [...new Set(inHotel.map(b => b.lift))].sort((a, b) => a - b),
  };
})()`);
ok(hotels.count > 100, `hotel buildings exist (${hotels.count})`);
ok(hotels.wrongKind === 0, 'every building in a HOTEL district has kind HOTEL_KIND');
ok(hotels.wrongColour === 0, 'every hotel colour is in HOTEL_COLORS');
ok(hotels.wrongStyle === 0 && hotels.lifts[hotels.lifts.length - 1] <= 24, `hotels are low and mid rise (lifts ${hotels.lifts.join(',')})`);

console.log('--- villas');
const villas = read(`(() => {
  const area = rect => (rect.x1 - rect.x0 + 1) * (rect.y1 - rect.y0 + 1);
  const meanSegment = lots => lots.length / new Set(lots).size;
  const residentialLotArea = meanSegment(Array.from(LOTX)) * meanSegment(Array.from(LOTY));
  const coral = bldgs.filter(b => spCityLandmassAt((b.x0 + b.x1) >> 1, (b.y0 + b.y1) >> 1) === SP_CITY_LANDMASS.coral);
  return {
    count: coral.length,
    residentialLotArea,
    wrongKind: coral.filter(b => b.kind !== VILLA_KIND || b.style !== 'villa' || b.district !== VILLA).length,
    noLot: coral.filter(b => !b.lot).length,
    worstShare: Math.max(...coral.map(b => area(b) / area(b.lot))),
    smallestLot: Math.min(...coral.map(b => area(b.lot))),
    outsideLot: coral.filter(b => b.x0 < b.lot.x0 || b.y0 < b.lot.y0 || b.x1 > b.lot.x1 || b.y1 > b.lot.y1).length,
    sharedLots: coral.length - new Set(coral.map(b => b.lot.x0 + ',' + b.lot.y0)).size,
    colours: coral.filter(b => !VILLA_COLORS.includes(b.col)).length,
  };
})()`);
ok(villas.count >= 4 && villas.count <= 30, `Coral has 4 to 30 buildings (${villas.count})`);
ok(villas.wrongKind === 0 && villas.noLot === 0, 'every Coral building is a villa with a lot');
ok(villas.worstShare <= 0.4, `each footprint is at most 40% of its lot (worst ${(villas.worstShare * 100).toFixed(0)}%)`);
ok(villas.smallestLot >= 3 * villas.residentialLotArea, `lots are at least 3x a residential lot (${villas.smallestLot} vs ${villas.residentialLotArea.toFixed(1)})`);
ok(villas.outsideLot === 0 && villas.sharedLots === 0, 'one house per lot, inside its lot');
ok(villas.colours === 0, 'villa colours come from VILLA_COLORS');
const lawn = read(`(() => {
  let hedgeTiles = 0, poolTiles = 0, coralWaterTiles = 0;
  for (const b of bldgs) {
    if (!b.lot) continue;
    for (let y = b.lot.y0; y <= b.lot.y1; y++) for (let x = b.lot.x0; x <= b.lot.x1; x++) {
      if (spCityVillaLawnGrid[gi(x, y)] === SP_CITY_HEDGE) hedgeTiles++;
      if (spCityVillaLawnGrid[gi(x, y)] === SP_CITY_POOL) poolTiles++;
      if (spCityLand[gi(x, y)] === SP_CITY_LANDMASS.coral && grid[gi(x, y)] === WATER) coralWaterTiles++;
    }
  }
  return { hedgeTiles, poolTiles, coralWaterTiles };
})()`);
ok(lawn.hedgeTiles > 0 && lawn.poolTiles > 0, `villa lots have hedges (${lawn.hedgeTiles}) and drawn pools (${lawn.poolTiles})`);
ok(lawn.coralWaterTiles === 0, `no Coral villa lot tile is water terrain (${lawn.coralWaterTiles})`);
const markedTrees = read(`(() => {
  let trees = 0;
  for (let index = 0; index < grid.length; index++) {
    const lawn = spCityVillaLawnGrid[index];
    if ((lawn === SP_CITY_POOL || lawn === SP_CITY_HEDGE) && grid[index] === TREE) trees++;
  }
  return trees;
})()`);
ok(markedTrees === 0, `no pool or hedge tile is a tree (${markedTrees})`);
const pools = read(`(() => {
  const report = { count: 0, undersized: 0, notRectangle: 0, besideHouse: 0, onHedge: 0, sizes: [] };
  const steps = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (const b of bldgs) {
    if (!b.lot) continue;
    const tiles = [];
    for (let y = b.lot.y0; y <= b.lot.y1; y++) for (let x = b.lot.x0; x <= b.lot.x1; x++) if (spCityVillaLawnGrid[gi(x, y)] === SP_CITY_POOL) tiles.push([x, y]);
    if (!tiles.length) continue;
    report.count++;
    const xs = tiles.map(([x]) => x), ys = tiles.map(([, y]) => y);
    const width = Math.max(...xs) - Math.min(...xs) + 1, height = Math.max(...ys) - Math.min(...ys) + 1;
    report.sizes.push(width + 'x' + height);
    if (Math.min(width, height) < 2 || Math.max(width, height) < 3) report.undersized++;
    if (width * height !== tiles.length) report.notRectangle++;
    report.besideHouse += tiles.filter(([x, y]) => steps.some(([dx, dy]) => grid[gi(x + dx, y + dy)] === BUILDING)).length;
    report.onHedge += tiles.filter(([x, y]) => x <= b.lot.x0 || x >= b.lot.x1 || y <= b.lot.y0 || y >= b.lot.y1).length;
  }
  return report;
})()`);
ok(pools.count > 0 && pools.undersized === 0 && pools.notRectangle === 0, `every villa pool is one rectangle of at least 2x3 tiles (${pools.sizes.join(', ')})`);
ok(pools.besideHouse === 0, `no pool tile touches a building (${pools.besideHouse})`);
ok(pools.onHedge === 0, `every pool tile lies inside its lot hedge (${pools.onHedge})`);
const lotNumbers = read(`bldgs.filter(b => b.lot).map(b => {
  const numbers = new Set();
  for (let y = b.lot.y0; y <= b.lot.y1; y++) for (let x = b.lot.x0; x <= b.lot.x1; x++) numbers.add(spCityVillaLotGrid[gi(x, y)]);
  return numbers.size === 1 ? [...numbers][0] : -1;
})`);
ok(lotNumbers.every(number => number > 0) && new Set(lotNumbers).size === lotNumbers.length, 'each villa lot carries its own lot number');

const hotelGrounds = read(`(() => {
  const segmentAround = (segments, value) => segments.find(([from, to]) => value >= from && value <= to);
  const rowSegments = lotSegments(LOTY), columnSegments = lotSegments(LOTX);
  let treeTiles = 0, courtTiles = 0, bareTreeSlots = 0;
  for (const b of bldgs) {
    if (b.kind !== HOTEL_KIND) continue;
    const [ya, yb] = segmentAround(rowSegments, b.y0), [xa, xb] = segmentAround(columnSegments, b.x0);
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      if (blockKind(Math.floor(x / PERIOD), Math.floor(y / PERIOD)) !== HOTEL_KIND) continue;
      const treeSlot = hash2(x + 21, y + 33) % 6 === 0;
      if (grid[gi(x, y)] === TREE && treeSlot) treeTiles++;
      if (grid[gi(x, y)] === COURT) courtTiles++;
      if (grid[gi(x, y)] === COURT && treeSlot) bareTreeSlots++;
    }
  }
  return { treeTiles, courtTiles, bareTreeSlots };
})()`);
ok(hotelGrounds.treeTiles > 0 && hotelGrounds.courtTiles > 0 && hotelGrounds.bareTreeSlots === 0, `hotel lot tree slots are all trees (${hotelGrounds.treeTiles} trees, ${hotelGrounds.bareTreeSlots} bare slots, ${hotelGrounds.courtTiles} courts)`);

console.log('--- villa pools and hedges keep pedestrians out');
const villaWalk = read(`(() => {
  const walkers = [];
  const aimFrom = (startX, startY, targetX, targetY) => {
    const ped = makePed((startX + 0.5) * T, (startY + 0.5) * T, 'civ');
    const dx = targetX - startX, dy = targetY - startY, length = Math.hypot(dx, dy);
    Object.assign(ped, { dir: { x: dx / length, y: dy / length }, speed: 1.5, thinkCd: 1e9, startedOutside: !spCityVillaLawnGrid[gi(startX, startY)] });
    walkers.push(ped);
  };
  const steps = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let y = 2; y < MAP_H - 2; y++) for (let x = 2; x < MAP_W - 2; x++) {
    const lawn = spCityVillaLawnGrid[gi(x, y)], street = grid[gi(x, y)] === SIDEWALK && !lawn;
    for (const [dx, dy] of steps) {
      if (lawn === SP_CITY_LAWN && spCityVillaLawnGrid[gi(x + 2 * dx, y + 2 * dy)] === SP_CITY_POOL) aimFrom(x, y, x + 2 * dx, y + 2 * dy);
      if (street && spCityVillaLawnGrid[gi(x + dx, y + dy)] === SP_CITY_HEDGE) aimFrom(x, y, x + 3 * dx, y + 3 * dy);
    }
  }
  let poolSteps = 0, gardenEntries = 0;
  for (let frame = 0; frame < 240; frame++) for (const ped of walkers) {
    updatePed(ped);
    const lawn = spCityVillaLawnGrid[gi(Math.floor(ped.x / T), Math.floor(ped.y / T))];
    if (lawn === SP_CITY_POOL) poolSteps++;
    if (ped.startedOutside && lawn) gardenEntries++;
  }
  return { walkers: walkers.length, outside: walkers.filter(ped => ped.startedOutside).length, poolSteps, gardenEntries };
})()`);
ok(villaWalk.walkers >= 40 && villaWalk.outside >= 10, `pedestrians aimed at pools and hedges (${villaWalk.walkers}, ${villaWalk.outside} from the street)`);
ok(villaWalk.poolSteps === 0, `no pedestrian steps into a villa pool (${villaWalk.poolSteps} steps)`);
ok(villaWalk.gardenEntries === 0, `no pedestrian crosses a villa hedge from the street (${villaWalk.gardenEntries} steps)`);

console.log('--- villa lots are clipped out of the street layer');
for (const file of ['render-sp-city-district', 'render-district-palette', 'render-tiles', 'render-trees', 'render-sp-city-ground-field', 'render-villa-lawn']) {
  vm.runInContext(fs.readFileSync(new URL(`../js/render/${file}.js`, import.meta.url), 'utf8'), context);
}
const streetClip = read(`(() => {
  let lotTiles = 0, lotTilesPainted = 0, streetTilesClipped = 0;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const clipped = spCityStreetLayerClipsOut(x, y), tile = grid[gi(x, y)];
    if (spCityVillaLotGrid[gi(x, y)]) { lotTiles++; if (!clipped) lotTilesPainted++; }
    if ((tile === SIDEWALK || tile === ROAD) && clipped) streetTilesClipped++;
  }
  return { lotTiles, lotTilesPainted, streetTilesClipped };
})()`);
ok(streetClip.lotTiles > 0 && streetClip.lotTilesPainted === 0, `the sidewalk band never paints over a villa lot (${streetClip.lotTilesPainted}/${streetClip.lotTiles} lot tiles exposed)`);
ok(streetClip.streetTilesClipped === 0, `sidewalks and roads stay in the street layer (${streetClip.streetTilesClipped} clipped)`);
ok(fs.readFileSync(new URL('../js/render/render-street-layer.js', import.meta.url), 'utf8').includes('clipOutTiles(IS_ISLAND ? spCityStreetLayerClipsOut : solidTile)'), 'the street layer clips villa lots on the island only');

console.log('--- other districts');
const othersUnthemed = read(`bldgs.filter(b => b.district !== HOTEL && b.district !== VILLA && (b.kind === HOTEL_KIND || b.kind === VILLA_KIND)).length`);
ok(othersUnthemed === 0, 'hotel and villa kinds appear only in their districts');
for (const code of ['PABC12', 'GABC12']) {
  const city = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(city);
  vm.runInContext(BUNDLE, city, { timeout: 30000 });
  ok(vm.runInContext('bldgs.every(b => b.kind <= CHINA_KIND && !b.lot)', city), `${code} has no hotel, villa or lot data`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
