import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadCity } from './arena-test-kit.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = name => fs.readFileSync(path.join(rootDir, name), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const arenaDef = (size, seed, edits = {}) => ({
  v: 1, name: 'Preview arena', size, seed,
  edits: { roads: [], blocks: [], landmarks: [], ...edits },
});
const payloadOf = def => loadCity('CROOM1', JSON.stringify(def)).run('arenaPreviewPayload()');
const hasEdge = (payload, a, b) => payload.edges.some(([from, to]) => from === a && to === b);

console.log('payload');
const dims = loadCity('PFALL1').run('MAP_DIMS');
for (const size of ['P', 'G']) {
  const payload = payloadOf(arenaDef(size, 'PRV001'));
  ok(payload.w === dims[size][0] && payload.h === dims[size][1] && payload.grid.length === payload.w * payload.h, `payload w/h match MAP_DIMS for ${size}`);
}

const baseCity = loadCity('CROOM1', JSON.stringify(arenaDef('P', 'PRV001')));
const lattice = baseCity.run('({ nx: NX, ny: NY, cols: DISTRICT_COLS, rows: DISTRICT_ROWS })');
const basePayload = baseCity.run('arenaPreviewPayload()');
const tileUnits = basePayload.nodes.every(([tx, ty]) => tx > 0 && ty > 0 && tx < basePayload.w && ty < basePayload.h);
ok(basePayload.nodes.length >= lattice.nx * lattice.ny && basePayload.nodes.length <= lattice.nx * lattice.ny + 4 && tileUnits, 'nodes begin with the nx*ny lattice, then the few gate nodes, in tile units');
ok(basePayload.nodes.filter(node => node[2] === false).length === 2 && baseCity.run('nodes[0].x / T') === basePayload.nodes[0][0], 'exactly two army nodes and x is divided by T');
ok(basePayload.districts.length === lattice.cols * lattice.rows && basePayload.cols === lattice.cols && basePayload.rows === lattice.rows, 'districts, cols and rows match the lattice');
ok(basePayload.landmarks.length > 0 && basePayload.landmarks.every(entry => entry.length === 5 && typeof entry[0] === 'string'), 'landmarks are [type,x0,y0,x1,y1]');
ok(basePayload.errors.length === 0, 'edit-free arena payload has no errors');

const interiorEdge = basePayload.edges.find(([a, b]) => {
  const column = index => index % lattice.nx, row = index => Math.floor(index / lattice.nx);
  const inside = index => column(index) > 0 && column(index) < lattice.nx - 1 && row(index) > 0 && row(index) < lattice.ny - 1;
  return inside(a) && inside(b) && basePayload.nodes[a][2] && basePayload.nodes[b][2];
});
const [offA, offB] = interiorEdge;
const offPayload = payloadOf(arenaDef('P', 'PRV001', { roads: [[offA, offB, 0]] }));
ok(hasEdge(basePayload, offA, offB) && !hasEdge(offPayload, offA, offB), 'road override off removes that edge from payload.edges');

const gCity = loadCity('CROOM1', JSON.stringify(arenaDef('G', 'CHK001')));
const railCell = gCity.run(`(() => {
  for (let by = 2; by < DISTRICT_ROWS - 2; by++) for (let bx = 2; bx < DISTRICT_COLS - 2; bx++) if (cellTouchesRail(bx, by)) return [bx, by];
  return null;
})()`);
const railPayload = payloadOf(arenaDef('G', 'CHK001', { blocks: [[...railCell, 'park']] }));
ok(railPayload.errors.some(error => error.code === 'block-on-rail' && JSON.stringify(error.at) === JSON.stringify([...railCell, 'park'])), 'errors carry city error for a block on rail');

const roomPayload = loadCity('PFALL1').run('arenaPreviewPayload()');
ok(roomPayload.errors.length === 0 && roomPayload.w === dims.P[0], 'no-arena city payload errors is empty');

console.log('host');
class FakeWorker {
  static instances = [];
  constructor(url, options) { this.url = url; this.options = options; this.posted = []; this.terminated = false; FakeWorker.instances.push(this); }
  postMessage(message) { this.posted.push(message); }
  terminate() { this.terminated = true; }
}
const blobs = [];
const revoked = [];
const timers = new Map();
let nextTimerId = 1;
const hostContext = vm.createContext({
  Worker: FakeWorker,
  Blob: class { constructor(parts, options) { this.parts = parts; this.options = options; blobs.push(this); } },
  URL: class extends URL {
    static createObjectURL(blob) { return 'blob:fake/' + blobs.indexOf(blob); }
    static revokeObjectURL(url) { revoked.push(url); }
  },
  document: { baseURI: 'http://localhost:8787/index.html', querySelector: () => ({ content: 'js/sim-worker.js?v=3' }) },
  setTimeout: (fn, ms) => { const id = nextTimerId++; timers.set(id, { fn, ms }); return id; },
  clearTimeout: id => timers.delete(id),
});
vm.runInContext(readSource('js/arena/arena-def.js') + readSource('js/arena/arena-rules.js') + readSource('js/arena/arena-preview.js'), hostContext, { filename: 'arena/arena-preview.js' });
const request = def => { hostContext.def = def; return vm.runInContext('arenaPreviewRequest(def)', hostContext); };
const settled = promise => promise.then(value => ({ resolved: value }), reason => ({ rejected: reason }));
const reply = (worker, message) => worker.onmessage({ data: message });
const def = arenaDef('P', 'PRV001', { blocks: [[3, 3, 'park']] });

const first = settled(request(def));
const firstWorker = FakeWorker.instances.at(-1);
ok(firstWorker.options.name === 'ARENA0' && firstWorker.posted.length === 1 && firstWorker.posted[0].type === 'arenaPreview', 'request posts arenaPreview to a worker named ARENA0');
const payload = { w: 1 };
reply(firstWorker, { type: 'arenaPreview', payload });
const firstResult = await first;
ok(firstResult.resolved === payload && firstWorker.terminated && timers.size === 0, 'request resolves with payload, terminates the worker and clears the timer');
ok(revoked.includes(firstWorker.url), 'the blob url is revoked after the reply');

const source = blobs[0].parts.join('');
const canonical = vm.runInContext('canonicalArenaJson(def)', hostContext);
ok(source.startsWith('self.ARENA_JSON=' + JSON.stringify(canonical) + ';'), 'blob source sets ARENA_JSON to canonical json');
ok(source.includes('self.SIM_BASE_URL="http://localhost:8787/js/"') && source.endsWith('importScripts("http://localhost:8787/js/sim-worker.js?v=3")'), 'blob source sets an absolute SIM_BASE_URL and imports the absolute worker url');

const older = settled(request(def));
const olderWorker = FakeWorker.instances.at(-1);
const newer = settled(request(def));
const newerWorker = FakeWorker.instances.at(-1);
ok((await older).rejected === 'superseded' && olderWorker.terminated && !newerWorker.terminated, 'second request supersedes first: first rejects superseded, first worker terminated');
ok(timers.size === 1, 'superseded request clears its timer');
reply(olderWorker, { type: 'arenaPreview', payload: { stale: true } });
const newestPayload = { fresh: true };
reply(newerWorker, { type: 'arenaPreview', payload: newestPayload });
ok((await newer).resolved === newestPayload, 'a late reply from the superseded worker never wins');

const slow = settled(request(def));
const slowWorker = FakeWorker.instances.at(-1);
const [timeoutEntry] = [...timers.values()];
ok(timeoutEntry.ms === 10000, 'timeout is 10 s');
timeoutEntry.fn();
ok((await slow).rejected === 'timeout' && slowWorker.terminated, 'timeout rejects after 10 s and terminates');

const broken = settled(request(def));
const brokenWorker = FakeWorker.instances.at(-1);
brokenWorker.onerror({});
ok((await broken).rejected === 'failed' && brokenWorker.terminated && timers.size === 0, 'worker error rejects failed');

const ignored = settled(request(def));
const ignoredWorker = FakeWorker.instances.at(-1);
reply(ignoredWorker, { type: 'error', message: 'noise' });
ok(!ignoredWorker.terminated, 'unrelated worker messages are ignored');
ignoredWorker.onerror({});
await ignored;

hostContext.Worker = class { constructor() { throw new Error('blocked'); } };
ok((await settled(request(def))).rejected === 'failed' && timers.size === 0, 'a worker that cannot be created rejects failed');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
