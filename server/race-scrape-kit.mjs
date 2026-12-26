import { createRequire } from 'node:module';
import { bootRealPage } from './page-boot-test-kit.mjs';
import { RACE_CAR_HALF_BOX_PX, TILE_PX, clusterRoadGeometry } from './race-solid-kit.mjs';

const require = createRequire(import.meta.url);
const { loadPureScript } = require('./pure-scripts.js');
const { GHOST_SAMPLE_FRAMES } = loadPureScript('race/ghost.js', ['GHOST_SAMPLE_FRAMES']);

const FRAMES_UNTIL_RACING = 600;
const RUN_UP_PX = 5 * TILE_PX;
const RUN_OUT_PX = 3 * TILE_PX;
const APPROACH_GAP_PX = 2.5;
const PRESS_DEPTH_PX = 3;
const MAX_FRAMES = 900;
const STEER_DEADBAND_RAD = 0.06;
const LOOK_AHEAD_PX = 70;

const readCar = page => page.read('(() => { update(); const c = raceState.car; return [c.x, c.y, c.angle, c.hitX || c.hitY]; })()');

function boxGapToCluster(x, y, cluster) {
  return Math.min(...cluster.map(([column, row]) => {
    const gapX = Math.max(column * TILE_PX - (x + RACE_CAR_HALF_BOX_PX), x - RACE_CAR_HALF_BOX_PX - (column + 1) * TILE_PX, 0);
    const gapY = Math.max(row * TILE_PX - (y + RACE_CAR_HALF_BOX_PX), y - RACE_CAR_HALF_BOX_PX - (row + 1) * TILE_PX, 0);
    return Math.hypot(gapX, gapY);
  }));
}

function angleDifference(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function frameOfReference(geometry) {
  const { vertical, travelSign, lowAlong, highAlong, lowLateral, highLateral, freeOnHighSide } = geometry;
  const towardObstacle = freeOnHighSide ? -1 : 1;
  const surface = freeOnHighSide ? highLateral : lowLateral;
  const toWorld = (along, lateral) => (vertical ? { x: lateral, y: along } : { x: along, y: lateral });
  const alongOf = point => (vertical ? point.y : point.x);
  const lateralOf = point => (vertical ? point.x : point.y);
  const clusterEnd = travelSign > 0 ? highAlong : lowAlong, clusterStart = travelSign > 0 ? lowAlong : highAlong;
  const approachLateral = surface - towardObstacle * (RACE_CAR_HALF_BOX_PX + APPROACH_GAP_PX);
  const pressLateral = surface - towardObstacle * (RACE_CAR_HALF_BOX_PX - PRESS_DEPTH_PX);
  const wrapLateral = (lowLateral + highLateral) / 2;
  const isBehindCluster = point => (alongOf(point) - clusterEnd) * travelSign > 0;
  return { isBehindCluster, toWorld, alongOf, lateralOf, towardObstacle, surface, clusterEnd, clusterStart, approachLateral, pressLateral, wrapLateral, travelSign };
}

function targetLateralAt(frame, point) {
  const alongside = (frame.alongOf(point) - frame.clusterStart) * frame.travelSign > RACE_CAR_HALF_BOX_PX;
  const clear = (frame.alongOf(point) - frame.clusterEnd) * frame.travelSign > RACE_CAR_HALF_BOX_PX;
  if (clear) return frame.wrapLateral;
  return alongside ? frame.pressLateral : frame.approachLateral;
}

function desiredHeading(frame, point) {
  const targetLateral = targetLateralAt(frame, point);
  const ahead = frame.toWorld(frame.alongOf(point) + frame.travelSign * LOOK_AHEAD_PX, targetLateral);
  return Math.atan2(ahead.y - point.y, ahead.x - point.x);
}

function steerKey(headingError) {
  if (headingError > STEER_DEADBAND_RAD) return 'KeyD';
  return headingError < -STEER_DEADBAND_RAD ? 'KeyA' : null;
}

export function driveCarAroundCluster({ code, index, cluster, city }) {
  const frame = frameOfReference(clusterRoadGeometry(cluster, city.track.path));
  const page = bootRealPage({ runConfig: { mode: 'race', roomCode: code, race: index, ghost: 'none', mutators: [] } });
  page.read(`for (let tick = 0; tick < ${FRAMES_UNTIL_RACING}; tick++) update();`);
  const start = frame.toWorld(frame.clusterStart - frame.travelSign * RUN_UP_PX, frame.surface - frame.towardObstacle * (RACE_CAR_HALF_BOX_PX + 3));
  const heading = Math.atan2(frame.toWorld(1, 0).y * frame.travelSign, frame.toWorld(1, 0).x * frame.travelSign);
  page.read(`(() => { const c = raceState.car; Object.assign(c, { x: ${start.x}, y: ${start.y}, angle: ${heading}, speed: 0, kvx: 0, kvy: 0 }); player.x = c.x; player.y = c.y; })()`);
  page.press('KeyW');
  const samples = [{ x: start.x, y: start.y }];
  let held = null, closestGapPx = Infinity, hitFrames = 0, passedCluster = false, turnedRoundCorner = false, frames = 0;
  for (; frames < MAX_FRAMES && !passedCluster; frames++) {
    const [x, y, angle, hit] = readCar(page);
    const wanted = steerKey(angleDifference(angle, desiredHeading(frame, { x, y })));
    if (wanted !== held) { if (held) page.release(held); if (wanted) page.press(wanted); held = wanted; }
    if (frames % GHOST_SAMPLE_FRAMES === 0) samples.push({ x, y });
    closestGapPx = Math.min(closestGapPx, boxGapToCluster(x, y, cluster));
    hitFrames += hit ? 1 : 0;
    turnedRoundCorner = turnedRoundCorner || (frame.isBehindCluster({ x, y }) && frame.lateralOf({ x, y }) * frame.towardObstacle >= frame.surface * frame.towardObstacle - RACE_CAR_HALF_BOX_PX);
    passedCluster = (frame.alongOf({ x, y }) - frame.clusterEnd) * frame.travelSign > RUN_OUT_PX;
  }
  return { samples, closestGapPx, hitFrames, passedCluster, turnedRoundCorner, frames };
}
