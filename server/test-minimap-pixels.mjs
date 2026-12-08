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
const colorOf = tile => palette[tile];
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
