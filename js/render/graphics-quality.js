const GRAPHICS_SETTINGS = ['auto', 'high', 'low'];
const FRAME_MONITOR_WARMUP_FRAMES = 120;
const FRAME_MONITOR_FULL_WINDOW_FRAMES = 180;
const FRAME_MONITOR_LIGHT_WINDOW_FRAMES = 60;
const FRAME_MONITOR_MAX_INTERVAL_MS = 250;
const FRAME_MONITOR_SLOW_AVERAGE_MS = 24;
const FRAME_MONITOR_FAST_AVERAGE_MS = 23;
const FIRST_RETURN_FAST_WINDOWS = 5;
const MAX_RETURN_FAST_WINDOWS = 80;
const FAILED_RETURN_WAIT_FACTOR = 4;
const SUSTAINED_RETURN_FULL_WINDOWS = 10;
const LOW_GRAPHICS_RENDER_INTERVAL_MS = 30;

let graphicsSetting = 'auto';
let graphicsLow = false;
let softwareRendererDetected = null;
let lastRenderedFrameAt = -Infinity;
const frameMonitor = { warmupFrames: 0, windowFrames: 0, windowTotalMs: 0, fastLightWindows: 0, renderAllowed: false };
const autoRecovery = { failedReturns: 0, fullWindowsSinceReturn: Infinity };

function autoGraphicsLow() {
  if (softwareRendererDetected === null) softwareRendererDetected = isSoftwareRenderer(probeRendererName());
  return softwareRendererDetected || store.get('graphicsAutoLow', false);
}

function applyGraphicsSetting(value) {
  graphicsSetting = GRAPHICS_SETTINGS.includes(value) ? value : 'auto';
  store.set('graphics', graphicsSetting);
  if (graphicsSetting === 'high') store.set('graphicsAutoLow', false);
  graphicsLow = graphicsSetting === 'low' || (graphicsSetting === 'auto' && autoGraphicsLow());
  autoRecovery.failedReturns = 0;
  autoRecovery.fullWindowsSinceReturn = Infinity;
  resetFrameMonitor();
}

function resetFrameMonitor() {
  frameMonitor.warmupFrames = 0;
  frameMonitor.windowFrames = 0;
  frameMonitor.windowTotalMs = 0;
  frameMonitor.fastLightWindows = 0;
  frameMonitor.renderAllowed = false;
}

function setAutoGraphicsLow(low) {
  graphicsLow = low;
  store.set('graphicsAutoLow', low);
  resetFrameMonitor();
}

function showLightGraphicsNoticeOnce() {
  if (store.get('graphicsLightNoticeShown', false)) return;
  store.set('graphicsLightNoticeShown', true);
  toast(t('toast.graphicsLow'));
}

function switchToAutoLowGraphics() {
  const returnFailed = autoRecovery.fullWindowsSinceReturn < SUSTAINED_RETURN_FULL_WINDOWS;
  autoRecovery.failedReturns = returnFailed ? autoRecovery.failedReturns + 1 : 0;
  setAutoGraphicsLow(true);
  showLightGraphicsNoticeOnce();
}

function returnToFullGraphics() {
  autoRecovery.fullWindowsSinceReturn = 0;
  setAutoGraphicsLow(false);
}

function fastWindowsNeededForReturn() {
  return Math.min(MAX_RETURN_FAST_WINDOWS, FIRST_RETURN_FAST_WINDOWS * FAILED_RETURN_WAIT_FACTOR ** autoRecovery.failedReturns);
}

function finishLightWindow(averageMs) {
  frameMonitor.fastLightWindows = averageMs < FRAME_MONITOR_FAST_AVERAGE_MS ? frameMonitor.fastLightWindows + 1 : 0;
  if (frameMonitor.fastLightWindows >= fastWindowsNeededForReturn()) returnToFullGraphics();
}

function finishFullWindow(averageMs) {
  if (averageMs > FRAME_MONITOR_SLOW_AVERAGE_MS) { switchToAutoLowGraphics(); return; }
  autoRecovery.fullWindowsSinceReturn++;
}

function recordFrameInterval(intervalMs) {
  const followsRenderedFrame = frameMonitor.renderAllowed;
  frameMonitor.renderAllowed = false;
  if (graphicsSetting !== 'auto' || softwareRendererDetected) return;
  if (frameMonitor.warmupFrames < FRAME_MONITOR_WARMUP_FRAMES) { frameMonitor.warmupFrames++; return; }
  if (intervalMs > FRAME_MONITOR_MAX_INTERVAL_MS || (graphicsLow && !followsRenderedFrame)) return;
  frameMonitor.windowFrames++;
  frameMonitor.windowTotalMs += intervalMs;
  if (frameMonitor.windowFrames < (graphicsLow ? FRAME_MONITOR_LIGHT_WINDOW_FRAMES : FRAME_MONITOR_FULL_WINDOW_FRAMES)) return;
  const averageMs = frameMonitor.windowTotalMs / frameMonitor.windowFrames;
  frameMonitor.windowFrames = 0;
  frameMonitor.windowTotalMs = 0;
  if (graphicsLow) finishLightWindow(averageMs);
  else finishFullWindow(averageMs);
}

function shouldRenderFrame(now) {
  if (graphicsLow && now - lastRenderedFrameAt < LOW_GRAPHICS_RENDER_INTERVAL_MS) return false;
  lastRenderedFrameAt = now;
  frameMonitor.renderAllowed = true;
  return true;
}

applyGraphicsSetting(store.get('graphics', 'auto'));
