const NET_DAY_CLOCK_FRAMES_PER_MS = 60 / 1000;
let netDayClock = null;

function netSyncDayClock(elapsedFrames, nowMs) {
  if (Number.isFinite(elapsedFrames)) netDayClock = { frames: elapsedFrames, at: nowMs };
}
function netResetDayClock() {
  netDayClock = null;
}
function dayNightElapsedFrames(nowMs) {
  if (!netActive() || !netDayClock) return matchElapsedFrames;
  return netDayClock.frames + (nowMs - netDayClock.at) * NET_DAY_CLOCK_FRAMES_PER_MS;
}
