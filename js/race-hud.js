const RACE_RING_COLOR = '#33e0ff';
const RACE_RING_FADED_ALPHA = 0.3;
const RACE_HUD_COLOR = '#ffd23a';
const RACE_AHEAD_COLOR = '#3dff9e';
const RACE_BEHIND_COLOR = '#ff5a5a';

function raceHudHead(state) {
  const frames = raceFrames();
  return t('race.position', { n: racePlayerPosition(state, frames), total: raceEntrants(state) }) + '   '
    + t('race.cp', { n: state.next, total: state.track.checkpoints.length }) + '   ' + formatRaceTime(raceFramesToMs(frames));
}

function raceHudSplit(state) {
  return matchElapsedFrames < state.splitUntil ? t('race.split', { delta: formatRunDelta(state.splitDelta, formatRaceSeconds) }) : '';
}

function drawRaceRing(checkpoint, alpha) {
  if (!checkpoint) return;
  const x = checkpoint.x - camX, y = checkpoint.y - camY;
  if (x < -RACE_CHECKPOINT_RADIUS || y < -RACE_CHECKPOINT_RADIUS || x > vw + RACE_CHECKPOINT_RADIUS || y > vh + RACE_CHECKPOINT_RADIUS) return;
  ctx.save();
  ctx.globalAlpha = alpha; ctx.strokeStyle = RACE_RING_COLOR; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(x, y, RACE_CHECKPOINT_RADIUS, 0, TAU); ctx.stroke();
  ctx.restore();
}

function drawRaceHud() {
  const head = raceHudHead(raceState);
  const split = raceHudSplit(raceState);
  ctx.font = 'bold 16px Trebuchet MS'; ctx.textAlign = 'left';
  const headText = split ? head + '   ' : head;
  const headWidth = ctx.measureText(headText).width;
  const width = headWidth + (split ? ctx.measureText(split).width : 0);
  const left = vw / 2 - width / 2, top = hudBandBottom() + 8;
  ctx.fillStyle = 'rgba(0,0,0,.55)'; roundRect(left - 12, top, width + 24, 28, 14); ctx.fill();
  ctx.fillStyle = RACE_HUD_COLOR; ctx.fillText(headText, left, top + 20);
  if (split) { ctx.fillStyle = raceState.splitDelta <= 0 ? RACE_AHEAD_COLOR : RACE_BEHIND_COLOR; ctx.fillText(split, left + headWidth, top + 20); }
}

function drawRace() {
  if (!raceState || raceState.phase === 'done') return;
  drawRaceGhosts(raceFrames());
  const checkpoints = raceState.track.checkpoints;
  drawRaceRing(checkpoints[raceState.next + 1], RACE_RING_FADED_ALPHA);
  drawRaceRing(checkpoints[raceState.next], 1);
  drawGuide(checkpoints[raceState.next], RACE_RING_COLOR, null);
  drawRaceHud();
}
