import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';
import { CODES, MAP_SIZES, describe, loadAllCities, createChecker } from './districts-test-helpers.mjs';
const { ok, finish } = createChecker();

console.log('1) port');
const loaded = loadAllCities();
const K = loaded[CODES.P[0]].run('({ ROAD, SIDEWALK, WATER, SAND, QUAY, PROP, PORT_STRIP })');
const STRIP = '(() => { const len = portSide % 2 ? MAP_H : MAP_W, rows = []; for (let s = 0; s < len; s++) { const row = []; for (let d = 0; d <= PORT_STRIP + 1; d++) { const [x, y] = [[s, d], [MAP_W - 1 - d, s], [s, MAP_H - 1 - d], [d, s]][portSide]; row.push(grid[gi(x, y)]); } rows.push(row); } return rows; })()';
const toSideDepth = (x, y, side, mapW, mapH) => [[x, y], [y, mapW - 1 - x], [x, mapH - 1 - y], [y, x]][side];
const portCodes = Object.keys(loaded).filter(code => loaded[code].districts.portSide >= 0);
const portP = portCodes.filter(code => code.startsWith('P')).length;
const bandWrong = [], harbourWrong = [], roadWater = [], propWrong = [], harbourShares = [];
for (const code of portCodes) {
  const { run, size } = loaded[code], strip = run(STRIP), len = strip.length, [mapW, mapH] = MAP_SIZES[size];
  const side = run('portSide'), harbourFirst = run('portHarbourFirst');
  for (let s = 6; s <= len - 7; s++) {
    const [d0, d1, d2, d3, d4, d5] = strip[s];
    if (![d0, d1, d2].every(t => t === K.WATER) || ![K.SAND, K.QUAY, K.PROP].includes(d3) || ![K.QUAY, K.PROP].includes(d4) || d5 !== K.SIDEWALK) { bandWrong.push(`${code}@${s}`); break; }
  }
  const harbourLen = strip.filter(row => row[3] !== K.SAND).length, share = harbourLen / len;
  harbourShares.push(share);
  const harbourStart = harbourFirst ? 0 : len - harbourLen;
  const inHarbour = s => s >= harbourStart && s < harbourStart + harbourLen;
  if (share < 0.35 || share > 0.45 || strip.some((row, s) => inHarbour(s) && row[3] === K.SAND)) harbourWrong.push(code);
  strip.forEach((row, s) => row.forEach((t, d) => {
    if (t !== K.WATER || d > K.PORT_STRIP) return;
    const neighbours = [strip[s - 1]?.[d], strip[s + 1]?.[d], row[d - 1], row[d + 1]];
    if (neighbours.includes(K.ROAD)) roadWater.push(`${code}@${s},${d}`);
  }));
  const props = run('portProps.map(p => ({ ...p }))');
  for (const p of props) for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) {
    const [s, d] = toSideDepth(x, y, side, mapW, mapH);
    if (strip[s][d] !== K.PROP || (d !== 3 && d !== 4) || !inHarbour(s)) propWrong.push(`${code}@${x},${y}`);
  }
  if (props.length < 2) propWrong.push(`${code}: ${props.length} props`);
}
ok(portP >= 3 && bandWrong.length === 0, `port band structure (${portCodes.length} port codes, ${portP} on P)` + (bandWrong.length ? ': ' + bandWrong.join(', ') : ''));
ok(harbourWrong.length === 0, `harbour about 40% (${describe(harbourShares)})` + (harbourWrong.length ? ': ' + harbourWrong.join(', ') : ''));
ok(roadWater.length === 0, 'no ROAD touching WATER on the port side' + (roadWater.length ? ': ' + roadWater.slice(0, 5).join(', ') : ''));
const solidKinds = loaded[portCodes[0]].run('(() => { const find = kind => { const i = grid.indexOf(kind); return solidTile(i % MAP_W, Math.floor(i / MAP_W)); }; return { prop: find(PROP), sand: find(SAND), quay: find(QUAY) }; })()');
ok(propWrong.length === 0 && solidKinds.prop === true && solidKinds.sand === false && solidKinds.quay === false,
  'props solid and on the quay' + (propWrong.length ? ': ' + propWrong.slice(0, 5).join(', ') : '') + ` (solidTile ${JSON.stringify(solidKinds)})`);

const { JS_DIR } = runtime;
const guardMisses = [];
let solidLineHasProp = false;
for (const file of fs.readdirSync(JS_DIR, { recursive: true }).filter(name => name.endsWith('.js'))) fs.readFileSync(path.join(JS_DIR, file), 'utf8').split('\n').forEach((line, index) => {
  if (/t === BUILDING \|\| t === TREE \|\| t === WATER/.test(line) && !line.includes('t === PROP')) guardMisses.push(`${file}:${index + 1}`);
  if (line.includes('const solidTile') && line.includes('t === PROP')) solidLineHasProp = true;
});
ok(guardMisses.length === 0 && solidLineHasProp, 'every inline solid check includes PROP' + (guardMisses.length ? ': ' + guardMisses.join(', ') : '') + (solidLineHasProp ? '' : ' (solidTile misses PROP)'));

const walkWrong = [];
for (const size of ['P', 'M', 'G']) {
  const code = portCodes.find(c => c.startsWith(size));
  if (!code) { walkWrong.push(`${size}: no port code`); continue; }
  const sim = runtime.createRoomSim(code), kinds = sim._tileKinds(), { run } = loaded[code];
  const quay = run('(() => { const len = portSide % 2 ? MAP_H : MAP_W; for (let s = len >> 1; s < len; s++) for (const k of [s, len - 1 - s]) { const [x, y] = [[k, 4], [MAP_W - 5, k], [k, MAP_H - 5], [4, k]][portSide]; if (grid[gi(x, y)] === QUAY) return { x: (x + 0.5) * T, y: (y + 0.5) * T }; } })()');
  const tileOf = (x, y) => sim._tileAt(Math.floor(x / 32), Math.floor(y / 32));
  let softLanding = false;
  for (let k = 0; k < 300; k++) {
    const spot = sim._randomWalkNear(quay.x, quay.y, 0, 400);
    if (!spot) continue;
    const t = sim._tileAt(spot.tx, spot.ty);
    if (t === kinds.WATER || t === kinds.PROP) walkWrong.push(`${code}: walk spot on ${t}`);
    if (t === kinds.SAND || t === kinds.QUAY) softLanding = true;
  }
  if (!softLanding) walkWrong.push(`${code}: never on sand or quay`);
  const id = sim.addPlayer('Tester', 0, 'p1'), player = sim._player(id);
  player.x = quay.x; player.y = quay.y;
  for (let f = 0; f < 600; f++) sim.tick();
  for (const p of sim._peds()) { const t = tileOf(p.x, p.y); if (t === kinds.WATER || t === kinds.PROP) walkWrong.push(`${code}: ped on ${t}`); }
  for (const c of sim._cars()) {
    const t = tileOf(c.x, c.y);
    if (t === kinds.WATER || t === kinds.PROP || (c.role === 'traffic' && (t === kinds.SAND || t === kinds.QUAY))) walkWrong.push(`${code}: ${c.role} car on ${t}`);
  }
}
ok(walkWrong.length === 0, 'peds accept sand and quay, never sea or props' + (walkWrong.length ? ': ' + [...new Set(walkWrong)].slice(0, 6).join(', ') : ''));

finish();
