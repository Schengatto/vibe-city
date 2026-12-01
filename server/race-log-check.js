'use strict';

const { isInt } = require('./run-validate');
const { loadPureScript } = require('./pure-scripts');

const { ghostDecode, GHOST_SAMPLE_FRAMES } = loadPureScript('ghost.js', ['ghostDecode', 'GHOST_SAMPLE_FRAMES']);

const RACE_LOG_VERSION = 1;
const MIN_RACE_FRAMES = 600;
const MAX_RACE_FRAMES = 21600;
const START_TOLERANCE_PX = 64;
const MAX_STEP_PX = 60;
const MAX_BUILDING_SAMPLES = 3;
const CHECKPOINT_PASS_PX = 100;
const CHECKPOINT_ENTRY_PX = 80;
const SPLIT_TOLERANCE_FRAMES = 12;
const FINISH_SAMPLE_WINDOW = 2;

function distanceBetween(first, second) { return Math.hypot(second.x - first.x, second.y - first.y); }
function clampUnit(value) { return Math.max(0, Math.min(1, value)); }
function pointAlong(from, to, fraction) {
  return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction };
}

function closestFraction(from, to, point) {
  const deltaX = to.x - from.x, deltaY = to.y - from.y;
  const lengthSquared = deltaX * deltaX + deltaY * deltaY;
  if (!lengthSquared) return 0;
  return clampUnit(((point.x - from.x) * deltaX + (point.y - from.y) * deltaY) / lengthSquared);
}

function entryFraction(from, to, point, radius) {
  if (distanceBetween(from, point) <= radius) return 0;
  const deltaX = to.x - from.x, deltaY = to.y - from.y;
  const offsetX = from.x - point.x, offsetY = from.y - point.y;
  const quadratic = deltaX * deltaX + deltaY * deltaY;
  const linear = 2 * (deltaX * offsetX + deltaY * offsetY);
  const constant = offsetX * offsetX + offsetY * offsetY - radius * radius;
  const discriminant = linear * linear - 4 * quadratic * constant;
  if (!quadratic || discriminant < 0) return null;
  const fraction = (-linear - Math.sqrt(discriminant)) / (2 * quadratic);
  return fraction >= 0 && fraction <= 1 ? fraction : null;
}

function sampleFrame(sampleIndex, frames) { return Math.min(sampleIndex * GHOST_SAMPLE_FRAMES, frames); }
function expectedSampleCount(frames) { return Math.ceil(frames / GHOST_SAMPLE_FRAMES) + 1; }

function shapeFailure(log) {
  if (!log || typeof log !== 'object' || Array.isArray(log) || log.v !== RACE_LOG_VERSION) return 'shape';
  if (!isInt(log.frames, MIN_RACE_FRAMES, MAX_RACE_FRAMES)) return 'frames';
  if (!Array.isArray(log.splits) || !log.splits.every(split => isInt(split, 0, log.frames))) return 'splits';
  return typeof log.ghost === 'string' ? null : 'ghost';
}

function isInsideWorld(sample, view) {
  return sample.x >= 0 && sample.y >= 0 && sample.x < view.worldW && sample.y < view.worldH;
}
function isOnBuilding(sample, view) {
  const column = Math.floor(sample.x / view.tilePx), row = Math.floor(sample.y / view.tilePx);
  return view.tiles[row * view.columns + column] === view.buildingTile;
}
function hasLongStep(samples) {
  return samples.some((sample, index) => index > 0 && distanceBetween(samples[index - 1], sample) > MAX_STEP_PX);
}

function pathFailure(samples, track, view) {
  if (distanceBetween(samples[0], track.start) > START_TOLERANCE_PX) return 'start';
  if (!samples.every(sample => isInsideWorld(sample, view))) return 'off_world';
  if (hasLongStep(samples)) return 'teleport';
  if (samples.filter(sample => isOnBuilding(sample, view)).length > MAX_BUILDING_SAMPLES) return 'buildings';
  return null;
}

function creditFrame(from, to, checkpoint, fromFrame, toFrame) {
  const fraction = entryFraction(from, to, checkpoint, CHECKPOINT_ENTRY_PX) ?? closestFraction(from, to, checkpoint);
  return fromFrame + (toFrame - fromFrame) * fraction;
}

function creditSegment(samples, sampleIndex, checkpoints, credits, frames) {
  const from = samples[sampleIndex - 1], to = samples[sampleIndex];
  while (credits.length < checkpoints.length) {
    const checkpoint = checkpoints[credits.length];
    if (distanceBetween(pointAlong(from, to, closestFraction(from, to, checkpoint)), checkpoint) > CHECKPOINT_PASS_PX) return;
    const frame = creditFrame(from, to, checkpoint, sampleFrame(sampleIndex - 1, frames), sampleFrame(sampleIndex, frames));
    credits.push({ sampleIndex, frame });
  }
}

function creditCheckpoints(samples, checkpoints, frames) {
  const credits = [];
  for (let sampleIndex = 1; sampleIndex < samples.length && credits.length < checkpoints.length; sampleIndex++) {
    creditSegment(samples, sampleIndex, checkpoints, credits, frames);
  }
  return credits;
}

function splitsMatch(splits, credits, frames) {
  if (splits.length !== credits.length) return false;
  const ordered = splits.every((split, index) => index === 0 || split > splits[index - 1]);
  const nearEstimates = splits.every((split, index) => Math.abs(split - credits[index].frame) <= SPLIT_TOLERANCE_FRAMES);
  return ordered && nearEstimates && Math.abs(splits[splits.length - 1] - frames) <= SPLIT_TOLERANCE_FRAMES;
}

function checkpointFailure(samples, log, track) {
  const credits = creditCheckpoints(samples, track.checkpoints, log.frames);
  if (credits.length < track.checkpoints.length) return 'checkpoints';
  if (credits[credits.length - 1].sampleIndex < samples.length - FINISH_SAMPLE_WINDOW) return 'finish';
  return splitsMatch(log.splits, credits, log.frames) ? null : 'splits';
}

function validateRaceLog(log, track, view) {
  const shapeReason = shapeFailure(log);
  if (shapeReason) return { ok: false, reason: shapeReason };
  const samples = ghostDecode(log.ghost);
  if (!samples) return { ok: false, reason: 'ghost' };
  if (samples.length !== expectedSampleCount(log.frames)) return { ok: false, reason: 'samples' };
  const reason = pathFailure(samples, track, view) || checkpointFailure(samples, log, track);
  return reason ? { ok: false, reason } : { ok: true, frames: log.frames, splits: log.splits.slice() };
}

module.exports = { validateRaceLog, expectedSampleCount, MIN_RACE_FRAMES, MAX_RACE_FRAMES, SPLIT_TOLERANCE_FRAMES };
