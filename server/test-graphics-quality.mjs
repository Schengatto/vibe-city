import vm from 'node:vm';
import { readSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const qualitySource = readSource('core/renderer-probe.js') + '\n' + readSource('render/graphics-quality.js');

function createQualityWorld({ saved = {}, rendererName = 'Adreno (TM) 640', webgl = true } = {}) {
  const stored = { ...saved };
  const toasts = [];
  let probes = 0;
  const gl = {
    getExtension: name => name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null,
    getParameter: () => rendererName,
  };
  const context = vm.createContext({
    store: { get: (key, fallback) => key in stored ? stored[key] : fallback, set: (key, value) => { stored[key] = value; } },
    document: { createElement: () => ({ getContext: () => { probes++; return webgl ? gl : null; } }) },
    toast: message => toasts.push(message),
    t: key => key,
  });
  vm.runInContext(qualitySource, context);
  return { stored, toasts, probes: () => probes, run: code => vm.runInContext(code, context) };
}

const feedFrames = (world, count, intervalMs) => world.run(`for (let i = 0; i < ${count}; i++) recordFrameInterval(${intervalMs});`);
const feedDrawnFrames = (world, count, intervalMs) => world.run(`for (let i = 0; i < ${count}; i++) { lastRenderedFrameAt = -Infinity; shouldRenderFrame(0); recordFrameInterval(${intervalMs}); }`);
const playLoop = (world, seconds, intervalAfterDrawMs, intervalAfterSkipMs = intervalAfterDrawMs) => {
  let now = world.playedUntilMs ?? 0, drawn = false;
  world.playedUntilMs = now + seconds * 1000;
  while (now < world.playedUntilMs) {
    const intervalMs = drawn ? intervalAfterDrawMs : intervalAfterSkipMs;
    now += intervalMs;
    drawn = world.run(`recordFrameInterval(${intervalMs}); shouldRenderFrame(${now})`);
  }
};
const isLight = world => world.run('graphicsLow');
const WARMUP_FRAMES = 120, FULL_WINDOW_FRAMES = 180, LIGHT_WINDOW_FRAMES = 60;
const goLight = world => feedDrawnFrames(world, WARMUP_FRAMES + FULL_WINDOW_FRAMES, 40);
const fastWindowsUntilFull = world => {
  feedDrawnFrames(world, WARMUP_FRAMES, 10);
  for (let windows = 1; windows <= 200; windows++) {
    feedDrawnFrames(world, LIGHT_WINDOW_FRAMES, 10);
    if (!isLight(world)) return windows;
  }
  return null;
};

console.log('1) software renderer detection');
{
  const world = createQualityWorld();
  const isSoftware = name => world.run(`isSoftwareRenderer(${JSON.stringify(name)})`);
  ok(isSoftware('Google SwiftShader'), 'SwiftShader is software');
  ok(isSoftware('llvmpipe (LLVM 15.0.7, 256 bits)'), 'llvmpipe is software');
  ok(isSoftware('Microsoft Basic Render Driver'), 'Basic Render Driver is software');
  ok(isSoftware('ANGLE (Software Adapter)'), 'a software adapter is software');
  ok(!isSoftware('Adreno (TM) 640'), 'Adreno is a GPU');
  ok(!isSoftware('Mali-G78 MP14'), 'Mali is a GPU');
  ok(!isSoftware(''), 'an empty name is not software');
  ok(!isSoftware(undefined), 'a missing name is not software');
  ok(world.run('probeRendererName()') === 'Adreno (TM) 640', 'the probe reads the unmasked renderer');
  ok(createQualityWorld({ webgl: false }).run('probeRendererName()') === '', 'no WebGL context: the probe returns an empty name');
}

console.log('2) graphics setting');
{
  const fresh = createQualityWorld();
  ok(fresh.run('graphicsSetting') === 'auto' && fresh.run('graphicsLow') === false, 'default is auto with full graphics on a GPU');
  ok(fresh.probes() === 1, 'auto probes the renderer once at load');
  fresh.run("applyGraphicsSetting('high'); applyGraphicsSetting('auto');");
  ok(fresh.probes() === 1, 'the probe result is cached');
  const software = createQualityWorld({ rendererName: 'Google SwiftShader' });
  ok(software.run('graphicsLow') === true, 'auto on a software renderer is low');
  const remembered = createQualityWorld({ saved: { graphicsAutoLow: true } });
  ok(remembered.run('graphicsLow') === true, 'auto starts light when the last automatic state was light');
  ok(remembered.probes() === 1, 'auto probes the renderer even when the last automatic state was light');
  remembered.run("applyGraphicsSetting('high')");
  ok(remembered.run('graphicsLow') === false && remembered.stored.graphicsAutoLow === false, 'choosing High clears the auto-low detection');
  ok(remembered.stored.graphics === 'high', 'the choice is persisted');
  remembered.run("applyGraphicsSetting('auto')");
  ok(remembered.run('graphicsLow') === false, 'back to auto after High starts from full graphics');
  remembered.run("applyGraphicsSetting('low')");
  ok(remembered.run('graphicsLow') === true && remembered.stored.graphics === 'low', 'Low forces light graphics');
  const savedHigh = createQualityWorld({ saved: { graphics: 'high' }, rendererName: 'Google SwiftShader' });
  ok(savedHigh.run('graphicsLow') === false && savedHigh.probes() === 0, 'a saved High setting skips the probe and stays high');
  remembered.run("applyGraphicsSetting('ultra')");
  ok(remembered.run('graphicsSetting') === 'auto', 'an unknown value falls back to auto');
}

console.log('3) frame monitor');
{
  const warmup = createQualityWorld();
  feedFrames(warmup, 120, 100);
  feedFrames(warmup, 179, 30);
  ok(warmup.run('graphicsLow') === false, 'warmup frames and an unfinished window never switch');
  feedFrames(warmup, 1, 30);
  ok(warmup.run('graphicsLow') === true, 'a slow 180-frame window switches to light graphics');
  ok(warmup.stored.graphicsAutoLow === true, 'the detection is persisted');
  ok(warmup.toasts.length === 1 && warmup.toasts[0] === 'toast.graphicsLow', 'the player gets one toast');
  feedFrames(warmup, 400, 40);
  ok(warmup.toasts.length === 1, 'the toast never repeats while light graphics stay on');
  ok(fastWindowsUntilFull(warmup) !== null, 'the device recovers');
  goLight(warmup);
  ok(isLight(warmup) && warmup.toasts.length === 1, 'the toast never repeats on a second switch');
  const reloaded = createQualityWorld({ saved: { ...warmup.stored, graphicsAutoLow: false } });
  goLight(reloaded);
  ok(isLight(reloaded) && reloaded.toasts.length === 0, 'the toast never repeats after a reload');

  const fast = createQualityWorld();
  feedFrames(fast, 120, 16);
  feedFrames(fast, 540, 17);
  ok(fast.run('graphicsLow') === false && fast.toasts.length === 0, 'a fast device keeps full graphics');

  const gaps = createQualityWorld();
  feedFrames(gaps, 120, 16);
  gaps.run('for (let i = 0; i < 180; i++) recordFrameInterval(i % 2 ? 16 : 900);');
  ok(gaps.run('graphicsLow') === false, 'intervals over 250 ms are ignored');
  feedFrames(gaps, 90, 16);
  ok(gaps.run('graphicsLow') === false, 'tab-switch gaps do not count towards the window');

  const resumed = createQualityWorld();
  feedFrames(resumed, 120, 16);
  feedFrames(resumed, 100, 40);
  resumed.run('resetFrameMonitor()');
  feedFrames(resumed, 120, 40);
  feedFrames(resumed, 179, 40);
  ok(resumed.run('graphicsLow') === false, 'resetting restarts the warmup and the window');
  feedFrames(resumed, 1, 40);
  ok(resumed.run('graphicsLow') === true, 'a full slow window after the reset switches');

  const high = createQualityWorld({ saved: { graphics: 'high' } });
  feedFrames(high, 1000, 60);
  ok(high.run('graphicsLow') === false && high.toasts.length === 0, 'High never switches down');
}

console.log('4) return to full graphics');
{
  const stuck = () => createQualityWorld({ saved: { graphicsAutoLow: true } });

  const recovering = stuck();
  feedDrawnFrames(recovering, WARMUP_FRAMES + 5 * LIGHT_WINDOW_FRAMES - 1, 10);
  ok(isLight(recovering) && recovering.stored.graphicsAutoLow === true, 'four fast windows and an unfinished one stay light');
  feedDrawnFrames(recovering, 1, 10);
  ok(!isLight(recovering) && recovering.stored.graphicsAutoLow === false, 'the fifth fast window returns to full graphics and saves it');
  ok(recovering.toasts.length === 0, 'the return to full graphics shows no toast');

  const slowMoment = createQualityWorld();
  playLoop(slowMoment, 5, 8.33);
  playLoop(slowMoment, 15, 45);
  ok(isLight(slowMoment), 'a slow moment in play turns light graphics on');
  playLoop(slowMoment, 15, 8.33);
  ok(!isLight(slowMoment), 'fast frames after the slow moment bring full graphics back');

  const software = createQualityWorld({ rendererName: 'Google SwiftShader' });
  const softwareStuck = createQualityWorld({ saved: { graphicsAutoLow: true }, rendererName: 'Google SwiftShader' });
  for (const world of [software, softwareStuck]) feedDrawnFrames(world, 20000, 4);
  ok(isLight(software) && isLight(softwareStuck), 'a software renderer stays light however fast the frames are');

  const manualLight = createQualityWorld({ saved: { graphics: 'low' } });
  feedDrawnFrames(manualLight, 20000, 4);
  ok(isLight(manualLight), 'a manual Light never returns to full graphics');

  const neverReturnsAt = (...intervalsMs) => { const world = stuck(); playLoop(world, 120, ...intervalsMs); return world.run('autoRecovery.fullWindowsSinceReturn') === Infinity; };
  ok(neverReturnsAt(25, 8.33), 'a 120 Hz phone with 22 ms draws stays light: the cheap skipped frames are not measured');
  ok(neverReturnsAt(33.3), 'a 30 Hz screen stays light');
  ok(!neverReturnsAt(22.2), 'a 90 Hz phone drawing every second refresh returns to full graphics');
  ok(!neverReturnsAt(16.7) && !neverReturnsAt(11.1) && !neverReturnsAt(8.33), 'fast 60, 90 and 120 Hz phones return to full graphics');

  const undrawn = stuck();
  feedFrames(undrawn, 20000, 8);
  ok(isLight(undrawn), 'intervals that do not follow a drawn frame never count');

  const flapping = stuck();
  const waits = [];
  for (let attempt = 0; attempt < 5; attempt++) { waits.push(fastWindowsUntilFull(flapping)); goLight(flapping); }
  ok(waits.join() === '5,20,80,80,80', 'every failed return makes the next one wait longer, up to 80 windows');

  const failedOnce = () => { const world = stuck(); fastWindowsUntilFull(world); goLight(world); return world; };
  const waitAfterFullWindows = fullWindows => {
    const world = failedOnce();
    fastWindowsUntilFull(world);
    feedDrawnFrames(world, WARMUP_FRAMES + fullWindows * FULL_WINDOW_FRAMES, 10);
    feedDrawnFrames(world, FULL_WINDOW_FRAMES, 40);
    return fastWindowsUntilFull(world);
  };
  ok(waitAfterFullWindows(9) === 80, 'light graphics back after 9 full windows is one more failed return');
  ok(waitAfterFullWindows(10) === 5, 'light graphics back after 10 full windows starts again from 5 windows');

  const settingChanged = failedOnce();
  settingChanged.run("applyGraphicsSetting('low'); applyGraphicsSetting('auto');");
  ok(isLight(settingChanged) && fastWindowsUntilFull(settingChanged) === 5, 'a change of the setting starts again from 5 windows');

  const interrupted = stuck();
  feedDrawnFrames(interrupted, WARMUP_FRAMES + 4 * LIGHT_WINDOW_FRAMES, 10);
  feedDrawnFrames(interrupted, LIGHT_WINDOW_FRAMES, 30);
  feedDrawnFrames(interrupted, 4 * LIGHT_WINDOW_FRAMES, 10);
  ok(isLight(interrupted), 'a slow window restarts the count of fast windows');
  feedDrawnFrames(interrupted, LIGHT_WINDOW_FRAMES, 10);
  ok(!isLight(interrupted), 'five fast windows after the slow one return to full graphics');

  const paused = failedOnce();
  feedDrawnFrames(paused, WARMUP_FRAMES + 19 * LIGHT_WINDOW_FRAMES, 10);
  paused.run('resetFrameMonitor()');
  ok(fastWindowsUntilFull(paused) === 20, 'a pause restarts the fast windows and keeps the failed returns');

  const pausedInFull = stuck();
  fastWindowsUntilFull(pausedInFull);
  feedDrawnFrames(pausedInFull, WARMUP_FRAMES + 6 * FULL_WINDOW_FRAMES, 10);
  pausedInFull.run('resetFrameMonitor()');
  feedDrawnFrames(pausedInFull, WARMUP_FRAMES + 4 * FULL_WINDOW_FRAMES, 10);
  feedDrawnFrames(pausedInFull, FULL_WINDOW_FRAMES, 40);
  ok(fastWindowsUntilFull(pausedInFull) === 5, 'a pause keeps the full windows completed since the return');
}

console.log('5) render throttle');
{
  const full = createQualityWorld();
  ok([0, 8, 16, 24].every(now => full.run(`shouldRenderFrame(${now})`)), 'full graphics render every frame');
  const low = createQualityWorld({ saved: { graphics: 'low' } });
  const rendered60 = [0, 16.7, 33.4, 50.1, 66.8, 83.5, 100.2].filter(now => low.run(`shouldRenderFrame(${now})`));
  ok(rendered60.length === 4, 'light graphics render every other frame on a 60 Hz screen');
  const low120 = createQualityWorld({ saved: { graphics: 'low' } });
  const rendered120 = Array.from({ length: 13 }, (_, index) => index * 8.34).filter(now => low120.run(`shouldRenderFrame(${now})`));
  ok(rendered120.length === 4, 'light graphics render every fourth frame on a 120 Hz screen');
  ok(rendered120.every((now, index) => index === 0 || now - rendered120[index - 1] >= 30), 'rendered frames are at least 30 ms apart');
}

console.log('6) light night overlay');
{
  const createNight = () => {
    const main = createRecordingContext();
    const canvases = [];
    const context = vm.createContext({ ctx: main.context, Math, Set, Map, Int32Array, performance: { now: () => 0 },
      document: { createElement: () => { canvases.push(1); return { width: 0, height: 0, getContext: () => createRecordingContext().context }; } } });
    vm.runInContext(`const registerCanvasCacheReset = () => {}; const netActive = () => false; let vw = 800, vh = 600, camX = 0, camY = 0, frame = 0, dayNightOn = true, graphicsLow = true;
      const TUNING = { forceNight: true };`, context);
    vm.runInContext(readSource('world/daynight.js'), context);
    vm.runInContext('drawDayNight()', context);
    return { calls: main.calls, canvases };
  };
  const low = createNight();
  ok(!low.calls.some(([call, args]) => call === 'set:globalCompositeOperation' && args[0] === 'multiply'), 'light night never uses a multiply composite');
  ok(low.calls.filter(([call]) => call === 'fillRect').length === 1 && !low.calls.some(([call]) => call === 'drawImage'), 'light night is one flat fill');
  ok(low.canvases.length === 0, 'light night builds no lightmap');
  const tintAlpha = low.calls.find(([call]) => call === 'set:globalAlpha')[1][0];
  ok(tintAlpha > 0.5 && tintAlpha <= 0.55, 'full night tint alpha is about 0.55');
  ok(low.calls.at(-1)[0] === 'set:globalAlpha' && low.calls.at(-1)[1][0] === 1, 'the tint restores full alpha');
}

console.log('7) minimap cadence');
{
  const drawMinimapSource = extractTopLevel(readSource('render/render-minimap.js'), 'drawMinimap');
  const paintedFrames = renderedFrames => {
    const painted = [];
    const context = vm.createContext({ frame: 0, mctx: {}, miniEl: {}, mapFullOpen: false, paintMinimap: () => painted.push(context.frame) });
    vm.runInContext(drawMinimapSource, context);
    for (const frame of renderedFrames) { context.frame = frame; vm.runInContext('drawMinimap()', context); }
    return painted;
  };
  ok(paintedFrames([0, 1, 2, 3, 4, 5, 6]).join() === '0,3,6', 'full graphics paint the minimap every 3 frames');
  ok(paintedFrames([1, 3, 5, 7, 9, 11, 13, 15]).join() === '3,9,15', 'light graphics rendering only odd frames still repaint the minimap');
}

console.log('8) wiring');
{
  const hud = readSource('ui/ui-hud.js');
  ok(/if \(paused\b[^{]*\{[^}]*resetFrameMonitor\(\)/.test(hud), 'pausing resets the frame monitor');
  ok(hud.includes('recordFrameInterval(t - _loopLast)'), 'the loop feeds the frame monitor');
  ok(hud.includes('if (shouldRenderFrame(t)) renderBetweenSteps(_loopAcc / LOGIC_STEP);'), 'the loop throttles render only');
  const html = readSource('../index.html');
  const at = file => html.indexOf(`<script src="js/${file}"></script>`);
  ok(at('render/graphics-quality.js') > at('world/entities.js') && at('render/graphics-quality.js') < at('world/daynight.js') && at('render/graphics-quality.js') < at('ui/ui-hud.js'), 'graphics-quality.js loads after the store and before its users');
  ok(/data-input="setGraphics"[\s\S]*data-value="auto"[\s\S]*data-value="high"[\s\S]*data-value="low"[\s\S]*id="setGraphics"/.test(html), 'settings offer Auto, High and Low');
  const settings = readSource('ui/ui-settings.js');
  ok(settings.includes('setGraphics: value => applyGraphicsSetting(value)') && settings.includes("setSegmentValue('setGraphics', settings.graphics)"), 'the settings panel reads and applies the choice');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
