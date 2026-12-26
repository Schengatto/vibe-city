const NOOP = () => {};
const ARC_STEPS = 24;
const isOpaque = fill => typeof fill === 'string' && fill.startsWith('#');

function isInside(polygon, x, y) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function arcPoints(x, y, radius, from, to) {
  return Array.from({ length: ARC_STEPS + 1 }, (unused, step) => {
    const angle = from + (to - from) * step / ARC_STEPS;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });
}

function rightAngleCorner([fromX, fromY], cornerX, cornerY, nextX, nextY, radius) {
  const inX = Math.sign(fromX - cornerX), inY = Math.sign(fromY - cornerY);
  const outX = Math.sign(nextX - cornerX), outY = Math.sign(nextY - cornerY);
  const centreX = cornerX + (inX + outX) * radius, centreY = cornerY + (inY + outY) * radius;
  return Array.from({ length: ARC_STEPS + 1 }, (unused, step) => {
    const angle = Math.PI / 2 * step / ARC_STEPS;
    return [centreX - (outX * Math.cos(angle) + inX * Math.sin(angle)) * radius, centreY - (outY * Math.cos(angle) + inY * Math.sin(angle)) * radius];
  });
}

export function createCoverageContext(size) {
  const samples = Array.from({ length: size * size }, (unused, index) => ({ x: index % size + 0.5, y: Math.floor(index / size) + 0.5, covered: false }));
  let polygons = [], moved = false;
  const cover = isCovered => { for (const sample of samples) if (!sample.covered && isCovered(sample)) sample.covered = true; };
  const extend = points => { if (!polygons.length) polygons.push([]); polygons[polygons.length - 1].push(...points); };
  const lastPoint = () => polygons[polygons.length - 1].at(-1);
  const context = {
    fillStyle: '#000', globalAlpha: 1,
    beginPath() { polygons = []; },
    moveTo(x, y) { polygons.push([[x, y]]); },
    lineTo(x, y) { extend([[x, y]]); },
    arc(x, y, radius, from, to) { extend(arcPoints(x, y, radius, from, to)); },
    arcTo(x, y, nextX, nextY, radius) { extend(rightAngleCorner(lastPoint(), x, y, nextX, nextY, radius)); },
    ellipse: NOOP, quadraticCurveTo: NOOP,
    translate() { moved = true; },
    restore() { moved = false; },
    createLinearGradient: () => ({ addColorStop: NOOP }), createRadialGradient: () => ({ addColorStop: NOOP }),
    fill() { if (!moved && context.globalAlpha === 1 && isOpaque(context.fillStyle)) cover(({ x, y }) => polygons.some(polygon => isInside(polygon, x, y))); },
    fillRect(left, top, width, height) {
      if (!moved && context.globalAlpha === 1 && isOpaque(context.fillStyle)) cover(({ x, y }) => x >= left && x < left + width && y >= top && y < top + height);
    },
  };
  for (const name of ['save', 'closePath', 'clip', 'stroke', 'rotate', 'scale', 'rect']) context[name] = NOOP;
  return { context, uncoveredSamples: () => samples.filter(sample => !sample.covered) };
}
