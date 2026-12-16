const SIM_AIM_RADIUS = 130;
const SIM_ANGLE_SCALE = 256;
const SIM_DIR_BITS = { KeyW: 1, ArrowUp: 1, KeyS: 2, ArrowDown: 2, KeyA: 4, ArrowLeft: 4, KeyD: 8, ArrowRight: 8 };
const SIM_FIRE_HELD = 1, SIM_FIRE_EDGE = 2;
const rawFire = { held: false, edge: false };
const simFrame = { dirs: 0, fire: 0, aimQ: 0, drive: [0, 0] };
const simActionQueue = [];
let simAimWasRead = false;
let inputRecorder = null;
let simFrameFeed = null;

const quantizeAngle = angle => Math.round(angle * SIM_ANGLE_SCALE);
const simActor = () => player.car || player;
const simAimRead = () => simAimWasRead;

function held(...codes) {
  if (netActive()) return codes.some(code => keys[code] || touchHeld[code]);
  return codes.some(code => (simFrame.dirs & SIM_DIR_BITS[code]) > 0);
}

function mouseWX() {
  if (netActive()) return mouseX + camX;
  simAimWasRead = true;
  return simActor().x + dcos(simFrame.aimQ / SIM_ANGLE_SCALE) * SIM_AIM_RADIUS;
}

function mouseWY() {
  if (netActive()) return mouseY + camY;
  simAimWasRead = true;
  return simActor().y + dsin(simFrame.aimQ / SIM_ANGLE_SCALE) * SIM_AIM_RADIUS;
}

function writeFireInput(fireHeld, fireEdge) {
  rawFire.held = fireHeld;
  rawFire.edge = rawFire.edge || fireEdge;
  if (!netActive()) return;
  mDownL = fireHeld;
  if (fireEdge) mClicked = true;
}

function releaseHeldInput(dropFireEdge) {
  for (const code in keys) keys[code] = false;
  writeFireInput(false, false);
  if (!dropFireEdge) return;
  rawFire.edge = false;
  if (netActive()) mClicked = false;
}

function releaseTouchStick(stick, pad) {
  stick.id = null;
  stick.dx = stick.dy = 0;
  padHide(pad);
}

function releaseTouchSticks() {
  releaseTouchStick(lStick, padL);
  releaseTouchStick(rStick, padR);
  for (const code in touchHeld) touchHeld[code] = false;
  touchDrive.active = false;
}

const SIM_ACTION_RUNNERS = {
  [SIM_ACTION.car]: () => toggleCar(),
  [SIM_ACTION.horn]: () => hornOrSiren(),
  [SIM_ACTION.jobs]: () => toggleMissions(),
  [SIM_ACTION.oil]: () => dropOilFromPlayerCar(),
};

function runSimAction(code) {
  const runner = SIM_ACTION_RUNNERS[code];
  if (runner) runner();
  else weaponKey(code - SIM_ACTION.weapon0);
}

function queueSimAction(code) {
  if (netActive() || !started) { runSimAction(code); return; }
  simActionQueue.push(code);
}

const queueWeaponKey = index => queueSimAction(SIM_ACTION.weapon0 + index);

function heldDirBits() {
  let bits = 0;
  for (const code in SIM_DIR_BITS) if (keys[code] || touchHeld[code]) bits |= SIM_DIR_BITS[code];
  return bits;
}

function pointerAimQ() {
  const actor = simActor();
  return quantizeAngle(Math.atan2(mouseY + camY - actor.y, mouseX + camX - actor.x));
}

function freezeSimFrame() {
  simFrame.dirs = heldDirBits();
  simFrame.fire = (rawFire.held ? SIM_FIRE_HELD : 0) | (rawFire.edge ? SIM_FIRE_EDGE : 0);
  simFrame.aimQ = pointerAimQ();
  simFrame.drive = touchDrive.active ? [1, quantizeAngle(touchDrive.angle)] : [0, 0];
  rawFire.edge = false;
}

function applySimFrame() {
  mDownL = (simFrame.fire & SIM_FIRE_HELD) > 0;
  if (simFrame.fire & SIM_FIRE_EDGE) mClicked = true;
  touchDrive.active = simFrame.drive[0] === 1;
  touchDrive.angle = simFrame.drive[1] / SIM_ANGLE_SCALE;
}

function recordInputChange(kind, value, tick) {
  const signature = String(value);
  if (inputRecorder.last[kind] === signature) return;
  inputRecorder.last[kind] = signature;
  inputRecorder.records.push({ t: tick, kind, value });
}

function flushAimRecord() {
  if (!inputRecorder || !simAimWasRead || inputRecorder.tick === 0) return;
  recordInputChange(REPLAY_KIND.aim, simFrame.aimQ, inputRecorder.tick - 1);
}

function recordSimFrame() {
  if (!inputRecorder) return;
  const tick = inputRecorder.tick;
  recordInputChange(REPLAY_KIND.dirs, simFrame.dirs, tick);
  recordInputChange(REPLAY_KIND.fire, simFrame.fire, tick);
  recordInputChange(REPLAY_KIND.drive, simFrame.drive, tick);
  recordInputChange(REPLAY_KIND.view, [vw, vh], tick);
  recordInputChange(REPLAY_KIND.touch, usingTouch ? 1 : 0, tick);
}

function runQueuedSimActions() {
  for (const code of simActionQueue.splice(0)) {
    if (inputRecorder) inputRecorder.records.push({ t: inputRecorder.tick, kind: REPLAY_KIND.action, value: code });
    runSimAction(code);
  }
}

function recordSimHashCheckpoint() {
  if (!inputRecorder || inputRecorder.tick === 0 || inputRecorder.tick % REPLAY_HASH_EVERY !== 0) return;
  inputRecorder.hashes.push(simStateHash());
}

function captureSimInput() {
  recordSimHashCheckpoint();
  applyTouchInput();
  flushAimRecord();
  simAimWasRead = false;
  (simFrameFeed || freezeSimFrame)();
  applySimFrame();
  recordSimFrame();
  runQueuedSimActions();
  if (inputRecorder) inputRecorder.tick++;
}

function startInputRecording({ view, touch }) {
  const touchFlag = touch ? 1 : 0;
  const last = { [REPLAY_KIND.dirs]: '0', [REPLAY_KIND.fire]: '0', [REPLAY_KIND.aim]: '0', [REPLAY_KIND.drive]: '0,0', [REPLAY_KIND.view]: String(view), [REPLAY_KIND.touch]: String(touchFlag) };
  inputRecorder = { tick: 0, records: [], hashes: [], last, view: view.slice(), touch: touchFlag };
  simAimWasRead = false;
}

function stopInputRecording() {
  if (!inputRecorder) return null;
  flushAimRecord();
  const hashes = [...inputRecorder.hashes, simStateHash()];
  const recording = { records: inputRecorder.records, ticks: inputRecorder.tick, view: inputRecorder.view, touch: inputRecorder.touch, hashes };
  inputRecorder = null;
  return recording;
}
