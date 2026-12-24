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
  ok(remembered.run('graphicsLow') === true, 'auto honours a persisted auto-low detection');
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
  ok(warmup.toasts.length === 1, 'the toast never repeats');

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

console.log('4) render throttle');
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

console.log('5) light night overlay');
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

console.log('6) minimap cadence');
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

console.log('7) wiring');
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
