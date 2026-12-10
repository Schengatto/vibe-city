import fs from 'node:fs';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE } = runtime;
const readSource = path => fs.readFileSync(new URL(`../js/${path}`, import.meta.url), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const island = stubs.makeSimStubs('ISLAND', 900, { setTimeout, clearTimeout, setInterval, clearInterval });
vm.createContext(island);
vm.runInContext(BUNDLE, island, { timeout: 30000 });
vm.runInContext('globalThis.smoothNoise = () => 0.5; globalThis.registerCanvasCacheReset = () => {};', island);
vm.runInContext(`globalThis.Image = class { };
  const seaContext = { createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }), putImageData: image => { globalThis.preparedSeaImage = image; } };
  document.createElement = () => ({ getContext: () => seaContext });`, island);
vm.runInContext(readSource('render/render-sp-city-shore.js') + '\n' + readSource('render/render-sp-city-sea.js'), island);
const read = expression => vm.runInContext(expression, island);

console.log('sea render prepared at load');
ok(read('spCitySeaState.canvas !== null && spCityShoreSums !== null'), 'sea canvas and shore sums are built when the render scripts load');
ok(read('spCitySeaState.sandRequested'), 'sand texture starts loading when the render scripts load');
ok(read('preparedSeaImage.data[3] === 255 && preparedSeaImage.data[preparedSeaImage.data.length - 1] === 255'), 'sea pixels are written opaque into the image buffer');

const MAP_W = read('MAP_W'), MAP_H = read('MAP_H'), SAND = read('SAND'), WATER = read('WATER');
const grid = read('grid'), land = read('spCityLand'), LANDMASS = read('SP_CITY_LANDMASS');
const depth = read('spCityShoreDepth'), seaDistance = read('spCitySeaDistance'), props = read('spCityBeachProps');
const CAP = read('SP_CITY_SHORE_DEPTH_CAP');
const index = (x, y) => y * MAP_W + x;
const isLand = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && land[index(x, y)] > 0;

console.log('beach width');
const widths = [];
for (let y = 0; y < MAP_H; y++) {
  let width = 0;
  for (let x = 0; x < MAP_W; x++) if (land[index(x, y)] === LANDMASS.beach) width++;
  if (width) widths.push(width);
}
const sortedWidths = [...widths].sort((a, b) => a - b), medianWidth = sortedWidths[sortedWidths.length >> 1];
ok(widths.length > 300, `beach spans many rows (${widths.length})`);
ok(medianWidth >= 15 && medianWidth <= 20, `median beach width per row is 15-20 (${medianWidth})`);
ok(sortedWidths[0] >= 8, `no beach row is under 8 tiles (min ${sortedWidths[0]})`);

console.log('shore depth');
ok(depth.constructor.name === 'Uint8Array' && depth.length === MAP_W * MAP_H, 'spCityShoreDepth is a full-map Uint8Array');
const bruteDepth = (x, y) => {
  for (let reach = 1; reach < CAP; reach++) {
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === reach && isLand(x + dx, y + dy)) return reach;
    }
  }
  return CAP;
};
let landNonZero = 0, besideLand = 0, besideLandWrong = 0, sampled = 0, mismatched = 0;
for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
  const value = depth[index(x, y)];
  if (isLand(x, y)) { if (value !== 0) landNonZero++; continue; }
  const touchesLand = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isLand(x + dx, y + dy));
  if (touchesLand) { besideLand++; if (value !== 1) besideLandWrong++; }
  if ((x * 7 + y * 13) % 29 !== 0) continue;
  sampled++;
  if (bruteDepth(x, y) !== value) mismatched++;
}
ok(landNonZero === 0, `depth is 0 on every land tile (${landNonZero} wrong)`);
ok(besideLand > 1000 && besideLandWrong === 0, `depth is 1 on sea beside land (${besideLand} tiles, ${besideLandWrong} wrong)`);
ok(depth[index(730, 400)] === CAP && depth[index(360, 880)] === CAP, `depth is ${CAP} far out at sea`);
ok(depth.reduce((top, value) => Math.max(top, value), 0) === CAP, `depth is capped at ${CAP}`);
ok(sampled > 5000 && mismatched === 0, `depth matches brute-force Chebyshev distance (${sampled} samples, ${mismatched} off)`);
const deckTiles = [];
for (let i = 0; i < grid.length; i++) if (!land[i] && grid[i] !== WATER) deckTiles.push(i);
ok(deckTiles.length > 1000 && deckTiles.every(i => depth[i] > 0), `bridge decks are not land for depth (${deckTiles.length} deck tiles)`);
ok(deckTiles.some(i => depth[i] === CAP), 'mid-span deck tiles read open-sea depth');

console.log('beach props');
const byKind = {};
for (const prop of props) byKind[prop.kind] = (byKind[prop.kind] || 0) + 1;
let beachSand = 0;
for (let i = 0; i < grid.length; i++) if (land[i] === LANDMASS.beach && grid[i] === SAND) beachSand++;
const offBeachSand = props.filter(prop => land[index(prop.x, prop.y)] !== LANDMASS.beach || grid[index(prop.x, prop.y)] !== SAND);
ok(byKind.palm > 50, `palms stand on the beach (${byKind.palm})`);
ok(offBeachSand.length === 0, `every palm, umbrella and towel stands on beach SAND (${offBeachSand.length} off)`);
const BUILDING = read('BUILDING'), ROAD = read('ROAD'), bldgIdx = read('bldgIdx'), NO_BLDG = read('NO_BLDG');
const crowdedPalms = props.filter(prop => prop.kind === 'palm' && [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => {
  const i = index(prop.x + dx, prop.y + dy);
  return grid[i] === BUILDING || grid[i] === ROAD || bldgIdx[i] !== NO_BLDG;
})));
ok(crowdedPalms.length === 0, `no palm grazes a building or road (${crowdedPalms.length} crowded)`);
ok(props.every(prop => seaDistance[index(prop.x, prop.y)] >= 3), 'props keep off the waterline');
const leisureDensity = ((byKind.umbrella || 0) + (byKind.towel || 0)) / beachSand;
ok(leisureDensity > 0.01 && leisureDensity < 0.1, `umbrellas and towels are sparse clusters (${(leisureDensity * 100).toFixed(1)}% of ${beachSand} sand tiles)`);
const golfSand = grid.filter((tile, i) => tile === SAND && land[i] === LANDMASS.golf).length;
ok(golfSand > 0 && props.every(prop => land[index(prop.x, prop.y)] !== LANDMASS.golf), `golf bunkers carry no beach props (${golfSand} bunker tiles)`);

console.log('sea tint and coast corners');
const depthSums = read('spCitySummedArea(index => spCityShoreDepth[index])');
island.depthSums = depthSums;
const brightness = (x, y) => read(`(() => { const pixel = new Uint8ClampedArray(4); spCityWriteSeaPixel(pixel, 0, ${x}, ${y}, depthSums); return pixel[0] + pixel[1] + pixel[2]; })()`);
const shallowSea = [];
for (let y = 100; y < 800 && shallowSea.length < 40; y += 17) {
  const x = [...Array(MAP_W).keys()].reverse().find(column => isLand(column, y));
  if (x !== undefined && x < MAP_W - 8) shallowSea.push([x + 1, y]);
}
ok(shallowSea.length > 20 && shallowSea.every(([x, y]) => brightness(x, y) > brightness(x + 5, y) + 20 && brightness(x + 5, y) > brightness(MAP_W - 3, y)),
  `sea tint grows lighter toward the shore (${shallowSea.length} east-coast rows)`);
const field = (x, y) => read(`spCityShoreField(${x}, ${y})`);
let convex = 0, convexCut = 0, concave = 0, concaveFilled = 0;
for (let y = 2; y < MAP_H - 3; y += 1) for (let x = 2; x < MAP_W - 3; x++) {
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const vertex = [x + (sx > 0 ? 1 : 0), y + (sy > 0 ? 1 : 0)];
    const others = [isLand(x + sx, y), isLand(x, y + sy), isLand(x + sx, y + sy)];
    if (isLand(x, y) && others.every(value => !value)) { convex++; if (field(...vertex) < 0.5) convexCut++; }
    if (!isLand(x, y) && others.every(Boolean)) { concave++; if (field(...vertex) >= 0.5) concaveFilled++; }
  }
}
ok(convex > 100 && convexCut / convex >= 0.95, `convex coast corners are rounded off (${convexCut}/${convex})`);
ok(concave > 100 && concaveFilled / concave >= 0.9, `concave coast corners are filled in (${concaveFilled}/${concave})`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
