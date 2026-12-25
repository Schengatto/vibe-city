import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const ROOT = path.join(import.meta.dirname, '..');
const readSource = file => fs.readFileSync(path.join(ROOT, 'js', file), 'utf8');

const context = vm.createContext({ TAU: Math.PI * 2, t: key => `<${key}>`, Path2D: class { constructor(glyph) { this.glyph = glyph; } } });
vm.runInContext(readSource('render/map-place-icons.js'), context);
vm.runInContext(readSource('render/map-legend.js'), context);
const places = vm.runInContext('MAP_PLACES', context);
const placeTypes = Object.keys(places);

function recordingCanvas() {
  const centres = [], glyphs = [], radii = [];
  const g = {
    save() { this.fresh = true; }, restore() {}, beginPath() {}, stroke() {}, scale() {},
    translate(x, y) { if (this.fresh) centres.push([x, y]); this.fresh = false; },
    arc(x, y, radius) { radii.push(radius); },
    fill(glyphPath) { if (glyphPath) glyphs.push(glyphPath.glyph); },
  };
  return { g, centres, glyphs, radii };
}

console.log('--- every landmark type has its own icon');
const arenaTypes = [...readSource('arena/arena-def.js').matchAll(/\{ type: '(\w+)',\s+w:/g)].map(match => match[1]);
ok(arenaTypes.length >= 7, 'the landmark definitions are found in the source');
ok([...arenaTypes, 'army', 'mechanic'].every(type => places[type]), 'each landmark type is in MAP_PLACES');
ok(new Set(placeTypes.map(type => places[type].glyph)).size === placeTypes.length, 'no two types share a glyph');
ok(new Set(placeTypes.map(type => places[type].color)).size === placeTypes.length, 'no two types share a colour');

console.log('--- icons are drawn at the centre of the building');
const view = { offsetX: 10, offsetY: 20, tilePixels: 2, mapPixels: 600, pixelRatio: 1 };
const drawn = recordingCanvas();
context.drawMapPlaceIcons(drawn.g, [{ type: 'police', x0: 4, y0: 6, x1: 9, y1: 9 }, { type: 'unknown', x0: 0, y0: 0, x1: 1, y1: 1 }, { type: 'fire', x0: 40, y0: 0, x1: 41, y1: 1 }], view);
ok(JSON.stringify(drawn.centres) === '[[24,36],[92,22]]', 'icons sit on the building centres and unknown types are skipped');
ok(drawn.glyphs.join('|') === [places.police.glyph, places.fire.glyph].join('|'), 'each building gets the glyph of its type');
ok(drawn.radii.every(radius => radius === 600 * 0.032 / 2), 'the icon size follows the map size');

console.log('--- close icons are moved apart');
const cluster = [{ x: 100, y: 100 }, { x: 107, y: 100 }, { x: 100, y: 108 }, { x: 100, y: 100 }, { x: 300, y: 300 }];
context.spreadMapIcons(cluster, 16);
const gaps = cluster.flatMap((first, index) => cluster.slice(index + 1).map(second => Math.hypot(first.x - second.x, first.y - second.y)));
ok(Math.min(...gaps) > 15.5, 'no two icons cover each other, not even on the same spot');
ok(cluster[4].x === 300 && cluster[4].y === 300, 'an isolated icon stays on its building');
ok(cluster.slice(0, 4).every(icon => Math.hypot(icon.x - 100, icon.y - 100) < 32), 'moved icons stay next to their building');

console.log('--- the icon size stays readable');
ok(context.mapIconSize(200, 1) === 15, 'small maps keep the minimum size');
ok(context.mapIconSize(4000, 1) === 26, 'big maps stop at the maximum size');
ok(context.mapIconSize(200, 2) === 30, 'the limits follow the pixel ratio');

console.log('--- the legend lists only the types of this city');
const legendEl = { innerHTML: '' };
context.renderMapLegend(legendEl, [{ type: 'mechanic' }, { type: 'police' }, { type: 'police' }]);
ok((legendEl.innerHTML.match(/<li>/g) || []).length === 2, 'one line per type');
ok(legendEl.innerHTML.indexOf('<map.police>') < legendEl.innerHTML.indexOf('<map.mechanic>'), 'lines follow the MAP_PLACES order');
ok(legendEl.innerHTML.includes(places.mechanic.glyph) && !legendEl.innerHTML.includes(places.bank.glyph), 'the legend draws the same glyphs as the map');
context.renderMapLegend(legendEl, []);
ok(legendEl.innerHTML === '', 'a city without service buildings has an empty legend');

console.log('--- the map leaves room for the legend');
const area = (stacked) => JSON.stringify(context.mapAreaBesideLegend(800, 600, { stacked, width: 140, height: 90, gap: 12 }));
ok(area(false) === '{"width":648,"height":600}', 'side by side the legend takes width');
ok(area(true) === '{"width":800,"height":498}', 'stacked the legend takes height');

console.log('--- wiring');
const minimapSource = readSource('render/render-minimap.js');
ok(/if \(el === miniFull\) drawMapPlaceIcons\(/.test(minimapSource), 'icons are drawn only on the full-screen map');
ok(minimapSource.indexOf('drawMapPlaceIcons(') < minimapSource.indexOf('dot(player.x'), 'icons stay under the moving dots');
ok(minimapSource.indexOf("p.role === 'soldier'") < minimapSource.indexOf('drawMapPlaceIcons('), 'the garrison dots stay under the base icon');
ok(minimapSource.indexOf("classList.remove('hidden')") < minimapSource.indexOf('  sizeMapFull();\n  if (mfctx)'.replace(/\n/g, minimapSource.includes('\r\n') ? '\r\n' : '\n')), 'the map is sized after the legend becomes measurable');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scriptAt = file => html.indexOf(`src="js/${file}"`);
ok(scriptAt('render/map-place-icons.js') > 0 && scriptAt('render/map-legend.js') < scriptAt('render/render-minimap.js') && scriptAt('render/map-place-icons.js') < scriptAt('render/map-legend.js'), 'icon scripts load before the minimap');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
