const DMATH_TWO_OVER_PI = 6.36619772367581382433e-01;
const DMATH_PIO2_HI = 1.57079632673412561417e+00;
const DMATH_PIO2_MID = 6.07710050630396597660e-11;
const DMATH_PIO2_LO = 2.02226624879595063154e-21;
const DMATH_DIRECT_REDUCTION_LIMIT = 1e6;
const DMATH_TWO_PI = 2 * Math.PI;
const DMATH_PI_2 = Math.PI / 2;
const DMATH_PI_4 = Math.PI / 4;
const DMATH_PI_6 = Math.PI / 6;
const DMATH_SQRT3 = Math.sqrt(3);
const DMATH_TAN_PI_12 = 2 - DMATH_SQRT3;
const DMATH_ATAN_SERIES = Array.from({ length: 14 }, (_, k) => (k % 2 ? -1 : 1) / (2 * k + 1));
let dmathReducedAngle = 0;

// Cody-Waite reduction by pi/2 (three-part constant): stores r in [-pi/4, pi/4] in
// dmathReducedAngle and returns the quadrant 0..3. Arguments past 1e6 are first folded
// with the exact remainder by 2*pi, which keeps huge inputs finite and bounded.
function dmathReduceQuadrant(x) {
  const angle = Math.abs(x) > DMATH_DIRECT_REDUCTION_LIMIT ? x % DMATH_TWO_PI : x;
  const quadrant = Math.floor(angle * DMATH_TWO_OVER_PI + 0.5);
  dmathReducedAngle = angle - quadrant * DMATH_PIO2_HI - quadrant * DMATH_PIO2_MID - quadrant * DMATH_PIO2_LO;
  return quadrant - 4 * Math.floor(quadrant / 4);
}

// fdlibm minimax polynomial for sin on [-pi/4, pi/4], Horner form in z = r^2.
function dmathSinKernel(r) {
  const z = r * r;
  return r + r * z * (-1.66666666666666324348e-01 + z * (8.33333333332248946124e-03 + z * (-1.98412698298579493134e-04 +
    z * (2.75573137070700676789e-06 + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10)))));
}

// fdlibm minimax polynomial for cos on [-pi/4, pi/4], Horner form in z = r^2.
function dmathCosKernel(r) {
  const z = r * r;
  return 1 - (0.5 * z - z * z * (4.16666666666666019037e-02 + z * (-1.38888888888741095749e-03 + z * (2.48015872894767294178e-05 +
    z * (-2.75573143513906633035e-07 + z * (2.08757232129817482790e-09 + z * -1.13596475577881948265e-11))))));
}

function dsin(x) {
  if (x === 0) return x;
  const quadrant = dmathReduceQuadrant(x);
  if (quadrant === 0) return dmathSinKernel(dmathReducedAngle);
  if (quadrant === 1) return dmathCosKernel(dmathReducedAngle);
  if (quadrant === 2) return -dmathSinKernel(dmathReducedAngle);
  return -dmathCosKernel(dmathReducedAngle);
}

function dcos(x) {
  const quadrant = dmathReduceQuadrant(x);
  if (quadrant === 0) return dmathCosKernel(dmathReducedAngle);
  if (quadrant === 1) return -dmathSinKernel(dmathReducedAngle);
  if (quadrant === 2) return -dmathCosKernel(dmathReducedAngle);
  return dmathSinKernel(dmathReducedAngle);
}

// Taylor series of atan for |u| <= tan(pi/12), Horner form in u^2.
function dmathAtanSeries(u) {
  const w = u * u;
  let sum = 0;
  for (let k = DMATH_ATAN_SERIES.length - 1; k >= 0; k--) sum = DMATH_ATAN_SERIES[k] + w * sum;
  return u * sum;
}

// atan on [0, 1]: above tan(pi/12) uses atan(t) = pi/6 + atan((t*sqrt3 - 1) / (sqrt3 + t)).
function dmathAtanUnit(t) {
  if (t <= DMATH_TAN_PI_12) return dmathAtanSeries(t);
  return DMATH_PI_6 + dmathAtanSeries((t * DMATH_SQRT3 - 1) / (DMATH_SQRT3 + t));
}

function datan2(y, x) {
  if (y !== y || x !== x) return NaN;
  const xNegative = x < 0 || (x === 0 && 1 / x < 0);
  if (y === 0) return xNegative ? (1 / y < 0 ? -Math.PI : Math.PI) : y;
  const absX = Math.abs(x), absY = Math.abs(y);
  let angle;
  if (absX === Infinity && absY === Infinity) angle = DMATH_PI_4;
  else if (absY <= absX) angle = dmathAtanUnit(absY / absX);
  else angle = DMATH_PI_2 - dmathAtanUnit(absX / absY);
  if (xNegative) angle = Math.PI - angle;
  return y < 0 ? -angle : angle;
}

function dhypot(x, y) { return Math.sqrt(x * x + y * y); }

if (typeof module !== 'undefined') module.exports = { dsin, dcos, datan2, dhypot };
