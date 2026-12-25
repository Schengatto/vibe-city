import { createRequire } from 'node:module';
import { pathAroundSolids } from './race-detour-kit.mjs';

const require = createRequire(import.meta.url);
const { loadPureScript } = require('./pure-scripts.js');
const { ghostEncode, GHOST_SAMPLE_FRAMES } = loadPureScript('race/ghost.js', ['ghostEncode', 'GHOST_SAMPLE_FRAMES']);
const { RACE_CAR } = loadPureScript('race/race-track.js', ['RACE_CAR']);
const { FIRST_GEAR_PEAK_PULL } = require('./race-path-check.js');

export const HONEST_PEAK_ACCEL = RACE_CAR.accel * FIRST_GEAR_PEAK_PULL;
export const RACE_TOP_SPEED = RACE_CAR.top;

const CLIENT_CHECKPOINT_RADIUS = 80;

function pointAtDistance(path, distance) {
  let remaining = distance;
  for (let index = 1; index < path.length; index++) {
    const from = path[index - 1], to = path[index];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (remaining <= length) return { x: from.x + (to.x - from.x) * remaining / length, y: from.y + (to.y - from.y) * remaining / length };
    remaining -= length;
  }
  return { ...path[path.length - 1] };
}

export function drivePositions(track, cruisePxPerFrame, extraFrames = 0, accelPerFrame = HONEST_PEAK_ACCEL) {
  return driveWithSpeeds(track, speed => Math.min(cruisePxPerFrame, speed + accelPerFrame), extraFrames);
}

export function driveWithSpeeds(track, nextSpeed, extraFrames = 0) {
  const positions = [], splits = [];
  let speed = 0, distance = 0;
  const advance = frame => { speed = nextSpeed(speed, frame); distance += speed; return distance; };
  for (let frame = 0; splits.length < track.checkpoints.length; frame++) {
    const position = pointAtDistance(track.path, frame === 0 ? 0 : advance(frame));
    positions.push(position);
    const checkpoint = track.checkpoints[splits.length];
    if (Math.hypot(position.x - checkpoint.x, position.y - checkpoint.y) <= CLIENT_CHECKPOINT_RADIUS) splits.push(frame);
  }
  const lastFrame = positions.length - 1;
  for (let frame = 1; frame <= extraFrames; frame++) positions.push(pointAtDistance(track.path, advance(lastFrame + frame)));
  return { positions, splits };
}

export function ghostSamples(positions) {
  const frames = positions.length - 1;
  return positions
    .filter((position, frame) => frame % GHOST_SAMPLE_FRAMES === 0 || frame === frames)
    .map(position => ({ x: position.x, y: position.y, a: 0 }));
}

export function raceLog(samples, frames, splits) {
  return { v: 1, frames, splits, ghost: ghostEncode(samples) };
}

export function drivenLog(track, pxPerFrame = RACE_TOP_SPEED, accelPerFrame = HONEST_PEAK_ACCEL, view = null) {
  const drivenTrack = view ? { ...track, path: pathAroundSolids(track.path, view) } : track;
  const { positions, splits } = drivePositions(drivenTrack, pxPerFrame, 0, accelPerFrame);
  return raceLog(ghostSamples(positions), positions.length - 1, splits);
}

export const SYNTHETIC_PATH = [{ x: 200, y: 200 }, { x: 3800, y: 200 }, { x: 3800, y: 1000 }, { x: 200, y: 1000 }];
export const SYNTHETIC_TRACK = {
  start: { x: 200, y: 200, angle: 0 },
  checkpoints: [{ x: 1400, y: 200 }, { x: 2600, y: 200 }, { x: 3800, y: 200 }, { x: 3800, y: 1000 }, { x: 2000, y: 1000 }, { x: 200, y: 1000 }],
  path: SYNTHETIC_PATH,
};

export const TILE_BUILDING = 2, TILE_TREE = 4, TILE_WATER = 5, TILE_PROP = 10;

export function syntheticView({ worldW = 4000, worldH = 4000, buildingTiles = [], otherTiles = [], solidTiles = [TILE_BUILDING] } = {}) {
  const tilePx = 32, columns = Math.ceil(worldW / tilePx), rows = Math.ceil(worldH / tilePx);
  const tiles = new Uint8Array(columns * rows);
  for (const [column, row] of buildingTiles) tiles[row * columns + column] = TILE_BUILDING;
  for (const [column, row, value] of otherTiles) tiles[row * columns + column] = value;
  return { worldW, worldH, tilePx, columns, rows, solidTiles, tiles };
}
