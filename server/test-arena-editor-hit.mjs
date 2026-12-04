import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = name => fs.readFileSync(path.join(rootDir, name), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext({});
vm.runInContext(readSource('js/arena/arena-editor-hit.js'), context, { filename: 'js/arena/arena-editor-hit.js' });
const run = (expression, bindings = {}) => { Object.assign(context, bindings); return vm.runInContext(expression, context); };
const plain = value => JSON.parse(JSON.stringify(value));
const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);
const near = (actual, expected) => Math.abs(actual - expected) < 1e-9;

const SPACING = 24;
function buildPayload(nx, ny, { extraNodes = 0, jitter = 0 } = {}) {
  const nodes = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) nodes.push([12 + SPACING * i + jitter * ((i * 7 + j * 3) % 3 - 1), 12 + SPACING * j + jitter * ((i * 5 + j * 11) % 3 - 1), true]);
  for (let extra = 0; extra < extraNodes; extra++) nodes.push([60, -5 - extra, true]);
  const width = Math.ceil(nx * SPACING / 14) * 14;
  return { w: width, h: Math.ceil(ny * SPACING / 14) * 14, nodes, edges: [], cols: width / 14, rows: Math.ceil(ny * SPACING / 14), landmarks: [] };
}
const hit = (payload, nx, tx, ty, tool) => plain(run('arenaEditorHit(payload, nx, tx, ty, tool)', { payload, nx, tx, ty, tool }));

console.log('view');
const fit = plain(run('arenaEditorViewFit(100, 50, 400, 400)'));
ok(near(fit.scale, 4) && near(fit.ox, 0) && near(fit.oy, 100), 'fit centres map');
const zoomed = plain(run('arenaEditorViewZoom(view, 2, 150, 120)', { view: fit }));
const before = plain(run('arenaEditorScreenToTile(view, 150, 120)', { view: fit }));
const after = plain(run('arenaEditorScreenToTile(view, 150, 120)', { view: zoomed }));
ok(near(zoomed.scale, 8) && near(before.tx, after.tx) && near(before.ty, after.ty), 'zoom keeps point under cursor');
const clamped = plain(run('arenaEditorViewZoom(view, 1000, 10, 10)', { view: fit }));
ok(near(clamped.scale, 32), 'zoom clamps to 8x fit');
const clampedOut = plain(run('arenaEditorViewZoom(view, 0.001, 10, 10)', { view: zoomed }));
ok(near(clampedOut.scale, 4), 'zoom out clamps to fit scale');
const panned = plain(run('arenaEditorViewPan(arenaEditorViewZoom(view, 3, 200, 200), -30, 17)', { view: fit }));
const inverse = plain(run('arenaEditorScreenToTile(view, 77, 88)', { view: panned }));
ok(near(inverse.tx * panned.scale + panned.ox, 77) && near(inverse.ty * panned.scale + panned.oy, 88), 'screen to tile inverts view under zoom and pan');
ok(run('arenaEditorIsTap(0, 0, 5, 5)') && !run('arenaEditorIsTap(0, 0, 9, 0)') && run('arenaEditorIsTap(10, 10, 17, 10)'), 'tap threshold 7px tap, 9px not');

console.log('hit testing');
const small = buildPayload(3, 3);
ok(same(hit(small, 3, 24, 32, 'road'), { kind: 'road', a: 3, b: 4 }), 'road hit picks nearest interior edge');
ok(same(hit(small, 3, 37, 24, 'road'), { kind: 'road', a: 1, b: 4 }), 'road hit picks the vertical interior edge');
ok(hit(small, 3, 24, 13, 'road') === null, 'road hit ignores ring edges');
ok(hit(small, 3, 13, 50, 'road') === null, 'road hit ignores ring edges on a column');
const withArmy = buildPayload(3, 3);
withArmy.nodes[3][2] = false;
ok(hit(withArmy, 3, 24, 36, 'road') === null, 'road hit ignores army node edges');
ok(hit(small, 3, 24, 32, 'road') !== null && hit(small, 3, 24, 24, 'road') === null && hit(small, 3, 5, 5, 'road') === null, 'road hit beyond threshold returns null');
const withGates = buildPayload(3, 3, { extraNodes: 2 });
ok(same(hit(withGates, 3, 24, 32, 'road'), { kind: 'road', a: 3, b: 4 }) && hit(withGates, 3, 60, 0, 'road') === null, 'gate approach nodes are ignored');
ok(same(hit(small, 3, 20, 40, 'block'), { kind: 'block', bx: 1, by: 2 }), 'block hit returns cell');
ok(same(hit(small, 3, 20, 40, 'landmark'), { kind: 'landmark', bx: 1, by: 2 }), 'landmark hit returns cell');
ok(hit(small, 3, -1, 10, 'block') === null && hit(small, 3, 10, 200, 'block') === null && hit(small, 3, 100, 10, 'landmark') === null, 'block hit outside map returns null');
small.landmarks = [['hospital', 15, 29, 20, 33]];
ok(same(hit(small, 3, 17, 30, 'erase'), { kind: 'landmark', bx: 1, by: 2 }), 'erase picks the landmark first');
ok(same(hit(small, 3, 3, 3, 'erase'), { kind: 'block', bx: 0, by: 0 }), 'erase falls back to the block');
ok(hit(small, 3, 3, 3, 'unknown') === null && hit(null, 3, 3, 3, 'road') === null, 'unknown tool and missing payload give null');

console.log('zoomed G-size');
const large = buildPayload(16, 16, { extraNodes: 2, jitter: 2 });
const largeFit = plain(run('arenaEditorViewFit(w, h, 360, 360)', { w: large.w, h: large.h }));
const probes = [[12 + 24 * 5 + 6, 12 + 24 * 7 + 1], [12 + 24 * 9 + 1, 12 + 24 * 3 + 7], [12 + 24 * 11 + 2, 12 + 24 * 12 + 5], [200, 130]];
for (const [tx, ty] of probes) {
  const expected = hit(large, 16, tx, ty, 'road');
  const zoomedView = plain(run('arenaEditorViewZoom(view, 4, sx, sy)', { view: largeFit, sx: 180, sy: 180 }));
  const screenX = tx * zoomedView.scale + zoomedView.ox, screenY = ty * zoomedView.scale + zoomedView.oy;
  const tile = plain(run('arenaEditorScreenToTile(view, sx, sy)', { view: zoomedView, sx: screenX, sy: screenY }));
  ok(same(hit(large, 16, tile.tx, tile.ty, 'road'), expected), 'hit under 4x zoom on G-size payload selects same edge as at fit scale for the same tile point');
}
ok(probes.some(([tx, ty]) => hit(large, 16, tx, ty, 'road') !== null), 'G-size probes include real road hits');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
