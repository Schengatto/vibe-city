import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const dmath = require('../js/core/dmath.js');
const { dsin, dcos, datan2, dhypot } = dmath;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const float64Bits = value => { const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, value); return view.getBigUint64(0).toString(16).padStart(16, '0'); };
const worstError = (count, sample, candidate, reference) => {
  let worst = 0;
  for (let i = 0; i < count; i++) { const args = sample(i); worst = Math.max(worst, Math.abs(candidate(...args) - reference(...args))); }
  return worst;
};
const TOLERANCE = 1e-13;

const GOLDEN_CASES = [
  ["dsin", [0.5], "3fdeaee8744b05f0"],
  ["dsin", [-0.5], "bfdeaee8744b05f0"],
  ["dsin", [1], "3feaed548f090cee"],
  ["dsin", [-1], "bfeaed548f090cee"],
  ["dsin", [0.1], "3fb98eaecb8bcb2c"],
  ["dsin", [2], "3fed18f6ead1b446"],
  ["dsin", [3], "3fc210386db6d55b"],
  ["dsin", [1.5707963267948966], "3ff0000000000000"],
  ["dsin", [3.141592653589793], "3ca1a62633145c07"],
  ["dsin", [-1.0471975511965976], "bfebb67ae8584caa"],
  ["dsin", [6.283185307179586], "bcb1a62633145c07"],
  ["dsin", [10.75], "bfef0a38f7fd16df"],
  ["dsin", [-42.125], "3feeb21528528329"],
  ["dsin", [123.456], "bfe9b9dadc41aeb6"],
  ["dsin", [999.9], "3fe88805df2bfd22"],
  ["dsin", [-2500.25], "3fdc48a0e566b77e"],
  ["dsin", [9876.54321], "bfe2b316abe9cf8c"],
  ["dsin", [1e-8], "3e45798ee2308c3a"],
  ["dsin", [100000.3], "bfd0b728e269eb36"],
  ["dsin", [750000], "3feedb309999f8a2"],
  ["dsin", [1000000000000000], "3feacdc9d9884216"],
  ["dsin", [-1e+300], "3fe52ec076f4df9d"],
  ["dcos", [0.5], "3fec1528065b7d50"],
  ["dcos", [-0.5], "3fec1528065b7d50"],
  ["dcos", [1], "3fe14a280fb5068c"],
  ["dcos", [-1], "3fe14a280fb5068c"],
  ["dcos", [0.1], "3fefd712f9a817c0"],
  ["dcos", [2], "bfdaa22657537205"],
  ["dcos", [3], "bfefae04be85e5d2"],
  ["dcos", [1.5707963267948966], "3c91a62633145c07"],
  ["dcos", [3.141592653589793], "bff0000000000000"],
  ["dcos", [-1.0471975511965976], "3fe0000000000001"],
  ["dcos", [6.283185307179586], "3ff0000000000000"],
  ["dcos", [10.75], "bfcf1e57338f22e4"],
  ["dcos", [-42.125], "bfd2161379cdccf5"],
  ["dcos", [123.456], "bfe307e5980a1559"],
  ["dcos", [999.9], "3fe48c3eaeb3a4cc"],
  ["dcos", [-2500.25], "3fecb49e3f2595ce"],
  ["dcos", [9876.54321], "3fe9f7c14a7ffd2f"],
  ["dcos", [1e-8], "3ff0000000000000"],
  ["dcos", [100000.3], "bfeee3a88fbcbcb0"],
  ["dcos", [750000], "3fd0f546016d4acc"],
  ["dcos", [1000000000000000], "bfe17ae632761c3a"],
  ["dcos", [-1e+300], "3fe7fc3f18dde1da"],
  ["datan2", [1,1], "3fe921fb54442d18"],
  ["datan2", [1,-1], "4002d97c7f3321d2"],
  ["datan2", [-1,-1], "c002d97c7f3321d2"],
  ["datan2", [-1,1], "bfe921fb54442d18"],
  ["datan2", [0.3,0.7], "3fd9e9bf3d20dc70"],
  ["datan2", [0.7,0.3], "3ff2a78b84fbf5fc"],
  ["datan2", [-0.2679,1], "bfd0c091b5de2ecc"],
  ["datan2", [0.5774,1], "3fe0c1a07003f65f"],
  ["datan2", [1e-9,1], "3e112e0be826d695"],
  ["datan2", [1,1e-9], "3ff921fb53ff74e8"],
  ["datan2", [-3,-4], "c003fc176b7a8560"],
  ["datan2", [4,-3], "4001b6e192ebbe44"],
  ["datan2", [12.5,900], "3f8c714f42a4d523"],
  ["datan2", [-640,33], "bff84ef7f8081d82"],
  ["datan2", [0.001,-0.002], "40056c6e7397f5ae"],
  ["datan2", [250,250.0001], "3fe921fae8e46414"],
  ["datan2", [10000000000,-1], "3ff921fb544b0c50"],
  ["datan2", [-1e-12,-1e-12], "c002d97c7f3321d2"],
  ["datan2", [3,0], "3ff921fb54442d18"],
  ["datan2", [0,-2], "400921fb54442d18"]
];

console.log('1) accuracy against Math');
const wideSample = i => [-1e4 + i * 0.0500037];
const gameSample = i => [-2 * Math.PI + i * 0.001];
const sinWide = worstError(400000, wideSample, dsin, Math.sin), cosWide = worstError(400000, wideSample, dcos, Math.cos);
ok(sinWide <= TOLERANCE && cosWide <= TOLERANCE, `sin/cos within ${TOLERANCE} on [-1e4, 1e4] (${sinWide}, ${cosWide})`);
const sinGame = worstError(12567, gameSample, dsin, Math.sin), cosGame = worstError(12567, gameSample, dcos, Math.cos);
ok(sinGame <= TOLERANCE && cosGame <= TOLERANCE, `sin/cos within ${TOLERANCE} on game angles (${sinGame}, ${cosGame})`);
const polarSample = i => { const radius = 10 ** ((i % 9) - 4), angle = -Math.PI + i * 0.000123; return [radius * Math.sin(angle), radius * Math.cos(angle)]; };
const atanError = worstError(51000, polarSample, datan2, Math.atan2);
ok(atanError <= TOLERANCE, `atan2 within ${TOLERANCE} over all quadrants (${atanError})`);
const axisSample = i => [(i % 2 ? -1 : 1) * i * 0.37, (i % 3 ? 1 : -1) * (i % 7) * 0.5];
const atanAxisError = worstError(5000, axisSample, datan2, Math.atan2);
ok(atanAxisError <= TOLERANCE, `atan2 within ${TOLERANCE} near the axes (${atanAxisError})`);
let hypotWorst = 0;
for (let i = 0; i < 20000; i++) { const x = -1e4 + i, y = 5e3 - i * 0.731; hypotWorst = Math.max(hypotWorst, Math.abs(dhypot(x, y) - Math.hypot(x, y)) / Math.hypot(x, y)); }
ok(hypotWorst <= 1e-15, `hypot within 1e-15 relative (${hypotWorst})`);

console.log('2) special values');
ok(Object.is(dsin(0), 0) && Object.is(dsin(-0), -0), 'sin keeps the sign of zero');
ok(dcos(0) === 1 && dcos(-0) === 1, 'cos(+-0) is 1');
for (const x of [Math.PI, -Math.PI, Math.PI / 2, -Math.PI / 2]) {
  ok(Math.abs(dsin(x) - Math.sin(x)) <= TOLERANCE && Math.abs(dcos(x) - Math.cos(x)) <= TOLERANCE, `sin/cos(${x}) match Math`);
}
for (const x of [1e15, -1e15, 1e300, -1e300, Number.MAX_VALUE, -Number.MAX_VALUE]) {
  const s = dsin(x), c = dcos(x);
  ok(Number.isFinite(s) && Number.isFinite(c) && Math.abs(s) <= 1 && Math.abs(c) <= 1, `sin/cos(${x}) finite within [-1, 1]`);
}
for (const x of [NaN, Infinity, -Infinity]) ok(Number.isNaN(dsin(x)) && Number.isNaN(dcos(x)), `sin/cos(${x}) is NaN`);
const ATAN2_SPECIALS = [[0, 0], [-0, 0], [0, -0], [-0, -0], [1, 0], [1, -0], [-1, 0], [-1, -0], [0, 1], [0, -1], [-0, 1], [-0, -1],
  [Infinity, Infinity], [Infinity, -Infinity], [-Infinity, Infinity], [-Infinity, -Infinity], [1, Infinity], [-1, Infinity],
  [1, -Infinity], [-1, -Infinity], [Infinity, 1], [-Infinity, -1], [0, Infinity], [-0, -Infinity], [NaN, 1], [1, NaN]];
ok(ATAN2_SPECIALS.every(([y, x]) => Object.is(datan2(y, x), Math.atan2(y, x))), 'atan2 matches Math on zeros, infinities and NaN');

console.log('3) golden bits');
ok(GOLDEN_CASES.length === 64, '64 golden cases');
const goldenMismatches = GOLDEN_CASES.filter(([name, args, expected]) => float64Bits(dmath[name](...args)) !== expected);
ok(goldenMismatches.length === 0, `every golden case matches bit for bit${goldenMismatches.length ? ': ' + JSON.stringify(goldenMismatches) : ''}`);

console.log('4) source and load order');
const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'js', 'core/dmath.js'), 'utf8');
const mathMembers = new Set([...source.matchAll(/Math\.(\w+)/g)].map(match => match[1]));
ok([...mathMembers].every(member => ['sqrt', 'floor', 'abs', 'PI'].includes(member)), `dmath.js uses only exact Math members (${[...mathMembers].join(', ')})`);
const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');
ok(/<script src="js\/core\/dmath\.js"><\/script>\s*<script src="js\/core\/core\.js"><\/script>/.test(html), 'index.html loads dmath.js right before core.js');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
