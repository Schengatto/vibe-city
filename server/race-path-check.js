'use strict';

const { loadPureScript } = require('./pure-scripts');

const { GHOST_SAMPLE_FRAMES } = loadPureScript('race/ghost.js', ['GHOST_SAMPLE_FRAMES']);
const { RACE_CAR } = loadPureScript('race/race-track.js', ['RACE_CAR']);

const START_TOLERANCE_PX = 64;
const FIRST_GEAR_PEAK_PULL = 1.45;
const SAMPLE_ROUNDING_PX = 3;
const IMPACT_SPEED_FACTOR = 1.5;
const SAMPLES_PER_IMPACT = 50;
const TOP_SPEED_STEP_PX = RACE_CAR.top * GHOST_SAMPLE_FRAMES + SAMPLE_ROUNDING_PX;
const MAX_STEP_PX = RACE_CAR.top * GHOST_SAMPLE_FRAMES * IMPACT_SPEED_FACTOR;
const MAX_STEP_GROWTH_PX = RACE_CAR.accel * FIRST_GEAR_PEAK_PULL * GHOST_SAMPLE_FRAMES ** 2 + SAMPLE_ROUNDING_PX;

function distanceBetween(first, second) { return Math.hypot(second.x - first.x, second.y - first.y); }

function isInsideWorld(sample, view) {
  return sample.x >= 0 && sample.y >= 0 && sample.x < view.worldW && sample.y < view.worldH;
}

function isSolidTile(column, row, view) {
  return view.solidTiles.includes(view.tiles[row * view.columns + column]);
}

function firstBoundaryFraction(start, delta, tilePx) {
  if (!delta) return Infinity;
  const tileEdge = delta > 0 ? (Math.floor(start / tilePx) + 1) * tilePx : Math.floor(start / tilePx) * tilePx;
  return (tileEdge - start) / delta;
}

function segmentCrossesSolid(from, to, view) {
  const tilePx = view.tilePx, deltaX = to.x - from.x, deltaY = to.y - from.y;
  const stepColumn = Math.sign(deltaX), stepRow = Math.sign(deltaY);
  const fractionPerColumn = deltaX ? tilePx / Math.abs(deltaX) : Infinity;
  const fractionPerRow = deltaY ? tilePx / Math.abs(deltaY) : Infinity;
  let column = Math.floor(from.x / tilePx), row = Math.floor(from.y / tilePx);
  let nextColumnFraction = firstBoundaryFraction(from.x, deltaX, tilePx);
  let nextRowFraction = firstBoundaryFraction(from.y, deltaY, tilePx);
  const tilesToVisit = Math.abs(Math.floor(to.x / tilePx) - column) + Math.abs(Math.floor(to.y / tilePx) - row);
  for (let visited = 0; visited <= tilesToVisit; visited++) {
    if (isSolidTile(column, row, view)) return true;
    if (nextColumnFraction < nextRowFraction) { column += stepColumn; nextColumnFraction += fractionPerColumn; }
    else { row += stepRow; nextRowFraction += fractionPerRow; }
  }
  return false;
}

function stepLengths(samples) {
  return samples.slice(1).map((sample, index) => distanceBetween(samples[index], sample));
}

function isImpactStep(steps, index) {
  const previousStep = index > 0 ? steps[index - 1] : 0;
  return steps[index] > TOP_SPEED_STEP_PX || steps[index] - previousStep > MAX_STEP_GROWTH_PX;
}

function speedFailure(samples) {
  const steps = stepLengths(samples);
  if (steps.some(step => step > MAX_STEP_PX)) return 'teleport';
  const impactSteps = steps.filter((step, index) => isImpactStep(steps, index)).length;
  return impactSteps > Math.ceil(samples.length / SAMPLES_PER_IMPACT) ? 'speed' : null;
}

function crossesSolidTiles(samples, view) {
  return samples.some((sample, index) => index > 0 && segmentCrossesSolid(samples[index - 1], sample, view));
}

function pathFailure(samples, track, view) {
  if (distanceBetween(samples[0], track.start) > START_TOLERANCE_PX) return 'start';
  if (!samples.every(sample => isInsideWorld(sample, view))) return 'off_world';
  const speedReason = speedFailure(samples);
  if (speedReason) return speedReason;
  return crossesSolidTiles(samples, view) ? 'buildings' : null;
}

module.exports = {
  pathFailure, crossesSolidTiles, distanceBetween, TOP_SPEED_STEP_PX, MAX_STEP_PX, MAX_STEP_GROWTH_PX, FIRST_GEAR_PEAK_PULL, SAMPLES_PER_IMPACT,
};
