const GRAPHICS_SETTINGS = ['auto', 'high', 'low'];
const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|software|basic render/i;
const FRAME_MONITOR_WARMUP_FRAMES = 120;
const FRAME_MONITOR_WINDOW_FRAMES = 180;
const FRAME_MONITOR_MAX_INTERVAL_MS = 250;
const FRAME_MONITOR_SLOW_AVERAGE_MS = 24;
const LOW_GRAPHICS_RENDER_INTERVAL_MS = 30;

let graphicsSetting = 'auto';
let graphicsLow = false;
let softwareRendererDetected = null;
let autoLowSwitchDone = false;
let lastRenderedFrameAt = -Infinity;
const frameMonitor = { warmupFrames: 0, windowFrames: 0, windowTotalMs: 0 };

function isSoftwareRenderer(rendererName) {
  return SOFTWARE_RENDERER_PATTERN.test(String(rendererName || ''));
}

function probeRendererName() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return '';
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '') : '';
    const contextLoss = gl.getExtension('WEBGL_lose_context');
    if (contextLoss) contextLoss.loseContext();
    return rendererName;
  } catch {
    return '';
  }
}

function autoGraphicsLow() {
  if (store.get('graphicsAutoLow', false)) return true;
  if (softwareRendererDetected === null) softwareRendererDetected = isSoftwareRenderer(probeRendererName());
  return softwareRendererDetected;
}

function applyGraphicsSetting(value) {
  graphicsSetting = GRAPHICS_SETTINGS.includes(value) ? value : 'auto';
  store.set('graphics', graphicsSetting);
  if (graphicsSetting === 'high') store.set('graphicsAutoLow', false);
  graphicsLow = graphicsSetting === 'low' || (graphicsSetting === 'auto' && autoGraphicsLow());
}

function resetFrameMonitor() {
  frameMonitor.warmupFrames = 0;
  frameMonitor.windowFrames = 0;
  frameMonitor.windowTotalMs = 0;
}

function switchToAutoLowGraphics() {
  graphicsLow = true;
  autoLowSwitchDone = true;
  store.set('graphicsAutoLow', true);
  toast(t('toast.graphicsLow'));
}

function recordFrameInterval(intervalMs) {
  if (graphicsSetting !== 'auto' || graphicsLow || autoLowSwitchDone) return;
  if (frameMonitor.warmupFrames < FRAME_MONITOR_WARMUP_FRAMES) { frameMonitor.warmupFrames++; return; }
  if (intervalMs > FRAME_MONITOR_MAX_INTERVAL_MS) return;
  frameMonitor.windowFrames++;
  frameMonitor.windowTotalMs += intervalMs;
  if (frameMonitor.windowFrames < FRAME_MONITOR_WINDOW_FRAMES) return;
  const averageMs = frameMonitor.windowTotalMs / frameMonitor.windowFrames;
  frameMonitor.windowFrames = 0;
  frameMonitor.windowTotalMs = 0;
  if (averageMs > FRAME_MONITOR_SLOW_AVERAGE_MS) switchToAutoLowGraphics();
}

function shouldRenderFrame(now) {
  if (!graphicsLow) return true;
  if (now - lastRenderedFrameAt < LOW_GRAPHICS_RENDER_INTERVAL_MS) return false;
  lastRenderedFrameAt = now;
  return true;
}

applyGraphicsSetting(store.get('graphics', 'auto'));
