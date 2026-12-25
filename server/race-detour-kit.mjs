import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { crossesSolidTiles } = require('./race-path-check.js');

const DETOUR_STEP_PX = 8;
const DETOUR_MAX_STEPS = 12;
const CAR_HALF_BOX_PX = 13;
const BOX_CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

function densify(path) {
  const dense = [];
  for (let index = 1; index < path.length; index++) {
    const from = path[index - 1], to = path[index];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const normal = { x: -(to.y - from.y) / length, y: (to.x - from.x) / length };
    const pieces = Math.max(1, Math.round(length / DETOUR_STEP_PX));
    for (let piece = 0; piece <= pieces; piece++) {
      dense.push({ x: from.x + (to.x - from.x) * piece / pieces, y: from.y + (to.y - from.y) * piece / pieces, normal });
    }
  }
  return dense;
}

function boxIsFree(point, view) {
  return BOX_CORNERS.every(([cornerX, cornerY]) => {
    const column = Math.floor((point.x + cornerX * CAR_HALF_BOX_PX) / view.tilePx), row = Math.floor((point.y + cornerY * CAR_HALF_BOX_PX) / view.tilePx);
    return !view.solidTiles.includes(view.tiles[row * view.columns + column]);
  });
}

function shiftedBy(point, steps) {
  return { x: point.x + point.normal.x * steps * DETOUR_STEP_PX, y: point.y + point.normal.y * steps * DETOUR_STEP_PX };
}

function requiredSteps(point, view) {
  for (let magnitude = 0; magnitude <= DETOUR_MAX_STEPS; magnitude++) {
    for (const steps of magnitude ? [magnitude, -magnitude] : [0]) if (boxIsFree(shiftedBy(point, steps), view)) return steps;
  }
  throw new Error(`no free lane near ${Math.round(point.x)},${Math.round(point.y)}`);
}

function rampedSteps(required, index) {
  let best = 0;
  required.forEach((steps, other) => {
    const reduced = Math.max(0, Math.abs(steps) - Math.abs(index - other)) * Math.sign(steps);
    if (Math.abs(reduced) > Math.abs(best)) best = reduced;
  });
  return best;
}

export function pathAroundSolids(path, view) {
  const dense = densify(path);
  const required = dense.map(point => requiredSteps(point, view));
  const detour = dense.map((point, index) => shiftedBy(point, rampedSteps(required, index)));
  if (crossesSolidTiles(detour, view)) throw new Error('the detour still crosses a solid tile');
  return detour;
}
