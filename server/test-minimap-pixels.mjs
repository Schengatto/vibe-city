import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const JS_DIR = path.join(import.meta.dirname, '..', 'js');
const readSource = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');

const context = vm.createContext({ Uint8ClampedArray });
vm.runInContext(readSource('render/minimap-pixels.js'), context);

const palette = [0x000000, 0x0a141e, 0x28323c, 0x46505a];
const channelsOf = rgb => [rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255];
const colorOf = (tile, tileX, tileY) => palette[tile];
const channelsAt = (pixels, x, y) => Array.from(pixels.data.slice((y * pixels.w + x) * 4, (y * pixels.w + x) * 4 + 4));

console.log('--- minimap pixel equals the tile colour');
const grid = Uint8Array.from([0, 1, 2, 3, 3, 2, 1, 0, 1, 1, 2, 2]);
const full = context.minimapPixels(grid, 4, 3, 1, colorOf);
ok(full.w === 4 && full.h === 3, 'step 1 keeps the map size');
ok(full.data.length === 4 * 3 * 4, 'buffer holds four channels per pixel');
let allMatch = true;
for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) {
  const [r, g, b] = channelsOf(palette[grid[y * 4 + x]]);
  if (channelsAt(full, x, y).join() !== [r, g, b, 255].join()) allMatch = false;
}
ok(allMatch, 'every pixel is the opaque colour of its tile');

console.log('--- step 2 samples the block top-left tile');
const half = context.minimapPixels(grid, 4, 3, 2, colorOf);
ok(half.w === 2 && half.h === 2, 'step 2 rounds the size up');
ok(channelsAt(half, 0, 0).join() === [0, 0, 0, 255].join(), 'block (0,0) takes tile (0,0)');
ok(channelsAt(half, 1, 0).join() === [40, 50, 60, 255].join(), 'block (1,0) takes tile (2,0)');
ok(channelsAt(half, 0, 1).join() === [10, 20, 30, 255].join(), 'block (0,1) takes tile (0,2)');
ok(channelsAt(half, 1, 1).join() === [40, 50, 60, 255].join(), 'block (1,1) takes tile (2,2)');

console.log('--- render-minimap colours against the real district palette');
const layoutSource = readSource('world/city-layout.js');
const declaration = pattern => layoutSource.match(pattern)[0];
const MAP_WIDTH = 84, MAP_HEIGHT = 2;
const bakedImages = [];
const canvasStub = { width: 0, height: 0, addEventListener() {}, getContext: () => new Proxy({ putImageData: (image, x, y) => bakedImages.push(image) }, { get: (target, name) => target[name] ?? (() => {}) }) };
const minimapContext = vm.createContext({
  Uint8ClampedArray, Object, Map, Math, parseInt,
  document: { createElement: () => canvasStub, getElementById: () => null },
  ImageData: class { constructor(data, w, h) { this.data = data; this.w = w; this.h = h; } },
  addEventListener() {}, registerCanvasCacheReset() {},
  MAP_W: MAP_WIDTH, MAP_H: MAP_HEIGHT, T: 32, IS_ISLAND: false, landmarks: [], RAIL_ENABLED: true, RAIL_LOOP_LEN: 0, railPointAt: () => ({ x: 0, y: 0 }),
  districtAt: (blockX, blockY) => blockX, activeRaceMap: () => null,
});
vm.runInContext(declaration(/const PERIOD = \d+;/), minimapContext);
vm.runInContext(declaration(/const MIXED = 0[^;]*;/), minimapContext);
vm.runInContext(declaration(/const ROAD = 0[^;]*;/), minimapContext);
vm.runInContext('const gi = (x, y) => y * MAP_W + x;', minimapContext);
const tileGrid = new Uint8Array(MAP_WIDTH * MAP_HEIGHT);
for (let x = 0; x < MAP_WIDTH; x++) { tileGrid[x] = x % 11; tileGrid[MAP_WIDTH + x] = 2; }
minimapContext.grid = tileGrid;
vm.runInContext(readSource('render/render-district-palette.js'), minimapContext);
vm.runInContext(readSource('render/minimap-pixels.js'), minimapContext);
let loadError = null;
try { vm.runInContext(readSource('render/render-minimap.js'), minimapContext); } catch (error) { loadError = error; }
ok(loadError === null, 'render-minimap.js evaluates at load ' + (loadError ? loadError.message : ''));
const OLD_TILE_COLOURS = { 0: '#3a3d45', 1: '#8a9098', 3: '#3f8a3a', 4: '#3f8a3a', 5: '#2f6b9e', 6: '#2b2d33', 7: '#79807a', 8: '#d8c48a', 9: '#9a958a', 10: '#b8642e' };
const baked = bakedImages[0];
ok(baked && baked.w === MAP_WIDTH && baked.h === MAP_HEIGHT, 'bake paints one full-size image');
const hexAt = (x, y) => '#' + Array.from(baked.data.slice((y * MAP_WIDTH + x) * 4, (y * MAP_WIDTH + x) * 4 + 3)).map(channel => channel.toString(16).padStart(2, '0')).join('');
const paletteHex = district => vm.runInContext(`DISTRICT_PALETTE[${district}].minimap`, minimapContext);
let tilesMatch = true;
for (let x = 0; x < MAP_WIDTH && baked; x++) {
  const tile = x % 11;
  if (tile !== 2 && hexAt(x, 0) !== OLD_TILE_COLOURS[tile]) tilesMatch = false;
}
ok(tilesMatch, 'every non-building tile id keeps its old colour');
let districtsMatch = true;
for (let district = 0; district < 6 && baked; district++) {
  if (hexAt(district * 14, 1) !== paletteHex(district)) districtsMatch = false;
}
ok(districtsMatch, 'building tiles take the minimap colour of all six districts');
const DISTRICT_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
ok(DISTRICT_IDS.every(district => /^#[0-9a-f]{6}$/i.test(paletteHex(district))), 'DISTRICT_PALETTE has a minimap hex for every district id 0..8');

console.log('--- Greater Libre City minimap size');
const cityMapPixels = context.minimapPixels(new Uint8Array(736 * 896), 736, 896, 2, () => 0x2f6b9e);
ok(cityMapPixels.w === 368 && cityMapPixels.h === 448, '736x896 at step 2 gives a 368x448 minimap');
ok(channelsAt(cityMapPixels, 367, 447).join() === [0x2f, 0x6b, 0x9e, 255].join(), 'last block of the sea map is opaque sea colour');

console.log('--- wide indices');
const jsFiles = dir => fs.readdirSync(path.join(JS_DIR, dir)).filter(name => name.endsWith('.js')).map(name => path.join(dir, name));
const allFiles = fs.readdirSync(JS_DIR, { withFileTypes: true }).filter(entry => entry.isDirectory()).flatMap(entry => jsFiles(entry.name));
const offenders = allFiles.filter(file => readSource(file).split('\n').some(line => line.includes('bldgIdx') && line.includes('65535')));
ok(offenders.length === 0, 'no literal 65535 next to bldgIdx in js/ ' + offenders.join(','));
const buildings = readSource('world/city-buildings.js');
ok(/const NO_BLDG = 0xFFFFFFFF;/.test(buildings), 'NO_BLDG sentinel is defined');
ok(/bldgIdx = new Uint32Array/.test(buildings), 'bldgIdx is a Uint32Array');
ok(/LOTX = new Uint16Array\(MAP_W\), LOTY = new Uint16Array\(MAP_H\)/.test(readSource('world/city-layout.js')), 'lot indices are Uint16Array');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
