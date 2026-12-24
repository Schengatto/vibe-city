const MOTION_TELEPORT_DISTANCE = 64;
const motionBodies = [], motionPreviousX = [], motionPreviousY = [], motionPreviousAngle = [];
const motionActualX = [], motionActualY = [], motionActualAngle = [];
const motionTrainPrevious = [], motionTrainActual = [];
const motionCapturedBodies = new Set();
let logicStepTime = 0;
const motionCamera = { x: 0, y: 0 };

function captureMotionBody(body) {
  if (motionCapturedBodies.has(body)) return;
  motionCapturedBodies.add(body);
  const index = motionBodies.length;
  motionBodies.push(body);
  motionPreviousX[index] = body.x;
  motionPreviousY[index] = body.y;
  motionPreviousAngle[index] = body.angle;
}
function captureVisibleMotion(bodies) {
  for (const body of bodies) if (entityNearViewport(body)) captureMotionBody(body);
}
function captureNetMotion() {
  captureVisibleMotion(net.players.values());
  for (const netPlayer of net.players.values()) if (netPlayer.car && entityNearViewport(netPlayer.car)) captureMotionBody(netPlayer.car);
  captureVisibleMotion(net.looseCars.values());
  captureVisibleMotion(net.remoteCops.values());
}
function captureMotion() {
  motionBodies.length = 0;
  motionCapturedBodies.clear();
  motionCamera.x = camX; motionCamera.y = camY;
  captureMotionBody(player);
  captureVisibleMotion(cars);
  captureVisibleMotion(peds);
  captureVisibleMotion(bullets);
  captureVisibleMotion(rockets);
  captureVisibleMotion(parts);
  if (netActive()) captureNetMotion();
  motionTrainPrevious.length = 0;
  for (const segment of train.segs) motionTrainPrevious.push(segment);
}

function isContinuousMotion(fromX, fromY, toX, toY) {
  return Math.abs(toX - fromX) < MOTION_TELEPORT_DISTANCE && Math.abs(toY - fromY) < MOTION_TELEPORT_DISTANCE;
}
function blendMotion(from, to, blend) {
  return from + (to - from) * blend;
}
function blendMotionBody(index, blend) {
  const body = motionBodies[index], previousX = motionPreviousX[index], previousY = motionPreviousY[index];
  motionActualX[index] = body.x; motionActualY[index] = body.y; motionActualAngle[index] = body.angle;
  if (!isContinuousMotion(previousX, previousY, body.x, body.y)) return;
  body.x = blendMotion(previousX, body.x, blend);
  body.y = blendMotion(previousY, body.y, blend);
  if (Number.isFinite(body.angle) && Number.isFinite(motionPreviousAngle[index]))
    body.angle = motionPreviousAngle[index] + angDiff(motionPreviousAngle[index], body.angle) * blend;
}
function restoreMotionBody(index) {
  const body = motionBodies[index];
  body.x = motionActualX[index]; body.y = motionActualY[index];
  if (body.angle !== motionActualAngle[index]) body.angle = motionActualAngle[index];
}
function blendTrainSegment(segment, index, blend) {
  const previous = motionTrainPrevious[index];
  if (!previous || !isContinuousMotion(previous.cx, previous.cy, segment.cx, segment.cy)) return segment;
  const cx = blendMotion(previous.cx, segment.cx, blend), cy = blendMotion(previous.cy, segment.cy, blend);
  return { ...segment, cx, cy, y: cy, angle: previous.angle + angDiff(previous.angle, segment.angle) * blend };
}
function blendTrain(blend) {
  motionTrainActual.length = 0;
  for (const segment of train.segs) motionTrainActual.push(segment);
  motionTrainActual.forEach((segment, index) => { train.segs[index] = blendTrainSegment(segment, index, blend); });
}
function restoreTrain() {
  motionTrainActual.forEach((segment, index) => { train.segs[index] = segment; });
}

function renderBetweenSteps(blend) {
  const actualCamX = camX, actualCamY = camY, bodyCount = motionBodies.length;
  if (isContinuousMotion(motionCamera.x, motionCamera.y, camX, camY)) {
    camX = blendMotion(motionCamera.x, camX, blend);
    camY = blendMotion(motionCamera.y, camY, blend);
  }
  for (let index = 0; index < bodyCount; index++) blendMotionBody(index, blend);
  blendTrain(blend);
  try { render(); } finally {
    for (let index = 0; index < bodyCount; index++) restoreMotionBody(index);
    restoreTrain();
    camX = actualCamX; camY = actualCamY;
  }
}
